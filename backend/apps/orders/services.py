"""Onlayn buyurtma: yangi → tasdiqlandi (rezerv) → ... → topshirildi → yakunlandi (sotuv).

Tushum faqat yakunlanganda tan olinadi: rezerv bo'shaydi va sotuv yoziladi. Qulflash tartibi:
buyurtma, keyin ombor qoldig'i, keyin pul hisobi.
"""

from decimal import Decimal

from django.db import transaction
from rest_framework.exceptions import ValidationError

from apps.common.exceptions import Conflict
from apps.inventory import services as stock
from apps.sales import services as sales
from apps.sales.models import Customer, Sale

from .models import Order, OrderEvent, OrderItem
from .selectors import listed_variants

Status = Order.Status
MAX_NEW_PER_PHONE = 5
RESERVED = (
    Status.CONFIRMED, Status.PROCESSING, Status.READY, Status.DELIVERING, Status.DELIVERED,
)  # fmt: skip
OPEN = (Status.NEW, *RESERVED)


def next_status(order: Order) -> str | None:
    if order.status == Status.READY and order.delivery_method == Order.Delivery.PICKUP:
        return Status.DELIVERED
    steps = [*OPEN, Status.COMPLETED]
    return steps[steps.index(order.status) + 1] if order.status in OPEN else None


def lock(order: Order, *expected: str) -> Order:
    locked = Order.objects.select_for_update(of=("self",)).get(pk=order.pk)
    if locked.status not in expected:
        status = locked.get_status_display().lower()
        raise Conflict(f"Buyurtma holati: {status}. Sahifani yangilang.")
    return locked


def _move(order: Order, status: str, actor, comment: str = "") -> Order:
    order.status = status
    order.save()
    OrderEvent.objects.create(order=order, status=status, actor=actor, comment=comment)
    return order


def _items(order: Order):
    return order.items.select_related("variant__product").order_by("variant_id")


@transaction.atomic
def place(*, lines: dict[int, int], expected_total: Decimal, **details) -> Order:
    """`lines`: {variant id: miqdor}. Narxni server aniqlaydi, qoldiq hali band qilinmaydi."""
    variants = listed_variants().in_bulk(list(lines))
    if len(variants) != len(lines):
        raise Conflict("Savatdagi mahsulotlardan biri endi sotilmaydi. Savatni tekshiring.")
    subtotal = sum(variants[pk].amount * quantity for pk, quantity in lines.items())
    if subtotal != expected_total:
        raise Conflict("Mahsulot narxi o'zgargan. Savatdagi yangi summani tekshiring.")
    waiting = Order.objects.filter(phone=details["phone"], status=Status.NEW).count()
    if waiting >= MAX_NEW_PER_PHONE:
        raise Conflict("Bu raqamdan bir nechta buyurtma kutilmoqda. Qo'ng'irog'imizni kuting.")
    order = Order.objects.create(subtotal=subtotal, total=subtotal, **details)
    OrderItem.objects.bulk_create(
        OrderItem(order=order, variant=variant, quantity=lines[pk], unit_price=variant.amount)
        for pk, variant in variants.items()
    )
    OrderEvent.objects.create(order=order, status=Status.NEW)
    return order


@transaction.atomic
def update(order: Order, data: dict) -> Order:
    """Tarkib va olish usuli faqat yangi buyurtmada o'zgaradi, chunki keyin mahsulot rezervda."""
    order = lock(order, *OPEN)
    quantities = data.pop("quantities", None)
    fixed = {"delivery_method", "pickup_branch"} & set(data)
    if order.status != Status.NEW and (fixed or quantities is not None):
        raise Conflict("Tasdiqlangan buyurtmaning tarkibi va olish usuli o'zgarmaydi.")
    for field, value in data.items():
        setattr(order, field, value)
    if order.delivery_method == Order.Delivery.PICKUP:
        if order.pickup_branch is None:
            raise ValidationError({"pickup_branch": ["Do'konni tanlang."]})
    else:
        order.pickup_branch = None
        if not order.address:
            raise ValidationError({"address": ["Manzilni kiriting."]})
    if quantities is not None:
        items = {item.pk: item for item in order.items.all()}
        if set(quantities) - set(items):
            raise Conflict("Buyurtma tarkibi o'zgargan. Sahifani yangilang.")
        for pk, quantity in quantities.items():
            if quantity:
                items[pk].quantity = quantity
                items[pk].save(update_fields=["quantity"])
            else:
                items.pop(pk).delete()
        if not items:
            raise ValidationError({"items": ["Kamida bitta mahsulot qolsin yoki bekor qiling."]})
        order.subtotal = sum(item.total for item in items.values())
    order.total = order.subtotal + order.service_fee
    order.save()
    return order


@transaction.atomic
def confirm(order: Order, warehouse, actor) -> Order:
    order = lock(order, Status.NEW)
    if not warehouse.is_active:
        raise Conflict("Ombor faol emas.")
    if order.pickup_branch_id and order.pickup_branch_id != warehouse.branch_id:
        raise Conflict("Mijoz boshqa do'kondan olib ketadi, o'sha filial omborini tanlang.")
    for item in _items(order):
        stock.reserve(warehouse.pk, item.variant, item.quantity)
    order.warehouse = warehouse
    order.customer, _ = Customer.objects.get_or_create(
        phone=order.phone, defaults={"name": order.name, "address": order.address}
    )
    return _move(order, Status.CONFIRMED, actor)


@transaction.atomic
def advance(order: Order, status: str, actor) -> Order:
    """Oraliq bosqichlar. Tasdiqlash va yakunlashning o'z amali bor."""
    order = lock(order, *RESERVED[:-1])
    if status != next_status(order):
        raise Conflict("Buyurtma bosqichlari tartib bilan o'zgaradi. Sahifani yangilang.")
    return _move(order, status, actor)


def _release(order: Order) -> None:
    for item in _items(order):
        stock.release(order.warehouse_id, item.variant, item.quantity)


@transaction.atomic
def complete(order: Order, checkout: sales.Checkout, actor) -> Order:
    order = lock(order, Status.DELIVERED)
    _release(order)
    order.sale = sales.sell_order(
        warehouse=order.warehouse,
        lines=[(item.variant, item.quantity, item.unit_price) for item in _items(order)],
        service_fee=order.service_fee,
        customer=order.customer,
        checkout=checkout,
        note=f"Onlayn buyurtma {order.number}",
        actor=actor,
    )
    return _move(order, Status.COMPLETED, actor)


@transaction.atomic
def close(order: Order, reason: str, actor) -> Order:
    """Bekor qiladi. Mijozga topshirilgan, lekin puli olinmagan buyurtma "qaytarildi" bo'ladi."""
    order = lock(order, *OPEN)
    status = Status.RETURNED if order.status == Status.DELIVERED else Status.CANCELLED
    if order.status in RESERVED:
        _release(order)
    return _move(order, status, actor, reason)


def mark_returned(sale: Sale, reason: str, actor) -> None:
    """Sotuv to'liq qaytarilganda chaqiriladi."""
    order = Order.objects.select_for_update(of=("self",)).filter(sale=sale).first()
    if order:
        _move(order, Status.RETURNED, actor, reason)
