from django.db.models import (
    BooleanField,
    Case,
    DecimalField,
    F,
    IntegerField,
    OuterRef,
    Prefetch,
    Q,
    QuerySet,
    Subquery,
    Sum,
    Value,
    When,
)
from django.db.models.functions import Coalesce

from apps.accounts.catalog import Perm
from apps.accounts.models import User
from apps.catalog.models import ProductVariant
from apps.locations.models import Warehouse

from .models import MONEY, StockBalance, StockLot


def visible_warehouses(user: User) -> QuerySet[Warehouse]:
    """Qoldig'ini ko'rish mumkin bo'lgan omborlar. Ish joyidan kengroq bo'lishi mumkin."""
    if user.has_grant(Perm.STOCK_VIEW_ALL):
        return Warehouse.objects.all()
    return user.accessible_warehouses()


def _total(queryset, expression, output_field):
    totals = queryset.filter(variant=OuterRef("pk")).order_by().values("variant")
    return Coalesce(
        Subquery(totals.annotate(total=Sum(expression)).values("total")),
        Value(0),
        output_field=output_field,
    )


def stock_overview(user: User, warehouses: QuerySet[Warehouse]) -> QuerySet[ProductVariant]:
    """Variantlar tanlangan omborlar bo'yicha qoldig'i bilan.

    Tannarx faqat foydalanuvchining o'z omborlari bo'yicha qo'shiladi: boshqa filialning
    qoldig'ini ko'rish uning tannarxini ko'rish huquqini bermaydi.
    """
    balances = StockBalance.objects.filter(warehouse__in=warehouses).filter(
        Q(on_hand__gt=0) | Q(incoming__gt=0)
    )
    lots = StockLot.objects.filter(warehouse__in=warehouses, remaining__gt=0).filter(
        warehouse__in=user.accessible_warehouses()
    )
    return (
        ProductVariant.objects.select_related("product__category")
        .annotate(
            on_hand=_total(balances, F("on_hand"), IntegerField()),
            available=_total(balances, F("on_hand") - F("reserved"), IntegerField()),
            incoming=_total(balances, F("incoming"), IntegerField()),
            value=_total(lots, F("remaining_cost"), DecimalField(**MONEY)),
        )
        .annotate(
            is_low=Case(
                When(min_stock__gt=0, available__lte=F("min_stock"), then=Value(True)),
                default=Value(False),
                output_field=BooleanField(),
            )
        )
        .filter(Q(is_active=True, product__is_active=True) | Q(on_hand__gt=0) | Q(incoming__gt=0))
        .prefetch_related(
            Prefetch(
                "balances",
                balances.select_related("warehouse__branch").order_by("warehouse__branch__name"),
                to_attr="scoped_balances",
            ),
            "product__images",
        )
        .order_by("product__name", "id")
    )
