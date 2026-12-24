from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import EmployeeAssignment, User
from apps.audit.models import AuditLog  # noqa: F401
from apps.inventory import services as inventory
from apps.inventory.models import WriteOff
from apps.sales.models import Customer
from apps.transfers import services as transfers
from apps.transfers.models import StockTransfer

from .conftest import PASSWORD
from .test_orders import place, stocked  # noqa: F401
from .test_sales import desk, sell  # noqa: F401

URL = "/api/v1/activity/"


@pytest.fixture
def day(admin, employee, warehouse, other_branch, stocked, receive_stock, sell):  # noqa: F811
    far = other_branch.warehouses.get()
    receive_stock(warehouse, (stocked, 6, "600"))
    receive_stock(far, (stocked, 6, "600"))
    sell((stocked, 2), cash=2000)
    sell((stocked, 1), place=far, cash=1000)
    neighbour = User.objects.create_user("qoshni", PASSWORD, full_name="Qo'shni")
    EmployeeAssignment.objects.create(user=neighbour, branch=other_branch)
    return far


def test_employee_sees_only_own_shop(day, employee, admin, branch, as_user):
    data = as_user(employee).get(URL).data
    assert [row["id"] for row in data["branches"]] == [branch.pk]
    assert Decimal(data["branches"][0]["revenue"]) == 2000 and data["branches"][0]["sales"] == 1
    assert [row["name"] for row in data["people"]] == ["Sotuvchi"]
    assert {row["branch"] for row in data["feed"]} == {branch.pk}
    assert data["sees_all"] is False and data["new_orders"] == 0


def test_grant_opens_other_shops_without_secrets(day, employee, branch, other_branch, as_user):
    employee.granted_permissions = [*employee.granted_permissions, "activity.view_all"]
    employee.save()
    answer = as_user(employee).get(URL)
    rows = {row["id"]: row for row in answer.data["branches"]}
    assert Decimal(rows[other_branch.pk]["revenue"]) == 1000 and not rows[other_branch.pk]["own"]
    assert {row["name"] for row in answer.data["people"]} == {"Sotuvchi", "Qo'shni"}
    for row in answer.data["feed"]:  # boshqa filial hujjatiga havola berilmaydi
        assert bool(row["path"]) == (row["branch"] == branch.pk)
    text = str(answer.data).lower()
    assert "cost" not in text and "profit" not in text and "balance" not in text
    # Kuzatish huquqi hujjatning o'zini ochmaydi.
    foreign = as_user(User.objects.get(username="direktor")).get("/api/v1/sales/").data["results"]
    far_sale = next(row for row in foreign if Decimal(row["total"]) == 1000)
    assert as_user(employee).get(f"/api/v1/sales/{far_sale['id']}/").status_code == 404


def test_last_seen_and_online(day, employee, admin, as_user):
    client = APIClient()
    token = client.post(
        "/api/v1/auth/login/", {"username": "sotuvchi", "password": PASSWORD}, format="json"
    ).data["access"]
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
    assert client.get("/api/v1/auth/me/").status_code == 200
    employee.refresh_from_db()
    first = employee.last_seen_at
    assert first and timezone.now() - first < timedelta(seconds=30)
    client.get("/api/v1/auth/me/")
    employee.refresh_from_db()
    assert employee.last_seen_at == first  # bir daqiqa ichida qayta yozilmaydi

    def online():
        people = as_user(admin).get(URL).data["people"]
        return {row["name"]: row["online"] for row in people}

    assert online() == {"Direktor": False, "Sotuvchi": True, "Qo'shni": False}
    User.objects.filter(pk=employee.pk).update(last_seen_at=timezone.now() - timedelta(minutes=9))
    assert online()["Sotuvchi"] is False


def test_new_reports_balance(day, admin, employee, branch, warehouse, stocked, as_user, sell):  # noqa: F811
    boss = as_user(admin)
    today = str(timezone.localdate())
    month = {"date_from": today, "date_to": today}
    customer = Customer.objects.create(name="Aziz", phone="+998901234567")
    sell((stocked, 1), customer=customer, cash=1000)
    document = WriteOff.objects.create(warehouse=warehouse, reason="lost", created_by=employee)
    document.items.create(variant=stocked, quantity=1)
    inventory.confirm(document, admin)
    transfer = StockTransfer.objects.create(source=warehouse, destination=day, created_by=employee)
    item = transfer.items.create(variant=stocked, quantity=1)
    transfer = transfers.submit(transfer, employee)
    transfer = transfers.send(transfers.approve(transfer, {}, admin), admin)
    transfers.receive(transfer, {item.pk: 1}, admin)

    def report(code, **extra):
        answer = boss.get(f"/api/v1/reports/{code}/", {**month, **extra})
        assert answer.status_code == 200, answer.data
        return answer.data

    flow = report("stock-flow", branch=branch.pk)["rows"][0]
    parts = [flow[key] for key in ("opening", "received", "sold", "moved", "fixed")]
    assert parts == [0, 11, -3, -1, -1] and sum(parts) == flow["closing"]
    assert flow["closing"] == warehouse.balances.get(variant=stocked).on_hand
    for row in report("cash")["rows"]:
        keys = ("opening", "sold", "refund", "expense", "supplier", "other")
        assert sum(Decimal(row[key]) for key in keys) == Decimal(row["closing"])
    assert Decimal(report("cash")["total"]["closing"]) == 4000
    [buyer] = report("customers")["rows"]
    assert (buyer["name"], buyer["count"], Decimal(buyer["revenue"])) == ("Aziz", 1, 1000)
    work = {row["name"]: row for row in report("staff-work")["rows"]}
    assert work["Direktor"]["sales"] == 3 and work["Direktor"]["received"] == 1
    assert work["Sotuvchi"]["writeoffs"] == 1
    assert report("transfers")["rows"][0]["arrived"] == 1
    employee.granted_permissions = [*employee.granted_permissions, "report.view"]
    employee.save()
    assert as_user(employee).get("/api/v1/reports/cash/", month).status_code == 403


def test_every_report_opens_and_exports(day, admin, as_user):
    boss = as_user(admin)
    today = str(timezone.localdate())
    period = {"date_from": today, "date_to": today}
    reports = boss.get("/api/v1/reports/").data["reports"]
    assert {row["group"] for row in reports} == {"sales", "people", "stock", "money"}
    for row in reports:
        answer = boss.get(f"/api/v1/reports/{row['code']}/", period)
        assert answer.status_code == 200, row["code"]
        keys = {column["key"] for column in answer.data["columns"]}
        assert set(answer.json()["chart"]) <= keys, row["code"]
        for file in ("xlsx", "pdf", "csv"):
            url = f"/api/v1/reports/{row['code']}/export/"
            assert boss.get(url, {**period, "file": file}).status_code == 200, row["code"]
