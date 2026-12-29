from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from decimal import Decimal

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import IntegrityError, connection, transaction
from django.db.models import Sum
from django.utils import timezone

from apps.common.exceptions import Conflict
from apps.inventory import services
from apps.inventory.models import StockBalance, StockLot, StockMovement
from apps.locations.models import Branch, Warehouse


def on_hand(warehouse, variant):
    balance = StockBalance.objects.filter(warehouse=warehouse, variant=variant).first()
    return balance.on_hand if balance else 0


def stock_value(**lookup):
    return StockLot.objects.filter(**lookup).aggregate(v=Sum("remaining_cost", default=0))["v"]


def assert_consistent():
    """Qoldiq, tarix va partiyalar har doim bir-biriga teng."""
    for balance in StockBalance.objects.all():
        key = {"warehouse": balance.warehouse, "variant": balance.variant}
        moved = StockMovement.objects.filter(**key).aggregate(q=Sum("quantity"), c=Sum("cost"))
        lots = StockLot.objects.filter(**key).aggregate(q=Sum("remaining"), c=Sum("remaining_cost"))
        assert balance.on_hand == (moved["q"] or 0) == (lots["q"] or 0)
        assert (moved["c"] or 0) == (lots["c"] or 0)


def test_receipt_spreads_extra_cost_exactly(warehouse, make_variant, receive_stock):
    desk, chair = make_variant("Stol"), make_variant("Stul")
    document = receive_stock(
        warehouse, (desk, 3, "1000000"), (chair, 7, "333333.33"), transport_cost="100000.01"
    )
    landed = [item.landed_cost for item in document.items.all()]
    assert sum(landed) == Decimal("3000000") + 7 * Decimal("333333.33") + Decimal("100000.01")
    assert landed[0] > 3_000_000 and landed[1] > 7 * Decimal("333333.33")
    assert on_hand(warehouse, desk) == 3
    assert_consistent()


def test_fifo_and_no_lost_cents(warehouse, make_variant, receive_stock, write_off, admin):
    variant = make_variant()
    today = timezone.localdate()
    receive_stock(warehouse, (variant, 5, "200"), date=today)
    receive_stock(warehouse, (variant, 3, "100"), date=today - timedelta(days=3), other_cost="1")
    costs = []
    for quantity in (1, 1, 1, 2, 3):
        document = services.confirm(write_off(warehouse, variant, quantity), admin)
        costs.append(document.items.get().cost)
    assert sum(costs[:3]) == Decimal("301")  # eski sanadagi partiya birinchi chiqadi
    assert costs[3:] == [Decimal("400"), Decimal("600")]
    assert stock_value() == 0
    assert_consistent()


def test_cannot_issue_more_than_available(warehouse, make_variant, receive_stock, write_off, admin):
    variant = make_variant()
    receive_stock(warehouse, (variant, 5, "10"))
    with pytest.raises(Conflict, match="5 ta bor"):
        services.confirm(write_off(warehouse, variant, 6), admin)
    assert on_hand(warehouse, variant) == 5
    StockBalance.objects.update(reserved=3)
    with pytest.raises(Conflict, match="rezervda"):
        services.confirm(write_off(warehouse, variant, 3), admin)
    services.confirm(write_off(warehouse, variant, 2), admin)
    assert_consistent()


def test_database_rejects_invalid_balance(warehouse, make_variant, receive_stock):
    receive_stock(warehouse, (make_variant(), 2, "10"))
    for change in ({"on_hand": -1}, {"reserved": 3}):
        with pytest.raises(IntegrityError), transaction.atomic():
            StockBalance.objects.update(**change)


@pytest.mark.django_db(transaction=True, serialized_rollback=True)
def test_parallel_issues_never_oversell(warehouse, make_variant, receive_stock, write_off, admin):
    variant = make_variant()
    receive_stock(warehouse, (variant, 5, "10"))
    documents = [write_off(warehouse, variant, 1) for _ in range(8)]
    same = write_off(warehouse, variant, 1)

    def attempt(document):
        try:
            services.confirm(document, admin)
            return True
        except Conflict:
            return False
        finally:
            connection.close()

    with ThreadPoolExecutor(4) as pool:
        twice = list(pool.map(attempt, [same, same]))
        rest = list(pool.map(attempt, documents))
    assert sum(twice) == 1  # bitta hujjat ikki marta o'tmaydi
    assert sum(rest) == 4
    assert on_hand(warehouse, variant) == 0
    assert_consistent()


def test_reverse_receipt(warehouse, make_variant, receive_stock, write_off, admin):
    variant = make_variant()
    receipt = receive_stock(warehouse, (variant, 5, "10"))
    spent = services.confirm(write_off(warehouse, variant, 2), admin)
    with pytest.raises(Conflict):
        services.reverse(receipt, "xato", admin)
    services.reverse(spent, "topildi", admin)
    assert on_hand(warehouse, variant) == 5 and stock_value() == 50
    services.reverse(receipt, "xato kiritilgan", admin)
    assert on_hand(warehouse, variant) == 0 and stock_value() == 0
    with pytest.raises(Conflict):
        services.reverse(receipt, "ikkinchi marta", admin)
    assert StockMovement.objects.count() == 4
    assert_consistent()


def test_movements_are_immutable(warehouse, make_variant, receive_stock):
    receive_stock(warehouse, (make_variant(), 1, "10"))
    movement = StockMovement.objects.get()
    with pytest.raises(TypeError):
        movement.save()
    with pytest.raises(TypeError):
        movement.delete()


# ---------- API


def grant(user, *codes):
    user.granted_permissions = [*user.granted_permissions, *codes]
    user.save()


def test_receipt_flow(admin, as_user, warehouse, supplier, make_variant):
    client, variant = as_user(admin), make_variant()
    body = {
        "warehouse": warehouse.pk,
        "supplier": supplier.pk,
        "transport_cost": "50",
        "items": [{"variant": variant.pk, "quantity": 4, "unit_price": "100"}],
    }
    created = client.post("/api/v1/purchases/", body, format="json")
    assert created.status_code == 201, created.data
    assert created.data["total"] == "450.00" and created.data["number"].startswith("KR-")
    url = f"/api/v1/purchases/{created.data['id']}/"
    assert on_hand(warehouse, variant) == 0  # qoralama qoldiqqa ta'sir qilmaydi
    confirmed = client.post(f"{url}confirm/")
    assert confirmed.data["status"] == "confirmed"
    assert confirmed.data["items"][0]["landed_cost"] == "450.00"
    assert client.post(f"{url}confirm/").status_code == 409
    assert client.patch(url, {"note": "x"}).status_code == 409
    assert client.post(f"{url}reverse/", {}).status_code == 400
    assert client.post(f"{url}reverse/", {"reason": "xato"}).data["status"] == "reversed"
    assert on_hand(warehouse, variant) == 0


def test_receipt_validation(admin, as_user, warehouse, supplier, make_variant):
    client, variant = as_user(admin), make_variant()
    base = {"warehouse": warehouse.pk, "supplier": supplier.pk}
    line = {"variant": variant.pk, "quantity": 1, "unit_price": "1"}
    tomorrow = str(timezone.localdate() + timedelta(days=1))
    for change in (
        {"items": [line, line]},
        {"items": [{**line, "quantity": 0}]},
        {"items": [{**line, "unit_price": "-1"}]},
        {"date": tomorrow},
    ):
        response = client.post("/api/v1/purchases/", {**base, **change}, format="json")
        assert response.status_code == 400, change
    empty = client.post("/api/v1/purchases/", base, format="json").data
    assert client.post(f"/api/v1/purchases/{empty['id']}/confirm/").status_code == 409


def test_storekeeper_without_cost_permission(
    admin, employee, as_user, warehouse, supplier, make_variant
):
    grant(employee, "stock.receive")
    staff, boss, variant = as_user(employee), as_user(admin), make_variant()
    line = {"variant": variant.pk, "quantity": 2, "unit_price": "999"}
    body = {"warehouse": warehouse.pk, "supplier": supplier.pk, "items": [line]}
    created = staff.post("/api/v1/purchases/", body, format="json").data
    assert "total" not in created and "unit_price" not in created["items"][0]
    url = f"/api/v1/purchases/{created['id']}/"
    assert boss.get(url).data["items"][0]["unit_price"] is None
    assert boss.post(f"{url}confirm/").status_code == 409  # narx kiritilmagan
    boss.patch(url, {"items": [{**line, "unit_price": "100"}]}, format="json")
    staff.patch(url, {"items": [{**line, "quantity": 3}]}, format="json")
    assert boss.get(url).data["total"] == "300.00"
    assert staff.post(f"{url}confirm/").status_code == 403
    assert boss.post(f"{url}confirm/").status_code == 200


def test_branch_isolation(
    admin, employee, as_user, warehouse, other_branch, supplier, make_variant, receive_stock
):
    grant(employee, "stock.receive", "stock.writeoff", "stock.count", "cost.view")
    foreign, variant = other_branch.warehouses.get(), make_variant()
    document = receive_stock(foreign, (variant, 5, "100"))
    receive_stock(warehouse, (variant, 1, "70"))
    staff = as_user(employee)
    assert staff.get(f"/api/v1/purchases/{document.pk}/").status_code == 404
    assert staff.get("/api/v1/inventory/movements/").data["count"] == 1
    for path, extra in (
        ("purchases", {"supplier": supplier.pk}),
        ("writeoffs", {"reason": "lost"}),
        ("stock-counts", {}),
    ):
        response = staff.post(f"/api/v1/{path}/", {"warehouse": foreign.pk, **extra}, format="json")
        assert response.status_code == 400, path
    row = staff.get("/api/v1/inventory/stock/").data["results"][0]
    assert row["on_hand"] == 6  # stock.view_all: miqdor ko'rinadi
    assert row["value"] == "70.00"  # boshqa filial tannarxi ko'rinmaydi
    employee.granted_permissions.remove("stock.view_all")
    employee.granted_permissions.remove("cost.view")
    employee.save()
    row = staff.get("/api/v1/inventory/stock/").data["results"][0]
    assert row["on_hand"] == 1 and "value" not in row
    assert "cost" not in staff.get("/api/v1/inventory/movements/").data["results"][0]


def test_only_super_admin_reverses(employee, as_user, warehouse, make_variant, receive_stock):
    grant(employee, "stock.receive", "cost.view")
    document = receive_stock(warehouse, (make_variant(), 1, "5"))
    url = f"/api/v1/purchases/{document.pk}/reverse/"
    assert as_user(employee).post(url, {"reason": "x"}).status_code == 403


def test_stock_count(admin, employee, as_user, warehouse, make_variant, receive_stock):
    grant(employee, "stock.count")
    staff, boss = as_user(employee), as_user(admin)
    less, more, same = make_variant("A stol"), make_variant("B stol"), make_variant("C stol")
    receive_stock(warehouse, (less, 5, "100"), (more, 5, "200"), (same, 5, "300"))
    created = staff.post("/api/v1/stock-counts/", {"warehouse": warehouse.pk}, format="json").data
    assert [i["expected"] for i in created["items"]] == [5, 5, 5]
    url = f"/api/v1/stock-counts/{created['id']}/"

    def fill(*pairs):
        items = [{"variant": v.pk, "actual": n} for v, n in pairs]
        assert staff.patch(url, {"items": items}, format="json").status_code == 200

    fill((less, 3), (more, None), (same, 5))
    assert boss.post(f"{url}confirm/").status_code == 409
    fill((less, 3), (more, 6), (same, 5))
    assert staff.post(f"{url}confirm/").status_code == 403
    done = boss.post(f"{url}confirm/")
    assert done.status_code == 200, done.data
    costs = {i["variant"]: i["cost"] for i in done.data["items"]}
    assert costs == {less.pk: "-200.00", more.pk: "200.00", same.pk: "0.00"}
    assert [on_hand(warehouse, v) for v in (less, more, same)] == [3, 6, 5]
    assert_consistent()


def test_stock_count_detects_changes(
    admin, as_user, warehouse, make_variant, receive_stock, write_off
):
    client, variant, extra = as_user(admin), make_variant(), make_variant("Topilgan")
    receive_stock(warehouse, (variant, 5, "100"))
    pk = client.post("/api/v1/stock-counts/", {"warehouse": warehouse.pk}, format="json").data["id"]
    url = f"/api/v1/stock-counts/{pk}/"
    items = [{"variant": variant.pk, "actual": 5}]
    client.patch(url, {"items": items}, format="json")
    services.confirm(write_off(warehouse, variant, 1), admin)
    assert client.post(f"{url}confirm/").status_code == 409
    assert client.post(f"{url}refresh/").data == {"changed": 1}
    item = client.get(url).data["items"][0]
    assert (item["expected"], item["actual"]) == (4, None)
    items = [{"variant": variant.pk, "actual": 4}, {"variant": extra.pk, "actual": 1}]
    client.patch(url, {"items": items}, format="json")
    response = client.post(f"{url}confirm/")  # tannarxi noma'lum mahsulot nol narxda kirmaydi
    assert response.status_code == 409 and "tannarxi" in response.data["error"]["message"]
    assert on_hand(warehouse, variant) == 4


def test_stock_filters_and_summary(admin, as_user, branch, warehouse, make_variant, receive_stock):
    client = as_user(admin)
    low, full, out = (
        make_variant("Kam stol", min_stock=2),
        make_variant("Kop stol", min_stock=2, price=5),
        make_variant("Yoq stol"),
    )
    second = Warehouse.objects.create(branch=branch, name="Ikkinchi")
    receive_stock(warehouse, (low, 1, "10"), (full, 4, "10"))
    receive_stock(second, (full, 6, "10"))

    def found(**params):
        rows = client.get("/api/v1/inventory/stock/", params)
        assert rows.status_code == 200, rows.data
        return {r["id"]: r["on_hand"] for r in rows.data["results"]}

    assert found() == {low.pk: 1, full.pk: 10, out.pk: 0}
    assert found(state="low") == {low.pk: 1}
    assert found(state="out") == {out.pk: 0}
    assert found(warehouse=second.pk, state="in") == {full.pk: 6}
    assert found(branch=branch.pk, price_max=10) == {full.pk: 10}
    assert found(search="коп") == {full.pk: 10}
    assert found(category=low.product.category_id) == found()
    summary = client.get("/api/v1/inventory/summary/").data
    assert summary == {"products": 3, "units": 11, "low": 1, "incoming": 0, "value": "110.00"}


def test_attachments(admin, employee, as_user, warehouse, supplier):
    client = as_user(admin)
    body = {"warehouse": warehouse.pk, "supplier": supplier.pk}
    pk = client.post("/api/v1/purchases/", body, format="json").data["id"]
    url = f"/api/v1/purchases/{pk}/attachments/"
    bad = SimpleUploadedFile("faktura.pdf", b"<html>")
    assert client.post(url, {"file": bad}, format="multipart").status_code == 400
    good = SimpleUploadedFile("faktura.pdf", b"%PDF-1.7 test")
    file_id = client.post(url, {"file": good}, format="multipart").data["id"]
    response = client.get(f"{url}{file_id}/")
    assert b"".join(response.streaming_content) == b"%PDF-1.7 test"
    assert "attachment" in response["Content-Disposition"]
    grant(employee, "stock.receive")
    assert as_user(employee).get(f"{url}{file_id}/").status_code == 403


def test_warehouse_with_stock_cannot_be_closed(admin, as_user, branch, make_variant, receive_stock):
    extra = Warehouse.objects.create(branch=branch, name="Qo'shimcha")
    receive_stock(extra, (make_variant(), 1, "10"))
    client = as_user(admin)
    for path in (f"warehouses/{extra.pk}", f"branches/{branch.pk}"):
        assert client.patch(f"/api/v1/{path}/", {"is_active": False}).status_code == 400


def test_stock_places_lists_all_visible_warehouses_for_employee(employee, as_user, branch, warehouse):
    other_branch = Branch.objects.create(name="Yunusobod", code="YUN")
    other_wh = Warehouse.objects.create(branch=other_branch, name="Asosiy ombor")
    grant(employee, "stock.view", "stock.view_all")
    response = as_user(employee).get("/api/v1/inventory/stock/places/")
    assert response.status_code == 200, response.data
    by_id = {row["id"]: row for row in response.data}
    assert by_id[warehouse.pk]["is_own"] is True
    assert by_id[other_wh.pk]["is_own"] is False

    employee.granted_permissions = ["stock.view"]
    employee.save(update_fields=["granted_permissions"])
    narrow = as_user(employee).get("/api/v1/inventory/stock/places/")
    assert narrow.status_code == 200
    assert [row["id"] for row in narrow.data] == [warehouse.pk]
