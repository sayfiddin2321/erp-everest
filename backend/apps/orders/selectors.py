from typing import Literal

from django.db.models import DecimalField, Exists, F, OuterRef, Q, QuerySet, Subquery, Sum, Value
from django.db.models.functions import Coalesce

from apps.accounts.models import User
from apps.catalog.models import Product, ProductVariant
from apps.inventory.models import MONEY, StockBalance

from .models import Order

LOW_STOCK = 3
Availability = Literal["in_stock", "low", "on_order"]


def listed_variants() -> QuerySet[ProductVariant]:
    """Do'konda sotiladigan variantlar: `amount` onlayn narx, `free` barcha omborlardagi bo'sh."""
    free = (
        StockBalance.objects.filter(variant=OuterRef("pk"), warehouse__is_active=True)
        .order_by()
        .values("variant")
        .annotate(left=Sum(F("on_hand") - F("reserved")))
        .values("left")
    )
    return (
        ProductVariant.objects.filter(
            is_active=True, product__is_active=True, product__is_online=True
        )
        .select_related("product")
        .annotate(
            amount=Coalesce("online_price", "price", output_field=DecimalField(**MONEY)),
            free=Coalesce(Subquery(free), Value(0)),
        )
        .filter(amount__gt=0)
    )


def listed_products(variants: QuerySet[ProductVariant]) -> QuerySet[Product]:
    """Shartga mos varianti bor mahsulotlar. `amount`: mos variantlarning eng arzoni."""
    own = variants.filter(product=OuterRef("pk"))
    cheapest = own.order_by("amount", "pk").values("amount")[:1]
    return Product.objects.filter(Exists(own)).annotate(amount=Subquery(cheapest))


def availability(free: int) -> Availability:
    """Mijozga aniq son aytilmaydi."""
    if free <= 0:
        return "on_order"
    return "low" if free <= LOW_STOCK else "in_stock"


def visible(user: User) -> QuerySet[Order]:
    """Hali omborga biriktirilmagan buyurtmani hamma ko'radi, olib ketishnikini o'sha filial."""
    if user.is_super_admin:
        return Order.objects.all()
    unassigned = Q(warehouse=None) & (
        Q(pickup_branch=None) | Q(pickup_branch__in=user.accessible_branches())
    )
    return Order.objects.filter(Q(warehouse__in=user.accessible_warehouses()) | unassigned)


def places(order: Order, user: User) -> list[dict]:
    """Yangi buyurtmani qaysi ombor bajara oladi va nima yetishmaydi."""
    warehouses = user.accessible_warehouses().filter(is_active=True).select_related("branch")
    if order.pickup_branch_id:
        warehouses = warehouses.filter(branch=order.pickup_branch_id)
    items = list(order.items.all())
    free = {
        (warehouse, variant): on_hand - reserved
        for warehouse, variant, on_hand, reserved in StockBalance.objects.filter(
            warehouse__in=warehouses, variant__in=[item.variant_id for item in items]
        ).values_list("warehouse", "variant", "on_hand", "reserved")
    }
    rows = []
    for warehouse in warehouses:
        missing = []
        for item in items:
            left = free.get((warehouse.pk, item.variant_id), 0)
            if left < item.quantity:
                missing.append(f"{item.variant.display_name}, kerak {item.quantity}, bor {left}")
        rows.append({"id": warehouse.pk, "name": str(warehouse), "missing": missing})
    return sorted(rows, key=lambda row: len(row["missing"]))
