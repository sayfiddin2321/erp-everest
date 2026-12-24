"""Hisobot jadvallari. Ekran ham, eksport ham shu yerdan olinadi, shuning uchun raqamlar bir xil.

Hammasi foydalanuvchining o'z filiallari bilan cheklanadi, tannarx ustunlari faqat `cost.view`
ruxsati bilan qo'shiladi.
"""

from collections import defaultdict
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date, timedelta
from decimal import Decimal

from django.db.models import Count, F, Max, Q, Sum
from django.db.models.functions import TruncDate, TruncMonth
from django.utils import timezone

from apps.accounts.catalog import Perm
from apps.accounts.models import User
from apps.catalog.models import ProductVariant
from apps.common.exceptions import Conflict
from apps.common.period import during
from apps.finance.models import Expense, Method, MoneyEntry
from apps.finance.selectors import profit, with_supplier_debt
from apps.inventory.models import (
    Document,
    PurchaseReceipt,
    StockBalance,
    StockCount,
    StockLot,
    StockMovement,
    Supplier,
    WriteOff,
)
from apps.orders.models import Order
from apps.sales.models import Customer, Sale, SaleItem, SaleReturn, SaleReturnItem
from apps.transfers.models import StockTransfer, TransferEvent

MAX_ROWS = 20_000
DAILY_LIMIT = 92  # bundan uzun davr oylar bo'yicha ko'rsatiladi
ZERO = Decimal(0)


@dataclass(frozen=True)
class Column:
    key: str
    label: str
    kind: str = "text"  # text, number, money, percent, date, month, datetime
    total: bool = False


@dataclass
class Table:
    columns: list[Column]
    rows: list[dict]
    note: str = ""

    def totals(self) -> dict:
        return {
            column.key: sum((row[column.key] or 0 for row in self.rows), ZERO)
            for column in self.columns
            if column.total
        }


@dataclass
class Scope:
    user: User
    start: date
    end: date
    branch: object = None
    branches: list = field(init=False)
    ids: list[int] = field(init=False)
    cost: bool = field(init=False)

    def __post_init__(self):
        own = self.user.accessible_branches()
        self.branches = list(own.filter(pk=self.branch.pk) if self.branch else own)
        self.ids = [branch.pk for branch in self.branches]
        self.cost = self.user.has_grant(Perm.COST_VIEW)

    @property
    def monthly(self) -> bool:
        return (self.end - self.start).days >= DAILY_LIMIT


def text(key: str, label: str) -> Column:
    return Column(key, label)


def number(key: str, label: str) -> Column:
    return Column(key, label, "number", total=True)


def money(key: str, label: str) -> Column:
    return Column(key, label, "money", total=True)


def secret(scope: Scope, *columns: Column) -> list[Column]:
    return list(columns) if scope.cost else []


def limited(queryset) -> list:
    rows = list(queryset[: MAX_ROWS + 1])
    if len(rows) > MAX_ROWS:
        raise Conflict("Ma'lumot juda ko'p. Davrni qisqartiring yoki bitta filialni tanlang.")
    return rows


# ---------- Savdo


def sales_in(scope: Scope):
    return Sale.objects.filter(
        during("completed_at", scope.start, scope.end), warehouse__branch__in=scope.ids
    )


def returns_in(scope: Scope):
    return SaleReturn.objects.filter(
        during("created_at", scope.start, scope.end), sale__warehouse__branch__in=scope.ids
    )


def _empty_turnover() -> dict:
    keys = ("gross", "discount", "returned", "revenue", "cost", "profit")
    return {"count": 0, **dict.fromkeys(keys, ZERO)}


def turnover(scope: Scope, of_sale, of_return) -> dict:
    """Savdo istalgan kesimda. Tushum foyda hisobidagi kabi: qaytarish o'z kunida ayiriladi."""
    result: dict = defaultdict(_empty_turnover)
    sales = sales_in(scope).order_by().values(place=of_sale)
    for row in sales.annotate(n=Count("pk"), t=Sum("total"), d=Sum("discount"), c=Sum("cost")):
        item = result[row["place"]]
        item.update(count=row["n"], gross=row["t"], discount=row["d"], cost=row["c"] or ZERO)
    returns = returns_in(scope).order_by().values(place=of_return)
    for row in returns.annotate(t=Sum("total"), c=Sum("cost")):
        item = result[row["place"]]
        item["returned"] = row["t"]
        item["cost"] -= row["c"]
    for item in result.values():
        item["revenue"] = item["gross"] - item["returned"]
        item["profit"] = item["revenue"] - item["cost"]
    return result


def by_field(scope: Scope, name: str) -> dict:
    return turnover(scope, F(name), F(f"sale__{name}"))


def _steps(scope: Scope) -> list[date]:
    if not scope.monthly:
        return [scope.start + timedelta(n) for n in range((scope.end - scope.start).days + 1)]
    steps, step = [], scope.start.replace(day=1)
    while step <= scope.end:
        steps.append(step)
        step = (step + timedelta(days=32)).replace(day=1)
    return steps


def by_time(scope: Scope) -> list[dict]:
    """Har kun (uzun davrda har oy), savdo bo'lmagani ham nol bilan."""
    if scope.monthly:
        found = turnover(scope, TruncMonth("completed_at"), TruncMonth("created_at"))
        found = {timezone.localtime(key).date(): value for key, value in found.items()}
    else:
        found = turnover(scope, TruncDate("completed_at"), TruncDate("created_at"))
    return [{"date": step, **found.get(step, _empty_turnover())} for step in _steps(scope)]


def _turnover_columns(scope: Scope) -> list[Column]:
    return [
        number("count", "Sotuvlar soni"),
        money("gross", "Sotilgan"),
        money("discount", "Shundan chegirma"),
        money("returned", "Qaytarilgan"),
        money("revenue", "Tushum"),
        *secret(scope, money("cost", "Tannarx"), money("profit", "Yalpi foyda")),
    ]


def sales(scope: Scope) -> Table:
    kind = "month" if scope.monthly else "date"
    label = "Oy" if scope.monthly else "Sana"
    return Table([Column("date", label, kind), *_turnover_columns(scope)], by_time(scope))


SOURCES = {None: "Do'kon", **dict(Order.Source.choices)}


def sales_list(scope: Scope) -> Table:
    found = sales_in(scope).select_related("warehouse__branch", "customer", "created_by", "order")
    rows = [
        {
            "number": sale.number,
            "date": sale.completed_at,
            "branch": sale.warehouse.branch.name,
            "source": SOURCES[getattr(getattr(sale, "order", None), "source", None)],
            "seller": sale.created_by.display_name,
            "customer": sale.customer.name if sale.customer else "",
            "discount": sale.discount,
            "total": sale.total,
            "returned": sale.returned_total,
            "paid": sale.paid,
            "debt": sale.debt,
            "cost": sale.cost - sale.returned_cost,
            "profit": sale.total - sale.returned_total - sale.cost + sale.returned_cost,
        }
        for sale in limited(found.order_by("completed_at", "id"))
    ]
    columns = [
        text("number", "Raqam"),
        Column("date", "Vaqti", "datetime"),
        text("branch", "Filial"),
        text("source", "Manbasi"),
        text("seller", "Sotuvchi"),
        text("customer", "Xaridor"),
        money("discount", "Chegirma"),
        money("total", "Jami"),
        money("returned", "Qaytarilgan"),
        money("paid", "To'langan"),
        money("debt", "Qarz"),
        *secret(scope, money("cost", "Tannarx"), money("profit", "Yalpi foyda")),
    ]
    note = "Qaytarilgan, to'langan va qarz summalari bugungi holat bo'yicha."
    return Table(columns, rows, note)


def product_totals(scope: Scope) -> dict:
    """Variant raqami bo'yicha sotilgani. Qaytarilgani ayirilgan."""
    totals: dict = defaultdict(lambda: {"quantity": 0, "revenue": ZERO, "cost": ZERO})
    sold = SaleItem.objects.filter(sale__in=sales_in(scope)).order_by().values(v=F("variant"))
    back = SaleReturnItem.objects.filter(document__in=returns_in(scope)).order_by()
    for sign, rows in ((1, sold), (-1, back.values(v=F("sale_item__variant")))):
        for row in rows.annotate(q=Sum("quantity"), t=Sum("total"), c=Sum("cost")):
            item = totals[row["v"]]
            item["quantity"] += sign * row["q"]
            item["revenue"] += sign * row["t"]
            item["cost"] += sign * (row["c"] or ZERO)
    return totals


def products(scope: Scope) -> Table:
    totals = product_totals(scope)
    variants = ProductVariant.objects.select_related("product__category").in_bulk(list(totals))
    rows = [
        {
            "sku": variants[pk].sku,
            "name": variants[pk].display_name,
            "category": variants[pk].product.category.name,
            **item,
            "profit": item["revenue"] - item["cost"],
        }
        for pk, item in totals.items()
    ]
    rows.sort(key=lambda row: (-row["revenue"], row["name"]))
    service = sales_in(scope).aggregate(s=Sum("service_fee", default=0))["s"]
    if service:
        rows.append(
            {
                "sku": "",
                "name": "Yetkazib berish va yig'ish xizmati",
                "category": "",
                "quantity": 0,
                "revenue": service,
                "cost": ZERO,
                "profit": service,
            }
        )
    columns = [
        text("sku", "SKU"),
        text("name", "Mahsulot"),
        text("category", "Kategoriya"),
        number("quantity", "Sotildi, dona"),
        money("revenue", "Tushum"),
        *secret(scope, money("cost", "Tannarx"), money("profit", "Yalpi foyda")),
    ]
    return Table(columns, rows, "Shu davrda qaytarilgan mahsulotlar ayirilgan.")


def branches(scope: Scope) -> Table:
    found = by_field(scope, "warehouse__branch")
    whole = sum((item["revenue"] for item in found.values()), ZERO)
    rows = [
        {
            "name": branch.name,
            **found[branch.pk],
            "average": _average(found[branch.pk]),
            "share": _share(found[branch.pk]["revenue"], whole),
        }
        for branch in scope.branches
    ]
    rows.sort(key=lambda row: (-row["revenue"], row["name"]))
    extra = [Column("average", "O'rtacha chek", "money"), Column("share", "Ulushi", "percent")]
    return Table([text("name", "Filial"), *_turnover_columns(scope), *extra], rows)


def _average(item: dict) -> Decimal:
    return round(item["gross"] / item["count"], 2) if item["count"] else ZERO


def _share(part: Decimal, whole: Decimal) -> Decimal | None:
    return round(part * 100 / whole, 1) if whole > 0 else None


def employees(scope: Scope) -> Table:
    found = by_field(scope, "created_by")
    people = User.objects.in_bulk(list(found))
    rows = [
        {"name": people[pk].display_name, **item, "average": _average(item)}
        for pk, item in found.items()
    ]
    rows.sort(key=lambda row: (-row["revenue"], row["name"]))
    columns = [
        text("name", "Xodim"),
        *_turnover_columns(scope),
        Column("average", "O'rtacha chek", "money"),
    ]
    note = "Onlayn buyurtma uni yakunlagan xodimga, qaytarish esa sotgan xodimga yoziladi."
    return Table(columns, rows, note)


def customers(scope: Scope) -> Table:
    found = by_field(scope, "customer")
    found.pop(None, None)
    people = Customer.objects.in_bulk(list(found))
    visits = dict(
        sales_in(scope).order_by().values_list("customer").annotate(last=Max("completed_at"))
    )
    rows = [
        {
            "name": people[pk].name,
            "phone": people[pk].phone,
            **item,
            "average": _average(item),
            "last": visits.get(pk),
        }
        for pk, item in found.items()
    ]
    rows.sort(key=lambda row: (-row["revenue"], row["name"]))
    columns = [
        text("name", "Xaridor"),
        text("phone", "Telefon"),
        *_turnover_columns(scope),
        Column("average", "O'rtacha chek", "money"),
        Column("last", "Oxirgi xaridi", "datetime"),
    ]
    return Table(columns, rows, "Xaridori yozilmagan sotuvlar bu yerga kirmaydi.")


def staff_work(scope: Scope) -> Table:
    """Kim nechta ish bajargani: savdodan tashqari ombor ishlari ham ko'rinadi."""
    work: dict = defaultdict(lambda: dict.fromkeys(WORK, 0))

    def count(key: str, queryset, person: str) -> None:
        for pk, amount in queryset.order_by().values_list(person).annotate(n=Count("pk")):
            if pk:
                work[pk][key] += amount

    confirmed = Q(status=Document.Status.CONFIRMED, warehouse__branch__in=scope.ids)
    confirmed &= during("confirmed_at", scope.start, scope.end)
    moves = TransferEvent.objects.filter(during("created_at", scope.start, scope.end))
    count("sales", sales_in(scope), "created_by")
    count("returns", returns_in(scope), "created_by")
    count("receipts", PurchaseReceipt.objects.filter(confirmed), "created_by")
    count("writeoffs", WriteOff.objects.filter(confirmed), "created_by")
    count("counts", StockCount.objects.filter(confirmed), "created_by")
    source, target = "transfer__source__branch__in", "transfer__destination__branch__in"
    count("sent", moves.filter(action="send", **{source: scope.ids}), "actor")
    count("received", moves.filter(action="receive", **{target: scope.ids}), "actor")
    people = User.objects.in_bulk(list(work))
    rows = [
        {"name": people[pk].display_name, **item, "all": sum(item.values())}
        for pk, item in work.items()
    ]
    rows.sort(key=lambda row: (-row["all"], row["name"]))
    columns = [
        text("name", "Xodim"),
        *(number(key, label) for key, label in WORK.items()),
        number("all", "Jami amallar"),
    ]
    return Table(columns, rows)


WORK = {
    "sales": "Sotuv",
    "returns": "Qaytarish",
    "receipts": "Kirim",
    "writeoffs": "Chiqim",
    "sent": "Jo'natgan",
    "received": "Qabul qilgan",
    "counts": "Inventarizatsiya",
}


def online(scope: Scope) -> Table:
    waiting = Q(warehouse=None)
    places = Q(warehouse__branch__in=scope.ids) | (waiting & Q(pickup_branch__in=scope.ids))
    if scope.branch is None:  # ombor hali tanlanmagan buyurtma barcha filiallarga ochiq
        places |= waiting & Q(pickup_branch=None)
    status = Order.Status
    closed = Q(status__in=[status.CANCELLED, status.RETURNED])
    done = Q(status=status.COMPLETED)
    placed = Order.objects.filter(places, during("created_at", scope.start, scope.end))
    found = {
        row["source"]: row
        for row in placed.order_by()
        .values("source")
        .annotate(
            count=Count("pk"),
            done=Count("pk", filter=done),
            closed=Count("pk", filter=closed),
            ordered=Sum("total"),
        )
    }
    income = by_field(scope, "order__source")
    rows = []
    for source, label in Order.Source.choices:
        row = found.get(source, {"count": 0, "done": 0, "closed": 0, "ordered": ZERO})
        rows.append(
            {
                "name": label,
                "count": row["count"],
                "active": row["count"] - row["done"] - row["closed"],
                "done": row["done"],
                "closed": row["closed"],
                "ordered": row["ordered"],
                "revenue": income[source]["revenue"],
            }
        )
    columns = [
        text("name", "Manbasi"),
        number("count", "Tushgan buyurtma"),
        number("active", "Bajarilmoqda"),
        number("done", "Yakunlangan"),
        number("closed", "Bekor yoki qaytgan"),
        money("ordered", "Buyurtmalar summasi"),
        money("revenue", "Tushum"),
    ]
    note = "Buyurtmalar tushgan kuni, tushum esa sotuv yakunlangan kuni bo'yicha hisoblanadi."
    return Table(columns, rows, note)


# ---------- Ombor


def purchases(scope: Scope) -> Table:
    found = (
        PurchaseReceipt.objects.filter(
            status=Document.Status.CONFIRMED,
            date__range=(scope.start, scope.end),
            warehouse__branch__in=scope.ids,
        )
        .select_related("warehouse__branch", "supplier")
        .annotate(units=Sum("items__quantity"), amount=Sum("items__landed_cost"))
        .order_by("date", "id")
    )
    rows = [
        {
            "number": document.number,
            "date": document.date,
            "supplier": document.supplier.name,
            "warehouse": str(document.warehouse),
            "units": document.units,
            "amount": document.amount,
        }
        for document in limited(found)
    ]
    columns = [
        text("number", "Raqam"),
        Column("date", "Sana", "date"),
        text("supplier", "Yetkazib beruvchi"),
        text("warehouse", "Ombor"),
        number("units", "Dona"),
        *secret(scope, money("amount", "Summa, transporti bilan")),
    ]
    return Table(columns, rows)


def writeoffs(scope: Scope) -> Table:
    found = limited(
        WriteOff.objects.filter(
            during("confirmed_at", scope.start, scope.end),
            status=Document.Status.CONFIRMED,
            warehouse__branch__in=scope.ids,
        )
        .select_related("warehouse__branch", "created_by")
        .order_by("confirmed_at", "id")
    )
    moved = StockMovement.objects.filter(
        kind=StockMovement.Kind.WRITEOFF, document_id__in=[document.pk for document in found]
    )
    sums = {
        row["document_id"]: row
        for row in moved.order_by()
        .values("document_id")
        .annotate(units=-Sum("quantity"), amount=-Sum("cost"))
    }
    rows = [
        {
            "number": document.number,
            "date": document.confirmed_at,
            "reason": document.get_reason_display(),
            "warehouse": str(document.warehouse),
            "author": document.created_by.display_name,
            "note": document.note,
            "units": sums[document.pk]["units"],
            "amount": sums[document.pk]["amount"],
        }
        for document in found
    ]
    columns = [
        text("number", "Raqam"),
        Column("date", "Tasdiqlangan", "datetime"),
        text("reason", "Sababi"),
        text("warehouse", "Ombor"),
        text("author", "Kim yozgan"),
        text("note", "Izoh"),
        number("units", "Dona"),
        *secret(scope, money("amount", "Tannarxi")),
    ]
    return Table(columns, rows)


def stock(scope: Scope) -> Table:
    places = scope.user.accessible_warehouses().filter(branch__in=scope.ids)
    balances = limited(
        StockBalance.objects.filter(warehouse__in=places)
        .filter(Q(on_hand__gt=0) | Q(incoming__gt=0))
        .select_related("warehouse__branch", "variant__product__category")
        .order_by("variant__product__name", "variant_id", "warehouse_id")
    )
    lots = StockLot.objects.filter(warehouse__in=places, remaining__gt=0).order_by()
    values = {
        (row["warehouse"], row["variant"]): row["value"]
        for row in lots.values("warehouse", "variant").annotate(value=Sum("remaining_cost"))
    }
    rows = [
        {
            "sku": balance.variant.sku,
            "name": balance.variant.display_name,
            "category": balance.variant.product.category.name,
            "warehouse": str(balance.warehouse),
            "on_hand": balance.on_hand,
            "reserved": balance.reserved,
            "available": balance.on_hand - balance.reserved,
            "incoming": balance.incoming,
            "value": values.get((balance.warehouse_id, balance.variant_id), ZERO),
        }
        for balance in balances
    ]
    columns = [
        text("sku", "SKU"),
        text("name", "Mahsulot"),
        text("category", "Kategoriya"),
        text("warehouse", "Ombor"),
        number("on_hand", "Bor"),
        number("reserved", "Rezerv"),
        number("available", "Sotish mumkin"),
        number("incoming", "Yo'lda"),
        *secret(scope, money("value", "Tannarxi")),
    ]
    return Table(columns, rows)


def stock_flow(scope: Scope) -> Table:
    """Ombor aylanmasi: davr boshi + kirgan - chiqqan = davr oxiri."""
    places = scope.user.accessible_warehouses().filter(branch__in=scope.ids)
    inside = during("created_at", scope.start, scope.end)
    before = during("created_at", date(2000, 1, 1), scope.start - timedelta(days=1))
    kind = StockMovement.Kind
    parts = {
        "received": [kind.RECEIPT],
        "sold": [kind.SALE, kind.SALE_RETURN],
        "moved": [kind.TRANSFER_IN, kind.TRANSFER_OUT],
        "fixed": [kind.WRITEOFF, kind.COUNT],
    }
    units = Sum("quantity", default=0)
    found = {
        row["variant"]: row
        for row in StockMovement.objects.filter(before | inside, warehouse__in=places)
        .order_by()
        .values("variant")
        .annotate(
            opening=Sum("quantity", filter=before, default=0),
            closing=units,
            **{
                key: Sum("quantity", filter=inside & Q(kind__in=kinds), default=0)
                for key, kinds in parts.items()
            },
        )
    }
    keys = ("opening", *parts, "closing")
    live = [pk for pk, row in found.items() if any(row[key] for key in keys)]
    variants = ProductVariant.objects.select_related("product__category").in_bulk(live)
    rows = [
        {
            "sku": variants[pk].sku,
            "name": variants[pk].display_name,
            "category": variants[pk].product.category.name,
            **{key: found[pk][key] for key in keys},
        }
        for pk in live
    ]
    rows.sort(key=lambda row: (row["sold"], row["name"]))
    columns = [
        text("sku", "SKU"),
        text("name", "Mahsulot"),
        text("category", "Kategoriya"),
        number("opening", "Davr boshida"),
        number("received", "Kirim"),
        number("sold", "Sotuv"),
        number("moved", "Ko'chirish"),
        number("fixed", "Chiqim va inventarizatsiya"),
        number("closing", "Davr oxirida"),
    ]
    note = "Manfiy son mahsulot chiqqanini bildiradi. Xaridor qaytargani sotuvdan ayirilgan."
    return Table(columns, rows, note)


def transfers(scope: Scope) -> Table:
    places = scope.user.accessible_warehouses().filter(branch__in=scope.ids)
    found = limited(
        StockTransfer.objects.touching(places)
        .filter(during("created_at", scope.start, scope.end))
        .exclude(status=StockTransfer.Status.DRAFT)
        .select_related("source__branch", "destination__branch", "created_by")
        .annotate(
            asked=Sum("items__quantity", default=0),
            approved=Sum("items__approved_quantity", default=0),
            arrived=Sum("items__received_quantity", default=0),
        )
        .order_by("id")
    )
    rows = [
        {
            "number": transfer.number,
            "date": transfer.created_at,
            "source": str(transfer.source),
            "destination": str(transfer.destination),
            "status": transfer.get_status_display(),
            "author": transfer.created_by.display_name,
            "asked": transfer.asked,
            "approved": transfer.approved,
            "arrived": transfer.arrived,
        }
        for transfer in found
    ]
    columns = [
        text("number", "Raqam"),
        Column("date", "Yaratilgan", "datetime"),
        text("source", "Qayerdan"),
        text("destination", "Qayerga"),
        text("status", "Holati"),
        text("author", "Kim so'ragan"),
        number("asked", "So'ralgan"),
        number("approved", "Tasdiqlangan"),
        number("arrived", "Yetib kelgan"),
    ]
    return Table(columns, rows)


# ---------- Moliya


def cash(scope: Scope) -> Table:
    """Kassa harakati: davr boshi + kirgan + chiqqan = davr oxiri."""
    inside = during("created_at", scope.start, scope.end)
    before = during("created_at", date(2000, 1, 1), scope.start - timedelta(days=1))
    kind = MoneyEntry.Kind
    parts = {
        "sold": [kind.SALE],
        "refund": [kind.REFUND],
        "expense": [kind.EXPENSE],
        "supplier": [kind.SUPPLIER],
        "other": [kind.DEPOSIT, kind.WITHDRAW, kind.MOVE, kind.DIFFERENCE],
    }
    found = {
        (row["place"], row["method"]): row
        for row in MoneyEntry.objects.filter(before | inside, account__branch__in=scope.ids)
        .order_by()
        .values(place=F("account__branch"), method=F("account__method"))
        .annotate(
            opening=Sum("amount", filter=before, default=ZERO),
            closing=Sum("amount"),
            **{
                key: Sum("amount", filter=inside & Q(kind__in=kinds), default=ZERO)
                for key, kinds in parts.items()
            },
        )
    }
    keys = ("opening", *parts, "closing")
    rows = [
        {
            "branch": branch.name,
            "method": label,
            **{key: found[branch.pk, code][key] for key in keys},
        }
        for branch in scope.branches
        for code, label in Method.choices
        if (branch.pk, code) in found
    ]
    columns = [
        text("branch", "Filial"),
        text("method", "Hisob"),
        money("opening", "Davr boshida"),
        money("sold", "Sotuvdan"),
        money("refund", "Xaridorga qaytdi"),
        money("expense", "Xarajat"),
        money("supplier", "Yetkazib beruvchiga"),
        money("other", "Kiritildi, olindi, farq"),
        money("closing", "Davr oxirida"),
    ]
    return Table(columns, rows, "Hisoblar orasida ko'chirilgan pul oxirgidan oldingi ustunda.")


def profits(scope: Scope) -> Table:
    columns = [
        text("branch_name", "Filial"),
        money("revenue", "Tushum"),
        money("cost", "Tannarx"),
        money("gross_profit", "Yalpi foyda"),
        money("expenses", "Xarajatlar"),
        money("stock_result", "Ombor natijasi"),
        money("cash_result", "Kassa farqi"),
        money("net_profit", "Sof foyda"),
    ]
    note = "Sof foyda = yalpi foyda - xarajatlar + ombor natijasi + kassa farqi."
    return Table(columns, profit(scope.branches, scope.start, scope.end), note)


def expenses(scope: Scope) -> Table:
    found = Expense.objects.filter(
        branch__in=scope.ids, date__range=(scope.start, scope.end), reversed_at=None
    ).select_related("branch", "created_by")
    rows = [
        {
            "number": expense.number,
            "date": expense.date,
            "category": expense.get_category_display(),
            "branch": expense.branch.name,
            "method": expense.get_method_display(),
            "author": expense.created_by.display_name,
            "note": expense.note,
            "amount": expense.amount,
        }
        for expense in limited(found.order_by("date", "id"))
    ]
    columns = [
        text("number", "Raqam"),
        Column("date", "Sana", "date"),
        text("category", "Turi"),
        text("branch", "Filial"),
        text("method", "To'lov usuli"),
        text("author", "Kim yozgan"),
        text("note", "Izoh"),
        money("amount", "Summa"),
    ]
    return Table(columns, rows)


def debts(scope: Scope) -> Table:
    today = timezone.localdate()
    found = (
        Sale.objects.with_debt()
        .filter(warehouse__branch__in=scope.ids)
        .select_related("customer", "warehouse__branch")
        .order_by(F("due_date").asc(nulls_last=True), "id")
    )
    rows = [
        {
            "customer": sale.customer.name if sale.customer else "",
            "phone": sale.customer.phone if sale.customer else "",
            "number": sale.number,
            "branch": sale.warehouse.branch.name,
            "date": timezone.localtime(sale.completed_at).date(),
            "due": sale.due_date,
            "late": max((today - sale.due_date).days, 0) if sale.due_date else 0,
            "total": sale.total - sale.returned_total,
            "paid": sale.paid,
            "debt": sale.debt,
        }
        for sale in limited(found)
    ]
    columns = [
        text("customer", "Xaridor"),
        text("phone", "Telefon"),
        text("number", "Sotuv"),
        text("branch", "Filial"),
        Column("date", "Sotilgan", "date"),
        Column("due", "Muddati", "date"),
        Column("late", "Kechikkan, kun", "number"),
        money("total", "Jami"),
        money("paid", "To'langan"),
        money("debt", "Qarz"),
    ]
    return Table(columns, rows)


def supplier_debts(scope: Scope) -> Table:
    found = with_supplier_debt(Supplier.objects.all()).exclude(debt=0).order_by("-debt", "name")
    rows = [
        {"name": supplier.name, "phone": supplier.phone, "debt": supplier.debt}
        for supplier in limited(found)
    ]
    columns = [text("name", "Yetkazib beruvchi"), text("phone", "Telefon"), money("debt", "Qarz")]
    return Table(columns, rows, "Butun kompaniya bo'yicha. Manfiy summa: oldindan to'langan.")


# ---------- Ro'yxat


@dataclass(frozen=True)
class Report:
    code: str
    title: str
    build: Callable[[Scope], Table]
    dated: bool = True  # False: hozirgi holat, davr tanlanmaydi
    needs: str = ""  # `report.view` dan tashqari kerakli ruxsat
    group: str = "sales"
    chart: tuple[str, str] | None = None  # grafikda: (nomi, qiymati) ustunlari

    def allowed(self, user: User) -> bool:
        return user.has_grant(Perm.REPORT_VIEW) and (not self.needs or user.has_grant(self.needs))


GROUPS = {"sales": "Savdo", "people": "Do'kon va xodimlar", "stock": "Ombor", "money": "Moliya"}

REPORTS = {
    report.code: report
    for report in (
        Report("sales", "Sotuv", sales, chart=("date", "revenue")),
        Report("sales-list", "Sotuvlar ro'yxati", sales_list),
        Report("products", "Mahsulotlar", products, chart=("name", "revenue")),
        Report("customers", "Xaridorlar", customers, chart=("name", "revenue")),
        Report("online", "Onlayn do'kon", online, chart=("name", "ordered")),
        Report("branches", "Filiallar", branches, group="people", chart=("name", "revenue")),
        Report(
            "employees", "Xodimlar savdosi", employees, group="people", chart=("name", "revenue")
        ),
        Report("staff-work", "Xodimlar ishi", staff_work, group="people", chart=("name", "all")),
        Report("stock", "Qoldiq", stock, dated=False, group="stock"),
        Report("stock-flow", "Ombor aylanmasi", stock_flow, group="stock"),
        Report("purchases", "Kirim", purchases, group="stock"),
        Report("writeoffs", "Chiqim", writeoffs, group="stock"),
        Report("transfers", "Ko'chirish", transfers, group="stock"),
        Report(
            "profit",
            "Foyda",
            profits,
            needs=Perm.COST_VIEW,
            group="money",
            chart=("branch_name", "net_profit"),
        ),  # fmt: skip
        Report("expenses", "Xarajatlar", expenses, group="money"),
        Report("cash", "Kassa harakati", cash, needs=Perm.CASH_MANAGE, group="money"),
        Report("debts", "Xaridorlar qarzi", debts, dated=False, group="money"),
        Report(
            "supplier-debts",
            "Yetkazib beruvchilarga qarz",
            supplier_debts,
            dated=False,
            needs=Perm.SUPPLIER_PAY,
            group="money",
            chart=("name", "debt"),
        ),  # fmt: skip
    )
}


def dashboard(scope: Scope) -> dict:
    days = (scope.end - scope.start).days + 1
    before = Scope(scope.user, scope.start - timedelta(days), scope.start - timedelta(1))
    before.branches, before.ids = scope.branches, scope.ids
    sold = [(item["revenue"], pk) for pk, item in product_totals(scope).items()]
    best = sorted((row for row in sold if row[0] > 0), key=lambda row: (-row[0], row[1]))[:5]
    # Davrda minglab mahsulot sotilgan bo'lishi mumkin: faqat ko'rinadigan beshtasi o'qiladi.
    names = ProductVariant.objects.select_related("product").in_bulk([pk for _, pk in best])
    sources = by_field(scope, "order__source")
    return {
        "days": days,
        "monthly": scope.monthly,
        "current": _summary(scope),
        "previous": _summary(before),
        "series": by_time(scope),
        "products": [{"name": names[pk].display_name, "revenue": revenue} for revenue, pk in best],
        "branches": [
            {"name": row["name"], "revenue": row["revenue"]} for row in branches(scope).rows
        ],
        "sources": [
            {"name": label, "revenue": sources[code]["revenue"]} for code, label in SOURCES.items()
        ],
    }


def _summary(scope: Scope) -> dict:
    rows = by_field(scope, "warehouse__branch").values()
    count = sum(row["count"] for row in rows)
    gross = sum((row["gross"] for row in rows), ZERO)
    summary = {
        "revenue": sum((row["revenue"] for row in rows), ZERO),
        "count": count,
        "average": _average({"gross": gross, "count": count}),
    }
    if scope.cost:
        found = profit(scope.branches, scope.start, scope.end)
        summary["net_profit"] = sum((row["net_profit"] for row in found), ZERO)
    return summary
