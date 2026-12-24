import csv
from datetime import datetime, timedelta
from decimal import Decimal
from io import BytesIO, StringIO

import pytest
from django.utils import timezone
from openpyxl import load_workbook

from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.finance.models import Expense
from apps.inventory import services as inventory
from apps.orders import services as orders
from apps.reports import export, tables
from apps.sales.models import Customer, Sale
from apps.sales.services import Checkout, return_items

from .test_orders import place, run_to_delivered, stocked  # noqa: F401
from .test_sales import desk, sell  # noqa: F401

URL = "/api/v1/reports/"
ALL = "report.view", "cost.view", "supplier.pay"


@pytest.fixture
def analyst(employee):
    """Chilonzor xodimi, hisobot ruxsati bilan, tannarxsiz."""
    employee.granted_permissions = [*employee.granted_permissions, "report.view"]
    employee.save()
    return employee


@pytest.fixture
def month():
    today = timezone.localdate()
    return {"date_from": str(today - timedelta(days=29)), "date_to": str(today)}


@pytest.fixture
def trade(admin, warehouse, other_branch, stocked, receive_stock, sell, place):  # noqa: F811
    """Chegirma, qaytarish, qarz, onlayn buyurtma va ikkinchi filial savdosi."""
    chair = tables.ProductVariant.objects.get(pk=stocked.pk).product.variants.create(
        sku="KR-1", price=500, color="Qora"
    )
    far = other_branch.warehouses.get()
    receive_stock(warehouse, (stocked, 5, "600"), (chair, 10, "200"))
    receive_stock(far, (stocked, 4, "650"))
    customer = Customer.objects.create(name="=Anvar", phone="+998901234567")
    sale = sell((stocked, 2), (chair, 3), discount=101, cash=3399)
    return_items(sale, {sale.items.first().pk: 1}, "cash", "Yoqmadi", admin)
    today = timezone.localdate()
    credit = sell((chair, 2), customer=customer, due=today, cash=400)
    Sale.objects.filter(pk=credit.pk).update(due_date=today - timedelta(days=3))
    sell((stocked, 1), place=far, cash=1000)
    order = orders.update(place(source="telegram"), {"service_fee": Decimal(150)})
    order = run_to_delivered(orders.confirm(order, warehouse, admin), admin)
    orders.complete(order, Checkout([("cash", Decimal(1150))], None), admin)
    place(phone="+998901112244")
    Expense.objects.create(
        branch=warehouse.branch, method="cash", amount=300, created_by=admin, category="rent"
    )


def test_every_view_shows_the_same_money(trade, admin, as_user, month):
    boss = as_user(admin)

    def total(code):
        answer = boss.get(f"{URL}{code}/", month)
        assert answer.status_code == 200, answer.data
        return answer.data["total"]

    expected = boss.get("/api/v1/finance/profit/", month).data["total"]
    revenue, gross = Decimal(expected["revenue"]), Decimal(expected["gross_profit"])
    assert revenue > 0
    for code in ("sales", "products", "branches", "employees"):
        assert (total(code)["revenue"], total(code)["profit"]) == (revenue, gross), code
    listed = total("sales-list")
    assert listed["total"] - listed["returned"] == revenue and listed["profit"] == gross
    assert total("profit")["net_profit"] == Decimal(expected["net_profit"])
    assert total("online")["revenue"] == 1150
    assert total("debts")["debt"] == 600 and total("expenses")["amount"] == 300
    board = boss.get(f"{URL}dashboard/", month).data
    assert Decimal(board["current"]["revenue"]) == revenue
    for part in ("series", "branches", "sources"):
        assert sum(Decimal(row["revenue"]) for row in board[part]) == revenue, part
    assert Decimal(board["current"]["net_profit"]) == Decimal(expected["net_profit"])
    assert len(board["series"]) == 30 and board["previous"]["count"] == 0


def test_online_counts(trade, admin, as_user, month):
    rows = {row["name"]: row for row in as_user(admin).get(f"{URL}online/", month).data["rows"]}
    telegram, site = rows["Telegram"], rows["Sayt"]
    assert (telegram["count"], telegram["done"], telegram["active"]) == (1, 1, 0)
    assert (site["count"], site["done"], site["active"]) == (1, 0, 1)
    assert telegram["revenue"] == 1150 and site["revenue"] == 0


def test_cost_never_reaches_unauthorised_eyes(trade, analyst, as_user, month):
    reader = as_user(analyst)
    codes = {item["code"] for item in reader.get(URL).data["reports"]}
    assert "profit" not in codes and "supplier-debts" not in codes
    for code in tables.REPORTS:
        answer = reader.get(f"{URL}{code}/", month)
        if code not in codes:
            assert answer.status_code == 403
            assert reader.get(f"{URL}{code}/export/", {**month, "file": "csv"}).status_code == 403
            continue
        assert answer.status_code == 200, code
        keys = {column["key"] for column in answer.data["columns"]} | set(answer.data["total"])
        for row in answer.data["rows"]:
            keys |= set(row)
        assert not keys & {"cost", "profit", "value", "net_profit"}, code
        if code in ("purchases", "writeoffs"):
            assert "amount" not in keys
        exported = reader.get(f"{URL}{code}/export/", {**month, "file": "csv"})
        assert exported.status_code == 200
        assert "Tannarx" not in exported.content.decode("utf-8-sig")
    assert "net_profit" not in reader.get(f"{URL}dashboard/", month).data["current"]


def test_reports_are_limited_to_own_branch(trade, analyst, other_branch, as_user, month):
    reader = as_user(analyst)
    for code in ("sales-list", "branches", "purchases", "stock", "debts", "expenses"):
        content = reader.get(f"{URL}{code}/export/", {**month, "file": "csv"}).content
        assert "Yunusobod" not in content.decode("utf-8-sig"), code
    own = reader.get(f"{URL}sales/", month).data["total"]["revenue"]
    assert own == sum(
        sale.total - sale.returned_total
        for sale in Sale.objects.filter(completed_at__isnull=False).exclude(
            warehouse__branch=other_branch
        )
    )
    foreign = {**month, "branch": other_branch.pk}
    for path in ("sales/", "dashboard/", "sales/export/"):
        assert reader.get(f"{URL}{path}", {**foreign, "file": "csv"}).status_code == 400


def test_permission_and_bad_input(employee, admin, as_user, month):
    for path in ("", "dashboard/", "sales/", "sales/export/"):
        assert as_user(employee).get(f"{URL}{path}", month).status_code == 403
    boss = as_user(admin)
    assert boss.get(f"{URL}yoq/", month).status_code == 404
    assert boss.get(f"{URL}sales/").status_code == 400
    assert boss.get(f"{URL}sales/export/", {**month, "file": "exe"}).status_code == 400
    backwards = {"date_from": month["date_to"], "date_to": month["date_from"]}
    assert boss.get(f"{URL}sales/", backwards).status_code == 400


def test_day_ends_at_midnight_in_tashkent(warehouse, stocked, sell, admin, as_user):  # noqa: F811
    zone = timezone.get_current_timezone()
    late, early = sell((stocked, 1), cash=1000), sell((stocked, 1), cash=1000)
    for sale, moment in ((late, (2026, 3, 1, 23, 59, 59)), (early, (2026, 3, 2, 0, 0, 0))):
        Sale.objects.filter(pk=sale.pk).update(completed_at=datetime(*moment, tzinfo=zone))
    boss = as_user(admin)
    day = {"date_from": "2026-03-01", "date_to": "2026-03-01"}
    [row] = boss.get(f"{URL}sales-list/", day).data["rows"]
    assert row["number"] == late.number
    both = {"date_from": "2026-03-01", "date_to": "2026-03-02"}
    rows = boss.get(f"{URL}sales/", both).data["rows"]
    assert [(str(r["date"]), r["count"]) for r in rows] == [("2026-03-01", 1), ("2026-03-02", 1)]
    year = {"date_from": "2026-01-01", "date_to": "2026-12-31"}
    rows = boss.get(f"{URL}sales/", year).data["rows"]
    assert len(rows) == 12 and rows[2]["count"] == 2 and rows[1]["count"] == 0
    board = boss.get(f"{URL}dashboard/", {"date_from": "2026-03-02", "date_to": "2026-03-02"}).data
    assert board["current"]["count"] == board["previous"]["count"] == 1


def test_return_counts_on_its_own_day(warehouse, stocked, sell, admin, as_user):  # noqa: F811
    sale = sell((stocked, 1), cash=1000)
    zone = timezone.get_current_timezone()
    Sale.objects.filter(pk=sale.pk).update(completed_at=datetime(2026, 3, 1, 12, tzinfo=zone))
    sale.refresh_from_db()
    return_items(sale, {sale.items.get().pk: 1}, "cash", "Yoqmadi", admin)
    today = str(timezone.localdate())
    now = as_user(admin).get(f"{URL}products/", {"date_from": today, "date_to": today}).data
    assert now["total"]["revenue"] == -1000 and now["rows"][0]["quantity"] == -1
    march = {"date_from": "2026-03-01", "date_to": "2026-03-01"}
    assert as_user(admin).get(f"{URL}sales/", march).data["total"]["revenue"] == 1000


def test_purchases_and_writeoffs(warehouse, stocked, write_off, admin, as_user, month):  # noqa: F811
    inventory.confirm(write_off(warehouse, stocked, 2), admin)
    write_off(warehouse, stocked, 1)  # qoralama hisobga kirmaydi
    boss = as_user(admin)
    lost = boss.get(f"{URL}writeoffs/", month).data
    assert lost["count"] == 1 and (lost["total"]["units"], lost["total"]["amount"]) == (2, 1200)
    bought = boss.get(f"{URL}purchases/", month).data["total"]
    assert (bought["units"], bought["amount"]) == (5, 3000)
    left = boss.get(f"{URL}stock/", month).data["total"]
    assert (left["on_hand"], left["value"]) == (3, 1800)
    assert boss.get(f"{URL}supplier-debts/", month).data["total"]["debt"] == 3000


def test_excel_matches_the_screen(trade, admin, as_user, month):
    boss = as_user(admin)
    for code in tables.REPORTS:
        screen = boss.get(f"{URL}{code}/", month).data
        answer = boss.get(f"{URL}{code}/export/", {**month, "file": "xlsx"})
        assert answer.status_code == 200, code
        sheet = load_workbook(BytesIO(answer.content)).active
        rows = list(sheet.iter_rows(values_only=True))
        assert list(rows[2]) == [column["label"] for column in screen["columns"]], code
        assert len(rows) == 3 + screen["count"] + bool(screen["count"]), code
        if not screen["count"]:
            continue
        for column, value in zip(screen["columns"], rows[-1], strict=True):
            if column["key"] in screen["total"]:
                assert Decimal(str(value)) == screen["total"][column["key"]], (code, column)


def test_names_never_become_formulas(trade, admin, as_user, month):
    boss = as_user(admin)
    query = {**month, "file": "xlsx"}
    sheet = load_workbook(BytesIO(boss.get(f"{URL}debts/export/", query).content)).active
    assert (sheet["A4"].value, sheet["A4"].data_type) == ("=Anvar", "s")
    text = boss.get(f"{URL}debts/export/", {**month, "file": "csv"}).content.decode("utf-8-sig")
    head, row = csv.reader(StringIO(text), delimiter=";")
    assert row[0] == "'=Anvar" and row[1] == "'+998901234567"
    assert row[6] == "3" and row[-1] == "600,00" and head[-1] == "Qarz"


def test_pdf(trade, admin, as_user, month, monkeypatch):
    boss = as_user(admin)
    query = {**month, "file": "pdf"}
    for code in tables.REPORTS:
        answer = boss.get(f"{URL}{code}/export/", query)
        assert answer.status_code == 200 and answer.content.startswith(b"%PDF-"), code
        assert answer["Content-Disposition"].startswith(f'attachment; filename="{code}_')
    monkeypatch.setattr(export, "PDF_MAX_ROWS", 1)
    assert boss.get(f"{URL}sales-list/export/", query).status_code == 409
    monkeypatch.setattr(tables, "MAX_ROWS", 1)
    assert boss.get(f"{URL}sales-list/", month).status_code == 409


def test_export_is_audited(admin, as_user, month):
    as_user(admin).get(f"{URL}sales/export/", {**month, "file": "csv"})
    log = AuditLog.objects.get(action="report.export")
    assert log.actor == admin and log.changes["file"] == "csv"


def test_no_query_per_row(trade, stocked, sell, admin, month, django_assert_max_num_queries):  # noqa: F811
    for _ in range(2):
        sell((stocked, 1), cash=1000)
    today = timezone.localdate()
    scope = tables.Scope(User.objects.get(pk=admin.pk), today, today)
    for report in tables.REPORTS.values():
        with django_assert_max_num_queries(9):
            report.build(scope)
