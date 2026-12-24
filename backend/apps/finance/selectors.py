from collections import defaultdict
from datetime import date
from decimal import Decimal

from django.db.models import Count, DecimalField, F, OuterRef, Subquery, Sum, Value
from django.db.models.functions import Coalesce

from apps.common.period import during
from apps.inventory.models import MONEY, Document, PurchaseItem, StockMovement
from apps.sales.models import Sale, SaleReturn
from apps.transfers.models import TransferItem

from .models import Expense, MoneyEntry, SupplierPayment

AMOUNTS = (
    "revenue", "cost", "gross_profit", "expenses", "stock_result", "cash_result", "net_profit",
)  # fmt: skip


def _sum_for(queryset, key: str, field: str):
    totals = queryset.filter(**{key: OuterRef("pk")}).order_by().values(key)
    return Coalesce(
        Subquery(totals.annotate(total=Sum(field)).values("total")),
        Value(0),
        output_field=DecimalField(**MONEY),
    )


def with_supplier_debt(suppliers):
    """Tasdiqlangan kirimlar (transporti bilan) minus to'lovlar. Manfiy bo'lsa avans."""
    received = PurchaseItem.objects.filter(document__status=Document.Status.CONFIRMED)
    paid = SupplierPayment.objects.filter(reversed_at=None)
    return suppliers.annotate(
        debt=_sum_for(received, "document__supplier", "landed_cost")
        - _sum_for(paid, "supplier", "amount")
    )


def _by_branch(queryset, branch: str, **sums) -> dict[int, dict]:
    rows = queryset.order_by().values(place=F(branch)).annotate(**sums)
    return {row["place"]: row for row in rows}


def profit(branches, start: date, end: date) -> list[dict]:
    """Filiallar kesimida foyda. Sotuv yakunlangan, qaytarish esa qaytgan kuni hisoblanadi."""
    branches = list(branches)
    ids = [branch.pk for branch in branches]

    total, cost = Sum("total"), Sum("cost")
    sales = _by_branch(
        Sale.objects.filter(during("completed_at", start, end), warehouse__branch__in=ids),
        "warehouse__branch", total_sum=total, cost_sum=cost, count=Count("pk"),
    )  # fmt: skip
    returns = _by_branch(
        SaleReturn.objects.filter(
            during("created_at", start, end), sale__warehouse__branch__in=ids
        ),
        "sale__warehouse__branch", total_sum=total, cost_sum=cost,
    )  # fmt: skip
    corrections = _by_branch(
        StockMovement.objects.filter(
            during("created_at", start, end),
            warehouse__branch__in=ids,
            kind__in=[StockMovement.Kind.WRITEOFF, StockMovement.Kind.COUNT],
        ),
        "warehouse__branch", cost_sum=cost,
    )  # fmt: skip
    lost = _by_branch(  # yo'lda yo'qolgan mahsulot jo'natuvchi filial zarari
        TransferItem.objects.filter(
            during("resolved_at", start, end), transfer__source__branch__in=ids
        ),
        "transfer__source__branch", cost_sum=Sum("loss_cost"),
    )  # fmt: skip
    cash = _by_branch(
        MoneyEntry.objects.filter(
            during("created_at", start, end),
            account__branch__in=ids,
            kind=MoneyEntry.Kind.DIFFERENCE,
        ),
        "account__branch", total_sum=Sum("amount"),
    )  # fmt: skip
    spent: dict[int, dict[str, Decimal]] = defaultdict(dict)
    for place, category, amount in (
        Expense.objects.filter(branch__in=ids, date__gte=start, date__lte=end, reversed_at=None)
        .order_by()
        .values_list("branch", "category")
        .annotate(Sum("amount"))
    ):
        spent[place][category] = amount

    def value(source: dict, place: int, key: str) -> Decimal:
        return source.get(place, {}).get(key) or Decimal(0)

    rows = []
    for branch in branches:
        place = branch.pk
        revenue = value(sales, place, "total_sum") - value(returns, place, "total_sum")
        goods = value(sales, place, "cost_sum") - value(returns, place, "cost_sum")
        expenses = sum(spent[place].values(), Decimal(0))
        stock_result = value(corrections, place, "cost_sum") - value(lost, place, "cost_sum")
        cash_result = value(cash, place, "total_sum")
        rows.append(
            {
                "branch": place,
                "branch_name": branch.name,
                "sales": sales.get(place, {}).get("count", 0),
                "revenue": revenue,
                "cost": goods,
                "gross_profit": revenue - goods,
                "expenses": expenses,
                "stock_result": stock_result,
                "cash_result": cash_result,
                "net_profit": revenue - goods - expenses + stock_result + cash_result,
                "expenses_by_category": spent[place],
            }
        )
    return rows


def total_of(rows: list[dict]) -> dict:
    categories: dict[str, Decimal] = defaultdict(Decimal)
    for row in rows:
        for category, amount in row["expenses_by_category"].items():
            categories[category] += amount
    return {
        "sales": sum(row["sales"] for row in rows),
        **{key: sum((row[key] for row in rows), Decimal(0)) for key in AMOUNTS},
        "expenses_by_category": dict(categories),
    }
