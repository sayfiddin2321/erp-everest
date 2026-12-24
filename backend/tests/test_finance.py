from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone

from apps.finance import services
from apps.finance.models import Expense
from apps.inventory.services import confirm

from .test_sales import assert_money_consistent, balances, desk, post, sell  # noqa: F401

EXPENSES = "/api/v1/expenses/"
CASH = "/api/v1/cash/"


@pytest.fixture
def fill(admin, branch):
    def deposit(amount, method="cash", place=branch):
        services.post(place.pk, method, Decimal(amount), "deposit", admin, note="Boshlang'ich")

    return deposit


def expense(branch, amount=100, **extra):
    body = {"branch": branch.pk, "method": "cash", "amount": amount, "category": "rent"}
    return {**body, "date": str(timezone.localdate()), **extra}


def grant(user, *codes):
    user.granted_permissions = [*user.granted_permissions, *codes]
    user.save()


def test_expense_and_reversal(employee, admin, as_user, branch, other_branch, fill):
    client, boss = as_user(employee), as_user(admin)
    assert post(client, EXPENSES, expense(branch)).status_code == 409  # kassa bo'sh
    fill(1000)
    created = post(client, EXPENSES, expense(branch))
    assert created.status_code == 201, created.data
    assert balances(branch) == {"cash": 900}
    assert post(client, EXPENSES, expense(other_branch)).status_code == 400
    assert post(client, EXPENSES, expense(branch, category="other")).status_code == 400
    tomorrow = str(timezone.localdate() + timedelta(days=1))
    assert post(client, EXPENSES, expense(branch, date=tomorrow)).status_code == 400
    path = f"{EXPENSES}{created.data['id']}/reverse/"
    assert client.post(path, {"reason": "xato"}).status_code == 403
    assert boss.post(path, {"reason": "xato"}).data["reversal_reason"] == "xato"
    assert boss.post(path, {"reason": "xato"}).status_code == 409
    assert balances(branch) == {"cash": 1000}
    assert client.delete(f"{EXPENSES}{created.data['id']}/").status_code in (404, 405)
    assert_money_consistent()


def test_employee_sees_only_own_expenses(employee, admin, as_user, branch, fill):
    fill(1000)
    post(as_user(admin), EXPENSES, expense(branch, category="salary"))
    client = as_user(employee)
    post(client, EXPENSES, expense(branch))
    assert client.get(EXPENSES).data["count"] == 1
    grant(employee, "report.view")
    assert client.get(EXPENSES).data["count"] == 2


def test_supplier_debt(employee, admin, as_user, branch, warehouse, desk, receive_stock, fill):  # noqa: F811
    receive_stock(warehouse, (desk, 2, "500"), transport_cost="50")
    client = as_user(employee)
    grant(employee, "stock.receive")
    [row] = client.get("/api/v1/suppliers/").data["results"]
    assert row["debt"] is None
    fill(2000, "bank")
    body = {"branch": branch.pk, "supplier": row["id"], "method": "bank", "amount": 300}
    assert post(client, "/api/v1/supplier-payments/", body).status_code == 403
    grant(employee, "supplier.pay")
    payment = post(client, "/api/v1/supplier-payments/", body).data
    assert client.get("/api/v1/suppliers/").data["results"][0]["debt"] == "750.00"
    path = f"/api/v1/supplier-payments/{payment['id']}/reverse/"
    as_user(admin).post(path, {"reason": "xato"})
    assert client.get("/api/v1/suppliers/").data["results"][0]["debt"] == "1050.00"


def test_cash_operations(employee, as_user, branch, other_branch, fill):
    client = as_user(employee)
    assert client.get(f"{CASH}balances/").status_code == 403
    grant(employee, "cash.manage")
    fill(500, place=other_branch)
    base = {"branch": branch.pk, "method": "cash", "note": "Ertalabki mayda pul"}
    post(client, f"{CASH}operation/", {**base, "kind": "deposit", "amount": 1000})
    over = post(client, f"{CASH}operation/", {**base, "kind": "withdraw", "amount": 1001})
    assert over.status_code == 409
    move = {**base, "to_branch": branch.pk, "to_method": "bank", "amount": 400}
    assert post(client, f"{CASH}move/", move, key="takror-kalit").status_code == 204
    assert post(client, f"{CASH}move/", move, key="takror-kalit").status_code == 204
    foreign = {**move, "to_branch": other_branch.pk}
    assert post(client, f"{CASH}move/", foreign).status_code == 400
    assert post(client, f"{CASH}move/", {**move, "to_method": "cash"}).status_code == 400
    [row] = client.get(f"{CASH}balances/").data
    assert (row["cash"], row["bank"], row["closed_at"]) == ("600.00", "400.00", None)
    assert client.get(CASH).data["count"] == 3
    assert_money_consistent()


def test_cash_closing(employee, as_user, branch, fill):
    grant(employee, "cash.manage")
    client = as_user(employee)
    fill(1000)
    body = {"branch": branch.pk, "expected": 1000, "actual": 950}
    assert "note" in post(client, f"{CASH}close/", body).data["error"]["fields"]
    stale = post(client, f"{CASH}close/", {**body, "expected": 900, "note": "Mayda pul"})
    assert stale.status_code == 409
    done = post(client, f"{CASH}close/", {**body, "note": "Mayda pul"})
    assert done.data["difference"] == "-50.00"
    assert balances(branch) == {"cash": 950}
    assert_money_consistent()


def test_profit_report(
    admin, employee, as_user, branch, warehouse, other_branch, desk, receive_stock, sell,  # noqa: F811
    write_off, fill,
):  # fmt: skip
    from apps.sales import services as sales

    receive_stock(warehouse, (desk, 10, "600"))
    receive_stock(other_branch.warehouses.get(), (desk, 1, "600"))
    sale = sell((desk, 4), discount=200, cash=3800)
    sell((desk, 1), cash=1000, place=other_branch.warehouses.get())
    sales.return_items(sale, {sale.items.get().pk: 1}, "cash", "sabab", admin)  # 950
    confirm(write_off(warehouse, desk, 1), admin)
    boss = as_user(admin)
    post(boss, EXPENSES, expense(branch, 100))
    old = str(timezone.localdate() - timedelta(days=400))
    post(boss, EXPENSES, expense(branch, 70, date=old))
    wrong = post(boss, EXPENSES, expense(branch, 30, category="repair")).data
    boss.post(f"{EXPENSES}{wrong['id']}/reverse/", {"reason": "xato"})
    services.close_cash(branch.pk, Decimal(2680), Decimal(2670), "kam", admin)

    today = str(timezone.localdate())
    period = {"date_from": today, "date_to": today}
    data = boss.get("/api/v1/finance/profit/", period).data
    row = next(r for r in data["branches"] if r["branch"] == branch.pk)
    expected = {
        "revenue": 2850, "cost": 1800, "gross_profit": 1050, "expenses": 100,
        "stock_result": -600, "cash_result": -10, "net_profit": 340,
    }  # fmt: skip
    assert {key: Decimal(row[key]) for key in expected} == expected
    assert Decimal(data["total"]["net_profit"]) == 740 and data["total"]["sales"] == 2
    assert data["total"]["expenses_by_category"] == {"rent": "100.00"}
    detail = boss.get(f"/api/v1/sales/{sale.pk}/").data
    assert (detail["profit"], detail["net_profit"]) == ("1050.00", "950.00")

    client = as_user(employee)
    assert client.get("/api/v1/finance/profit/", period).status_code == 403
    grant(employee, "report.view")
    assert client.get("/api/v1/finance/profit/", period).status_code == 403  # cost.view ham kerak
    grant(employee, "cost.view")
    own = client.get("/api/v1/finance/profit/", period).data
    assert [r["branch"] for r in own["branches"]] == [branch.pk]
    assert Decimal(own["total"]["net_profit"]) == 340
    foreign = {**period, "branch": other_branch.pk}
    assert client.get("/api/v1/finance/profit/", foreign).status_code == 400
    assert Expense.objects.count() == 3
