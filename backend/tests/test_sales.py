from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from decimal import Decimal
from uuid import uuid4

import pytest
from django.db import connection
from django.db.models import Sum
from django.utils import timezone

from apps.audit.models import AuditLog
from apps.catalog.models import BranchPrice
from apps.common.exceptions import Conflict
from apps.finance import selectors
from apps.finance import services as money
from apps.finance.models import MoneyAccount, MoneyEntry
from apps.inventory.models import StockLot, StockMovement
from apps.sales import services
from apps.sales.models import Customer, Sale
from apps.sales.services import Checkout

from .test_inventory import assert_consistent, on_hand, stock_value

URL = "/api/v1/sales/"


@pytest.fixture
def customer(db):
    return Customer.objects.create(name="Aziza", phone="+998901112233")


@pytest.fixture
def desk(make_variant):
    return make_variant("Stol", price=1000)


@pytest.fixture
def sell(admin, warehouse):
    """sell((variant, miqdor), ..., cash=1000, card=500, discount=0)"""

    def make(*lines, discount=0, customer=None, due=None, place=None, actor=None, **paid):
        place = place or warehouse
        prices = services.branch_prices(place.branch_id, [variant for variant, _ in lines])
        total = sum(prices[v.pk] * n for v, n in lines) - discount
        return services.create_sale(
            warehouse=place,
            lines=list(lines),
            expected_total=Decimal(total),
            checkout=Checkout([(m, Decimal(a)) for m, a in paid.items()], due),
            actor=actor or admin,
            customer=customer,
            discount=Decimal(discount),
        )

    return make


def post(client, path, body, key=None):
    return client.post(path, body, format="json", headers={"Idempotency-Key": key or uuid4().hex})


def balances(branch):
    return {a.method: a.balance for a in MoneyAccount.objects.filter(branch=branch)}


def assert_money_consistent():
    for account in MoneyAccount.objects.all():
        moved = account.entries.aggregate(s=Sum("amount", default=0))["s"]
        assert account.balance == moved


def month_profit(branch):
    today = timezone.localdate()
    return selectors.profit([branch], today.replace(day=1), today)[0]


def test_sale_snapshots_price_and_fifo_cost(warehouse, desk, receive_stock, sell):
    today = timezone.localdate()
    receive_stock(warehouse, (desk, 2, "600"), date=today - timedelta(days=5))
    receive_stock(warehouse, (desk, 3, "700"), date=today)
    BranchPrice.objects.create(variant=desk, branch=warehouse.branch, price=1200)
    sale = sell((desk, 3), cash=3600)
    item = sale.items.get()
    assert (item.unit_price, item.cost, sale.total) == (1200, 1900, 3600)
    desk.price = 5
    desk.save()
    BranchPrice.objects.all().delete()
    sale.refresh_from_db()
    assert (sale.total, sale.cost, sale.items.get().unit_price) == (3600, 1900, 1200)
    assert on_hand(warehouse, desk) == 2
    assert_consistent()
    assert_money_consistent()


def test_cannot_sell_more_than_stock(warehouse, desk, receive_stock, sell):
    receive_stock(warehouse, (desk, 5, "600"))
    with pytest.raises(Conflict, match="5 ta bor"):
        sell((desk, 6), cash=6000)
    assert not Sale.objects.exists() and not MoneyEntry.objects.exists()
    assert on_hand(warehouse, desk) == 5


def test_mixed_payment(warehouse, branch, desk, receive_stock, sell):
    receive_stock(warehouse, (desk, 3, "600"))
    sale = sell((desk, 3), cash=1000, card=1500, bank=500)
    assert sale.debt == 0 and sale.payments.count() == 3
    assert balances(branch) == {"cash": 1000, "card": 1500, "bank": 500}
    assert_money_consistent()


@pytest.mark.django_db(transaction=True, serialized_rollback=True)
def test_last_item_is_sold_once(warehouse, branch, desk, receive_stock, sell):
    receive_stock(warehouse, (desk, 1, "600"))

    def attempt(_):
        try:
            sell((desk, 1), cash=1000)
            return True
        except Conflict:
            return False
        finally:
            connection.close()

    with ThreadPoolExecutor(4) as pool:
        assert sum(pool.map(attempt, range(4))) == 1
    assert Sale.objects.count() == 1 and balances(branch) == {"cash": 1000}
    assert_consistent()
    assert_money_consistent()


@pytest.mark.django_db(transaction=True, serialized_rollback=True)
def test_repeated_request_sells_once(warehouse, desk, receive_stock, employee, as_user):
    receive_stock(warehouse, (desk, 5, "600"))
    body = sale_body(warehouse, desk, 1, 1000)

    def attempt(_):
        try:
            return post(as_user(employee), URL, body, key="bitta-kalit-1")
        finally:
            connection.close()

    with ThreadPoolExecutor(3) as pool:
        responses = list(pool.map(attempt, range(3)))
    assert {r.status_code for r in responses} == {201}
    assert len({r.data["id"] for r in responses}) == 1
    assert Sale.objects.count() == 1 and on_hand(warehouse, desk) == 4
    other = sale_body(warehouse, desk, 2, 2000)
    assert post(as_user(employee), URL, other, key="bitta-kalit-1").status_code == 409
    assert as_user(employee).post(URL, body, format="json").status_code == 400


def test_discount_is_split_without_lost_cents(warehouse, make_variant, receive_stock, sell):
    variants = [make_variant(name, price=price) for name, price in (("A", 333), ("B", 77))]
    receive_stock(warehouse, *((v, 9, "10") for v in variants))
    sale = sell((variants[0], 7), (variants[1], 3), discount=100, cash=2462)
    assert sum(item.total for item in sale.items.all()) == sale.total == 2462


def test_return_restores_stock_cost_and_money(warehouse, branch, desk, receive_stock, sell, admin):
    today = timezone.localdate()
    receive_stock(warehouse, (desk, 1, "600"), date=today - timedelta(days=5), other_cost="0.01")
    receive_stock(warehouse, (desk, 4, "700"), date=today)
    before = stock_value()
    sale = sell((desk, 3), discount=100, cash=2900)
    item = sale.items.get()
    first = services.return_items(sale, {item.pk: 1}, "cash", "Rangi yoqmadi", admin)
    assert (first.total, first.cost) == (Decimal("966.67"), Decimal("600.01"))
    lot = StockLot.objects.order_by("-id").first()
    assert lot.warehouse == warehouse and lot.received_on == today - timedelta(days=5)
    second = services.return_items(sale, {item.pk: 2}, "cash", "Rangi yoqmadi", admin)
    sale.refresh_from_db()
    assert first.total + second.total == 2900 and sale.paid == 0 and sale.returned_total == 2900
    assert stock_value() == before and on_hand(warehouse, desk) == 5
    assert balances(branch) == {"cash": 0}
    assert month_profit(branch)["gross_profit"] == 0
    with pytest.raises(Conflict, match="0 ta"):
        services.return_items(sale, {item.pk: 1}, "cash", "yana", admin)
    assert_consistent()
    assert_money_consistent()


def test_refund_needs_money_in_that_account(warehouse, desk, receive_stock, sell, admin):
    receive_stock(warehouse, (desk, 1, "600"))
    sale = sell((desk, 1), card=1000)
    with pytest.raises(Conflict, match="Naqd"):
        services.return_items(sale, {sale.items.get().pk: 1}, "cash", "sabab", admin)
    assert on_hand(warehouse, desk) == 0


def test_return_reduces_debt_first(warehouse, branch, desk, receive_stock, sell, admin, customer):
    receive_stock(warehouse, (desk, 3, "600"))
    due = timezone.localdate() + timedelta(days=10)
    sale = sell((desk, 3), cash=1500, customer=customer, due=due)
    assert sale.debt == 1500
    item = sale.items.get().pk
    first = services.return_items(sale, {item: 1}, "", "sabab", admin)
    sale.refresh_from_db()
    assert first.refunded == 0 and sale.debt == 500
    second = services.return_items(sale, {item: 1}, "cash", "sabab", admin)
    sale.refresh_from_db()
    assert second.refunded == 500 and sale.debt == 0 and sale.paid == 1000
    assert balances(branch) == {"cash": 1000}


def test_debt_payment_and_its_reversal(
    warehouse, branch, desk, receive_stock, sell, admin, customer
):
    receive_stock(warehouse, (desk, 1, "600"))
    sale = sell((desk, 1), customer=customer, due=timezone.localdate())
    payment = services.pay_debt(sale, "bank", Decimal(400), admin)
    sale.refresh_from_db()
    assert sale.debt == 600
    services.reverse_payment(payment, "Xato summa", admin)
    sale.refresh_from_db()
    assert sale.debt == 1000 and balances(branch) == {"bank": 0}
    with pytest.raises(Conflict, match="allaqachon"):
        services.reverse_payment(payment, "yana", admin)
    assert_money_consistent()


def test_transfer_does_not_change_profit(warehouse, other_branch, desk, receive_stock, sell, admin):
    from apps.transfers import services as transfers
    from apps.transfers.models import StockTransfer

    source = other_branch.warehouses.get()
    receive_stock(source, (desk, 2, "600"))
    transfer = StockTransfer.objects.create(source=source, destination=warehouse, created_by=admin)
    item = transfer.items.create(variant=desk, quantity=2)
    transfers.submit(transfer, admin)
    transfers.approve(transfer, {}, admin)
    transfers.send(transfer, admin)
    transfers.receive(transfer, {item.pk: 2}, admin)
    for place in (warehouse.branch, other_branch):
        row = month_profit(place)
        assert row["revenue"] == row["net_profit"] == 0
    sell((desk, 2), cash=2000)
    assert month_profit(warehouse.branch)["gross_profit"] == 800


# ---------- API


def sale_body(warehouse, variant, quantity, total, **extra):
    return {
        "warehouse": warehouse.pk,
        "items": [{"variant": variant.pk, "quantity": quantity}],
        "expected_total": total,
        "payments": [{"method": "cash", "amount": total}] if total else [],
        **extra,
    }


def test_sale_api_hides_cost_and_checks_price(warehouse, desk, receive_stock, employee, as_user):
    receive_stock(warehouse, (desk, 5, "600"))
    client = as_user(employee)
    created = post(client, URL, sale_body(warehouse, desk, 2, 2000))
    assert created.status_code == 201, created.data
    data = created.data
    assert data["status"] == "completed" and data["net_profit"] is None
    assert not {"cost", "profit"} & set(data) and "cost" not in data["items"][0]
    wrong = post(client, URL, sale_body(warehouse, desk, 2, 1500))
    assert wrong.status_code == 409 and "narxi" in wrong.data["error"]["message"]
    found = client.get(f"{URL}products/", {"warehouse": warehouse.pk, "search": "stol"}).data
    assert found["results"][0]["price"] == "1000.00" and found["results"][0]["available"] == 3
    assert AuditLog.objects.filter(action="sale.create").count() == 1


def test_credit_rules(warehouse, desk, receive_stock, employee, as_user, customer):
    receive_stock(warehouse, (desk, 5, "600"))
    client = as_user(employee)
    today = timezone.localdate()
    part = [{"method": "cash", "amount": 300}]
    credit = {"customer": customer.pk, "due_date": str(today), "payments": part}
    body = sale_body(warehouse, desk, 1, 1000, **credit)
    assert "payments" in post(client, URL, body).data["error"]["fields"]
    employee.granted_permissions.append("sale.credit")
    employee.save()
    for bad, name in (
        ({"customer": None}, "customer"),
        ({"due_date": None}, "due_date"),
        ({"due_date": str(today - timedelta(days=1))}, "due_date"),
        ({"payments": [{"method": "cash", "amount": 1001}]}, "payments"),
    ):
        assert name in post(client, URL, {**body, **bad}).data["error"]["fields"]
    sale = post(client, URL, body).data
    assert sale["debt"] == "700.00"
    assert client.get("/api/v1/customers/", {"has_debt": True}).data["results"][0]["debt"] == (
        "700.00"
    )
    assert client.get(f"{URL}debts/").data == {"total": "700.00", "overdue": "0.00"}
    Sale.objects.update(due_date=today - timedelta(days=1))
    assert client.get(URL, {"debt": "overdue"}).data["count"] == 1
    pay = f"{URL}{sale['id']}/pay/"
    assert post(client, pay, {"method": "card", "amount": 701}).status_code == 400
    assert post(client, pay, {"method": "card", "amount": 700}).data["debt"] == "0.00"


def test_discount_over_limit_needs_approval(
    warehouse, branch, desk, receive_stock, employee, admin, as_user
):
    receive_stock(warehouse, (desk, 5, "600"))
    seller, boss = as_user(employee), as_user(admin)

    def discounted(amount):
        return post(seller, URL, sale_body(warehouse, desk, 1, 1000 - amount, discount=amount))

    assert discounted(50).status_code == 400
    employee.granted_permissions.append("sale.discount")
    employee.discount_limit = 5
    employee.save()
    assert discounted(50).data["status"] == "completed"
    waiting = discounted(51).data
    assert waiting["status"] == "pending" and waiting["debt"] == "0.00"
    assert on_hand(warehouse, desk) == 4 and balances(branch) == {"cash": 950}
    path = f"{URL}{waiting['id']}/"
    payment = {"payments": [{"method": "cash", "amount": 949}]}
    assert post(seller, f"{path}complete/", payment).status_code == 409
    assert seller.post(f"{path}decide/", {"approved": True}, format="json").status_code == 403
    assert boss.get(f"{URL}todo/").data["approve"] == 1
    assert boss.post(f"{path}decide/", {"approved": False}, format="json").status_code == 400
    boss.post(f"{path}decide/", {"approved": True}, format="json")
    assert seller.get(f"{URL}todo/").data == {"approve": 0, "complete": 1}
    assert post(seller, f"{path}complete/", payment).data["status"] == "completed"
    assert on_hand(warehouse, desk) == 3 and balances(branch) == {"cash": 1899}


def test_isolation_and_refund_permission(
    warehouse, other_branch, desk, receive_stock, employee, admin, as_user, sell, customer
):
    foreign = other_branch.warehouses.get()
    receive_stock(foreign, (desk, 5, "600"))
    receive_stock(warehouse, (desk, 5, "600"))
    theirs = sell((desk, 1), place=foreign, customer=customer, due=timezone.localdate())
    mine = sell((desk, 1), cash=1000)
    client = as_user(employee)
    assert [s["id"] for s in client.get(URL).data["results"]] == [mine.pk]
    assert client.get(f"{URL}{theirs.pk}/").status_code == 404
    assert client.get("/api/v1/customers/").data["results"][0]["debt"] == "0.00"
    assert post(client, URL, sale_body(foreign, desk, 1, 1000)).status_code == 400
    products = {"warehouse": foreign.pk, "search": "stol"}
    assert client.get(f"{URL}products/", products).status_code == 404
    body = {"items": [{"id": mine.items.get().pk, "quantity": 1}], "method": "cash", "reason": "x"}
    assert post(client, f"{URL}{mine.pk}/returns/", body).status_code == 403
    employee.granted_permissions.append("sale.refund")
    done = post(client, f"{URL}{mine.pk}/returns/", body)
    assert done.data["returns"][0]["refunded"] == "1000.00"
    assert StockMovement.objects.filter(kind="sale_return").count() == 1


def test_customer_phone_is_unique(employee, as_user, customer):
    client = as_user(employee)
    for phone in ("90 111-22-33", "998901112233"):
        response = client.post("/api/v1/customers/", {"name": "Boshqa", "phone": phone})
        assert "Aziza" in response.data["error"]["fields"]["phone"][0]
    assert client.post("/api/v1/customers/", {"name": "X", "phone": "123"}).status_code == 400
    created = client.post("/api/v1/customers/", {"name": "Bobur", "phone": "(93) 5556677"})
    assert created.data["phone"] == "+998935556677"


def test_branch_with_money_cannot_be_closed(admin, as_user, branch):
    money.post(branch.pk, "cash", Decimal(10), "deposit", admin, note="boshlang'ich")
    response = as_user(admin).patch(f"/api/v1/branches/{branch.pk}/", {"is_active": False})
    assert "pul" in str(response.data["error"]["fields"])


def test_sale_products_show_other_warehouses_when_permitted(
    warehouse, other_branch, desk, receive_stock, employee, as_user
):
    foreign = other_branch.warehouses.get()
    receive_stock(foreign, (desk, 4, "600"))
    client = as_user(employee)

    found = client.get(f"{URL}products/", {"warehouse": warehouse.pk, "search": ""}).data
    row = next(item for item in found["results"] if item["id"] == desk.pk)
    assert row["available"] == 0
    assert row["other_warehouses"] == [
        {"warehouse": foreign.pk, "warehouse_name": str(foreign), "available": 4}
    ]

    employee.granted_permissions = [p for p in employee.granted_permissions if p != "stock.view_all"]
    employee.save(update_fields=["granted_permissions"])
    restricted = client.get(f"{URL}products/", {"warehouse": warehouse.pk, "search": "stol"}).data
    assert restricted["results"][0]["other_warehouses"] == []


def test_employee_can_set_custom_sale_price_and_profit_tracks_fifo_cost(
    warehouse, desk, receive_stock, employee, admin, as_user
):
    receive_stock(warehouse, (desk, 5, "600"))
    seller = as_user(employee)
    # Tavsiya narxi 1000, lekin xodim xaridor bilan 1250 dan kelishib sotdi
    body = {
        "warehouse": warehouse.pk,
        "items": [{"variant": desk.pk, "quantity": 2, "unit_price": "1250"}],
        "expected_total": "2500",
        "payments": [{"method": "cash", "amount": "2500"}],
    }
    created = post(seller, URL, body)
    assert created.status_code == 201, created.data
    assert created.data["total"] == "2500.00"
    assert created.data["items"][0]["unit_price"] == "1250.00"
    # Admin foyda hisobini tekshiradi: 2500 - (2 * 600 FIFO kelish narxi) = 1300
    detail = as_user(admin).get(f"{URL}{created.data['id']}/").data
    assert detail["cost"] == "1200.00" and detail["profit"] == "1300.00"
