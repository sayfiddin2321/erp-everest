from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from decimal import Decimal

import pytest
from django.db import connection
from django.db.models import Sum
from django.utils import timezone

from apps.accounts.models import EmployeeAssignment, User
from apps.audit.models import AuditLog
from apps.common.exceptions import Conflict
from apps.inventory.models import StockBalance, StockLot, StockMovement
from apps.transfers import services
from apps.transfers.models import StockTransfer, TransferItem

from .test_inventory import assert_consistent, stock_value

URL = "/api/v1/transfers/"


@pytest.fixture
def shop(warehouse):
    return warehouse


@pytest.fixture
def central(other_branch):
    return other_branch.warehouses.get()


@pytest.fixture
def keeper(central):
    """Jo'natuvchi ombor xodimi, tasdiqlash huquqi bilan."""
    user = User.objects.create_user("omborchi", "x", full_name="Omborchi")
    user.granted_permissions = [*user.granted_permissions, "transfer.approve"]
    user.save()
    EmployeeAssignment.objects.create(user=user, branch=central.branch)
    return user


@pytest.fixture
def make_transfer(admin, central, shop):
    def make(*lines, source=None, destination=None, by=None):
        transfer = StockTransfer.objects.create(
            source=source or central, destination=destination or shop, created_by=by or admin
        )
        for variant, quantity in lines:
            transfer.items.create(variant=variant, quantity=quantity)
        return transfer

    return make


def balance(warehouse, variant):
    row = StockBalance.objects.filter(warehouse=warehouse, variant=variant).first()
    return (row.on_hand, row.reserved, row.incoming) if row else (0, 0, 0)


def to_transit(transfer, admin):
    services.submit(transfer, admin)
    services.approve(transfer, {}, admin)
    return services.send(transfer, admin)


def arrive(transfer, admin, *counts):
    items = transfer.items.order_by("id")
    return services.receive(transfer, {i.pk: n for i, n in zip(items, counts, strict=True)}, admin)


def test_stock_at_every_step(admin, central, shop, make_variant, receive_stock, make_transfer):
    desk = make_variant()
    receive_stock(central, (desk, 20, "100"))
    transfer = make_transfer((desk, 5))
    steps = [
        (services.submit, (20, 0, 0), (0, 0, 0)),
        (lambda t, a: services.approve(t, {}, a), (20, 5, 0), (0, 0, 0)),
        (services.prepare, (20, 5, 0), (0, 0, 0)),
        (services.send, (15, 0, 0), (0, 0, 5)),
        (lambda t, a: arrive(t, a, 5), (15, 0, 0), (5, 0, 0)),
    ]
    for step, at_source, at_destination in steps:
        step(transfer, admin)
        assert (balance(central, desk), balance(shop, desk)) == (at_source, at_destination)
        assert_consistent()


def test_transfer_keeps_fifo_cost_and_profit(
    admin, central, shop, make_variant, receive_stock, make_transfer, write_off
):
    from apps.inventory.services import confirm

    desk = make_variant()
    today = timezone.localdate()
    old, new = today - timedelta(days=9), today - timedelta(days=2)
    receive_stock(central, (desk, 3, "100"), date=old, other_cost="1")
    receive_stock(central, (desk, 5, "200"), date=new)
    receive_stock(shop, (desk, 1, "500"), date=today)
    before = stock_value()
    transfer = to_transit(make_transfer((desk, 5)), admin)
    assert transfer.items.get().cost == Decimal("701")
    arrive(transfer, admin, 5)
    assert stock_value() == before  # ichki ko'chirish qiymatni o'zgartirmaydi
    lots = StockLot.objects.filter(warehouse=shop).values_list("received_on", "quantity", "cost")
    assert set(lots) == {(old, 3, Decimal(301)), (new, 2, Decimal(400)), (today, 1, Decimal(500))}
    spent = confirm(write_off(shop, desk, 3), admin)  # ko'chgan eski partiya birinchi chiqadi
    assert spent.items.get().cost == Decimal("301")
    assert_consistent()


def test_reservation_blocks_other_use(
    admin, central, make_variant, receive_stock, make_transfer, write_off
):
    from apps.inventory.services import confirm

    desk = make_variant()
    receive_stock(central, (desk, 5, "10"))
    first, second = make_transfer((desk, 4)), make_transfer((desk, 2))
    for transfer in (first, second):
        services.submit(transfer, admin)
    services.approve(first, {}, admin)
    with pytest.raises(Conflict, match="rezervda"):
        services.approve(second, {}, admin)
    with pytest.raises(Conflict):
        confirm(write_off(central, desk, 2), admin)
    services.cancel(first, admin, "kerak emas")
    assert balance(central, desk) == (5, 0, 0)
    services.approve(second, {}, admin)


def test_partial_approval(admin, central, shop, make_variant, receive_stock, make_transfer):
    desk, chair = make_variant("Stol"), make_variant("Stul")
    receive_stock(central, (desk, 5, "10"), (chair, 5, "10"))
    transfer = make_transfer((desk, 4), (chair, 4))
    services.submit(transfer, admin)
    ids = {item.variant_id: item.pk for item in transfer.items.all()}
    with pytest.raises(Conflict, match="ko'p"):
        services.approve(transfer, {ids[desk.pk]: 5}, admin)
    with pytest.raises(Conflict, match="Hech narsa"):
        services.approve(transfer, {pk: 0 for pk in ids.values()}, admin)
    services.approve(transfer, {ids[desk.pk]: 2, ids[chair.pk]: 0}, admin)
    services.send(transfer, admin)
    with pytest.raises(Conflict, match="kelgan sonini"):
        services.receive(transfer, {}, admin)
    services.receive(transfer, {ids[desk.pk]: 2}, admin)
    assert balance(shop, desk) == (2, 0, 0) and balance(central, chair) == (5, 0, 0)
    assert not StockTransfer.objects.unresolved().exists()


@pytest.mark.parametrize("resolution", ["loss", "return"])
def test_shortage(resolution, admin, central, shop, make_variant, receive_stock, make_transfer):
    desk = make_variant()
    receive_stock(central, (desk, 3, "100"), other_cost="1")
    transfer = arrive(to_transit(make_transfer((desk, 3)), admin), admin, 2)
    item = transfer.items.get()
    assert balance(shop, desk) == (2, 0, 0) and item.difference == -1
    assert StockTransfer.objects.unresolved().exists()
    with pytest.raises(Conflict):
        services.resolve(transfer, item.pk, "accept", admin)
    services.resolve(transfer, item.pk, resolution, admin)
    item.refresh_from_db()
    if resolution == "loss":
        assert stock_value() + item.loss_cost == Decimal("301")
        assert balance(central, desk) == (0, 0, 0)
    else:
        assert stock_value() == Decimal("301") and item.loss_cost is None
        assert balance(central, desk) == (1, 0, 0)
    with pytest.raises(Conflict):
        services.resolve(transfer, item.pk, resolution, admin)
    assert_consistent()


@pytest.mark.parametrize(("resolution", "places"), [("accept", (0, 4)), ("return", (1, 3))])
def test_excess(
    resolution, places, admin, central, shop, make_variant, receive_stock, make_transfer
):
    desk = make_variant()
    receive_stock(central, (desk, 4, "100"))
    transfer = arrive(to_transit(make_transfer((desk, 3)), admin), admin, 4)
    assert balance(shop, desk) == (3, 0, 0)  # ortiqchasi qarorgacha qo'shilmaydi
    services.resolve(transfer, transfer.items.get().pk, resolution, admin)
    assert (balance(central, desk)[0], balance(shop, desk)[0]) == places
    assert stock_value() == 400
    assert_consistent()


def test_wrong_order_is_rejected(admin, central, make_variant, receive_stock, make_transfer):
    desk = make_variant()
    receive_stock(central, (desk, 5, "10"))
    transfer = make_transfer((desk, 1))
    for step in (services.prepare, services.send, services.cancel):
        if step is not services.cancel:
            with pytest.raises(Conflict):
                step(transfer, admin)
    to_transit(transfer, admin)
    for step in (services.cancel, services.send, services.submit):
        with pytest.raises(Conflict):
            step(transfer, admin)
    arrive(transfer, admin, 1)
    with pytest.raises(Conflict):
        arrive(transfer, admin, 1)
    assert StockMovement.objects.aggregate(q=Sum("quantity"))["q"] == 5


@pytest.mark.django_db(transaction=True, serialized_rollback=True)
def test_parallel_transfers(admin, central, shop, make_variant, receive_stock, make_transfer):
    desk = make_variant()
    receive_stock(central, (desk, 5, "10"))
    receive_stock(shop, (desk, 5, "10"))
    there = [make_transfer((desk, 2)) for _ in range(4)]
    back = [make_transfer((desk, 2), source=shop, destination=central) for _ in range(4)]
    for transfer in (*there, *back):
        services.submit(transfer, admin)

    def attempt(transfer):
        try:
            services.approve(transfer, {}, admin)
            services.send(transfer, admin)
            return True
        except Conflict:
            return False
        finally:
            connection.close()

    with ThreadPoolExecutor(4) as pool:
        mixed = [t for pair in zip(there, back, strict=True) for t in pair]
        assert sum(pool.map(attempt, mixed)) == 4  # har tomondan ikkitadan
    assert balance(central, desk) == (1, 0, 4) and balance(shop, desk) == (1, 0, 4)
    assert_consistent()


# ---------- API va ruxsatlar


def act(client, pk, name, **body):
    return client.post(f"{URL}{pk}/{name}/", body, format="json")


def test_request_flow_between_two_employees(
    employee, keeper, as_user, central, shop, make_variant, receive_stock
):
    seller, store = as_user(employee), as_user(keeper)
    desk = make_variant()
    receive_stock(central, (desk, 5, "100"))
    body = {
        "source": central.pk,
        "destination": shop.pk,
        "items": [{"variant": desk.pk, "quantity": 3}],
    }
    created = seller.post(URL, body, format="json")
    assert created.status_code == 201, created.data
    pk = created.data["id"]
    assert created.data["actions"] == ["cancel", "edit", "submit"]
    assert store.get(f"{URL}{pk}/").status_code == 404  # begona qoralama ko'rinmaydi

    submitted = act(seller, pk, "submit").data
    assert submitted["actions"] == ["cancel"]
    assert submitted["items"][0]["available"] == 5  # standart ruxsat: barcha filial qoldig'i
    employee.granted_permissions.remove("stock.view_all")
    employee.save()
    assert seller.get(f"{URL}{pk}/").data["items"][0]["available"] is None
    assert store.get(f"{URL}{pk}/").data["items"][0]["available"] == 5
    assert act(seller, pk, "approve").status_code == 403
    assert store.get(f"{URL}todo/").data["approve"] == 1
    assert act(store, pk, "receive").status_code == 403
    approved = act(store, pk, "approve")
    assert approved.status_code == 200, approved.data
    assert act(seller, pk, "cancel").status_code == 403  # tasdiqlangach muallif bekor qilolmaydi
    assert act(seller, pk, "send").status_code == 403
    assert act(store, pk, "send").status_code == 200
    assert act(store, pk, "send").status_code == 409

    assert seller.get(f"{URL}todo/").data == {"approve": 0, "send": 0, "receive": 1, "resolve": 0}
    row = seller.get("/api/v1/inventory/stock/", {"warehouse": shop.pk}).data["results"][0]
    assert (row["on_hand"], row["incoming"]) == (0, 3)
    item = approved.data["items"][0]["id"]
    done = act(seller, pk, "receive", items=[{"id": item, "quantity": 2}], comment="1 tasi yo'q")
    assert done.data["status"] == "received" and done.data["items"][0]["difference"] == -1
    assert "cost" not in done.data["items"][0]
    assert [e["action"] for e in done.data["events"]] == [
        "create", "submit", "approve", "send", "receive",
    ]  # fmt: skip
    assert act(seller, pk, "resolve", item=item, resolution="loss").status_code == 403
    assert AuditLog.objects.filter(action__startswith="transfer.").count() == 5


def test_no_self_approval(keeper, as_user, central, shop, make_variant, receive_stock):
    store, desk = as_user(keeper), make_variant()
    receive_stock(central, (desk, 5, "100"))
    lines = [{"variant": desk.pk, "quantity": 1}]
    body = {"source": central.pk, "destination": shop.pk, "items": lines}
    pk = store.post(URL, body, format="json").data["id"]
    assert "approve" not in act(store, pk, "submit").data["actions"]
    assert act(store, pk, "approve").status_code == 403
    assert store.get(f"{URL}todo/").data["approve"] == 0


def test_isolation_and_validation(
    employee, admin, as_user, central, shop, make_branch, make_variant, make_transfer
):
    third = make_branch("Sergeli", "sergeli").warehouses.get()
    desk, seller = make_variant(), as_user(employee)
    foreign = make_transfer((desk, 1), source=central, destination=third)
    services.submit(foreign, admin)
    assert seller.get(f"{URL}{foreign.pk}/").status_code == 404
    assert seller.get(URL).data["count"] == 0

    line = {"variant": desk.pk, "quantity": 1}
    good = {"source": central.pk, "destination": shop.pk, "items": [line]}
    for change in (
        {"destination": third.pk},  # ikkala ombor ham begona
        {"destination": central.pk},
        {"items": [line, line]},
        {"items": [{**line, "quantity": 0}]},
    ):
        response = seller.post(URL, {**good, **change}, format="json")
        assert response.status_code == 400, change
    empty = seller.post(URL, {**good, "items": []}, format="json").data
    assert act(seller, empty["id"], "submit").status_code == 409
    places = {p["id"]: p["is_own"] for p in seller.get(f"{URL}places/").data}
    assert places == {central.pk: False, shop.pk: True, third.pk: False}
    employee.granted_permissions.remove("transfer.request")
    assert seller.get(URL).status_code == 403


def test_draft_editing_and_reject(
    employee, keeper, as_user, central, shop, make_variant, receive_stock
):
    seller, desk = as_user(employee), make_variant()
    receive_stock(central, (desk, 5, "100"))
    body = {
        "source": central.pk,
        "destination": shop.pk,
        "items": [{"variant": desk.pk, "quantity": 1}],
    }
    pk = seller.post(URL, body, format="json").data["id"]
    body["items"][0]["quantity"] = 2
    edited = seller.patch(f"{URL}{pk}/", {"items": body["items"]}, format="json")
    assert edited.data["items"][0]["quantity"] == 2
    act(seller, pk, "submit")
    assert seller.patch(f"{URL}{pk}/", {"note": "x"}, format="json").status_code == 409
    store = as_user(keeper)
    assert store.patch(f"{URL}{pk}/", {"note": "x"}, format="json").status_code == 403
    assert act(store, pk, "reject").status_code == 400  # sabab majburiy
    rejected = act(store, pk, "reject", comment="O'zimizga kerak")
    assert rejected.data["events"][-1]["comment"] == "O'zimizga kerak"
    assert balance(central, desk) == (5, 0, 0)


def test_admin_resolves_and_filters(
    admin, as_user, central, shop, make_variant, receive_stock, make_transfer
):
    client, desk = as_user(admin), make_variant()
    receive_stock(central, (desk, 5, "100"))
    transfer = arrive(to_transit(make_transfer((desk, 3)), admin), admin, 1)
    assert client.get(URL, {"todo": "resolve"}).data["count"] == 1
    data = client.get(f"{URL}{transfer.pk}/").data
    assert data["actions"] == ["resolve"] and data["items"][0]["cost"] == "300.00"
    item = data["items"][0]["id"]
    result = act(client, transfer.pk, "resolve", item=item, resolution="loss").data
    assert result["actions"] == [] and result["items"][0]["loss_cost"] == "200.00"
    assert client.get(URL, {"todo": "resolve"}).data["count"] == 0
    assert client.get(URL, {"number": transfer.number}).data["count"] == 1
    assert client.get(URL, {"branch": shop.branch_id}).data["count"] == 1
    assert TransferItem.objects.get().resolution == "loss"


def test_warehouse_with_open_transfer_cannot_be_closed(
    admin, as_user, central, shop, make_variant, receive_stock, make_transfer
):
    desk = make_variant()
    receive_stock(central, (desk, 1, "10"))
    to_transit(make_transfer((desk, 1)), admin)
    client = as_user(admin)
    response = client.patch(f"/api/v1/branches/{shop.branch_id}/", {"is_active": False})
    assert "ko'chirish" in str(response.data["error"]["fields"]["is_active"])
