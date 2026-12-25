"""Sotuv. Ombor va pul bitta tranzaksiyada o'zgaradi: yo hammasi yoziladi, yo hech narsa.

Narxni doim server aniqlaydi. Limitdan oshgan chegirma avval Super Admin tasdig'iga ketadi,
bu paytda qoldiq ham, kassa ham o'zgarmaydi.
"""

from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.accounts.catalog import Perm
from apps.catalog.models import BranchPrice
from apps.common.exceptions import Conflict
from apps.finance import services as money
from apps.finance.models import MoneyEntry
from apps.inventory import services as stock
from apps.inventory.models import StockMovement

from .models import Payment, Sale, SaleItem, SaleReturn, SaleReturnItem

Status = Sale.Status


@dataclass
class Checkout:
    """To'lov qismi. `payments`: [(usul, summa), ...], qolgani qarz bo'ladi."""

    payments: list[tuple[str, Decimal]] = field(default_factory=list)
    due_date: date | None = None


def branch_prices(branch_id: int, variants) -> dict[int, Decimal]:
    special = dict(
        BranchPrice.objects.filter(branch_id=branch_id, variant__in=variants).values_list(
            "variant_id", "price"
        )
    )
    return {variant.pk: special.get(variant.pk, variant.price) for variant in variants}


def _needs_approval(actor, subtotal: Decimal, discount: Decimal) -> bool:
    if not discount or actor.is_super_admin:
        return False
    if not actor.has_grant(Perm.SALE_DISCOUNT):
        raise ValidationError({"discount": ["Sizga chegirma berish ruxsati berilmagan."]})
    return discount > subtotal * actor.discount_limit / 100


@transaction.atomic
def create_sale(
    *,
    warehouse,
    lines: list[tuple],
    expected_total: Decimal,
    checkout: Checkout,
    actor,
    customer=None,
    discount: Decimal = Decimal(0),
    note: str = "",
) -> Sale:
    """`lines`: [(variant, miqdor)] yoki [(variant, miqdor, sotuv_narxi)].

    Xodim sotuv narxini o'zi belgilashi mumkin; berilmasa tavsiya (filial) narxi olinadi.
    """
    if not warehouse.is_active:
        raise Conflict("Ombor faol emas.")
    normalized = [
        (row[0], row[1], row[2] if len(row) > 2 else None)
        for row in lines
    ]
    prices = branch_prices(warehouse.branch_id, [variant for variant, _, _ in normalized])
    resolved = []
    for variant, quantity, custom_price in normalized:
        if not variant.is_active or not variant.product.is_active:
            raise Conflict(f"{variant.display_name}: mahsulot arxivda.")
        unit_price = custom_price if custom_price is not None else prices[variant.pk]
        if not unit_price or unit_price <= 0:
            raise Conflict(f"{variant.display_name}: sotuv narxi belgilanmagan.")
        resolved.append((variant, quantity, unit_price))
    values = [unit_price * quantity for _, quantity, unit_price in resolved]
    subtotal = sum(values)
    if discount > subtotal:
        raise ValidationError({"discount": ["Chegirma sotuv summasidan katta."]})
    if subtotal - discount != expected_total:
        raise Conflict("Mahsulot narxi o'zgargan. Savatni yangilab, summani qayta tekshiring.")
    waits = _needs_approval(actor, subtotal, discount)
    sale = Sale.objects.create(
        warehouse=warehouse,
        customer=customer,
        status=Status.PENDING if waits else Status.APPROVED,
        subtotal=subtotal,
        discount=discount,
        total=subtotal - discount,
        note=note,
        created_by=actor,
    )
    shares = stock.allocate_extra(values, discount)
    SaleItem.objects.bulk_create(
        SaleItem(
            sale=sale,
            variant=variant,
            quantity=quantity,
            unit_price=unit_price,
            total=value - share,
        )
        for (variant, quantity, unit_price), value, share in zip(
            resolved, values, shares, strict=True
        )
    )
    return sale if waits else _complete(sale, checkout, actor)


@transaction.atomic
def sell_order(*, warehouse, lines, service_fee, customer, checkout, note, actor) -> Sale:
    """Yetkazilgan onlayn buyurtmani sotuvga aylantiradi.

    `lines`: [(variant, miqdor, buyurtmadagi narx), ...]. Narx mijozga va'da qilinganicha qoladi.
    """
    subtotal = sum(quantity * price for _, quantity, price in lines)
    sale = Sale.objects.create(
        warehouse=warehouse,
        customer=customer,
        status=Status.APPROVED,
        subtotal=subtotal,
        service_fee=service_fee,
        total=subtotal + service_fee,
        note=note,
        created_by=actor,
    )
    SaleItem.objects.bulk_create(
        SaleItem(
            sale=sale,
            variant=variant,
            quantity=quantity,
            unit_price=price,
            total=quantity * price,
        )
        for variant, quantity, price in lines
    )
    return _complete(sale, checkout, actor)


def lock(sale: Sale, *expected: str) -> Sale:
    locked = (
        Sale.objects.select_for_update(of=("self",)).select_related("warehouse").get(pk=sale.pk)
    )
    if locked.status not in expected:
        status = locked.get_status_display().lower()
        raise Conflict(f"Sotuv holati: {status}. Sahifani yangilang.")
    return locked


def _pay(sale: Sale, method: str, amount: Decimal, actor) -> Payment:
    return money.register(
        Payment(
            sale=sale,
            branch_id=sale.warehouse.branch_id,
            method=method,
            amount=amount,
            created_by=actor,
        )
    )


def _complete(sale: Sale, checkout: Checkout, actor) -> Sale:
    paid = sum((amount for _, amount in checkout.payments), Decimal(0))
    if paid > sale.total:
        raise ValidationError({"payments": ["To'lov sotuv summasidan ko'p."]})
    if paid < sale.total:
        if not actor.has_grant(Perm.SALE_CREDIT):
            raise ValidationError({"payments": ["To'liq to'lanmagan. Qarzga sotish ruxsati yo'q."]})
        if sale.customer_id is None:
            raise ValidationError({"customer": ["Qarzga sotuvda xaridor majburiy."]})
        if checkout.due_date is None:
            raise ValidationError({"due_date": ["Qarzni qaytarish sanasini kiriting."]})
        if checkout.due_date < timezone.localdate():
            raise ValidationError({"due_date": ["O'tgan sanani tanlab bo'lmaydi."]})
        sale.due_date = checkout.due_date
    if not sale.warehouse.is_active:
        raise Conflict("Ombor faol emas.")
    posting = stock.Posting(sale.warehouse_id, StockMovement.Kind.SALE, sale.pk, sale.number, actor)
    sale.cost = Decimal(0)
    for item in sale.items.select_related("variant__product").order_by("variant_id"):
        item.cost = -stock.issue(posting, item.variant, item.quantity).cost
        item.save(update_fields=["cost"])
        sale.cost += item.cost
    sale.paid, sale.status, sale.completed_at = paid, Status.COMPLETED, timezone.now()
    sale.save(update_fields=["cost", "paid", "status", "completed_at", "due_date"])
    for method, amount in sorted(checkout.payments):
        _pay(sale, method, amount, actor)
    return sale


@transaction.atomic
def complete(sale: Sale, checkout: Checkout, actor, customer=None) -> Sale:
    """Chegirmasi tasdiqlangan sotuvni yakunlaydi."""
    sale = lock(sale, Status.APPROVED)
    if customer:
        sale.customer = customer
        sale.save(update_fields=["customer"])
    return _complete(sale, checkout, actor)


@transaction.atomic
def decide(sale: Sale, approved: bool, note: str, actor) -> Sale:
    sale = lock(sale, Status.PENDING)
    sale.status = Status.APPROVED if approved else Status.REJECTED
    sale.decided_by, sale.decision_note = actor, note
    sale.save(update_fields=["status", "decided_by", "decision_note"])
    return sale


@transaction.atomic
def cancel(sale: Sale, actor) -> Sale:
    sale = lock(sale, Status.PENDING, Status.APPROVED)
    if sale.created_by_id != actor.pk and not actor.is_super_admin:
        raise PermissionDenied()
    sale.status = Status.CANCELLED
    sale.save(update_fields=["status"])
    return sale


@transaction.atomic
def pay_debt(sale: Sale, method: str, amount: Decimal, actor) -> Payment:
    sale = lock(sale, Status.COMPLETED)
    if amount > sale.debt:
        raise ValidationError({"amount": [f"Qolgan qarzdan ko'p ({sale.debt:.0f} so'm)."]})
    sale.paid += amount
    sale.save(update_fields=["paid"])
    return _pay(sale, method, amount, actor)


@transaction.atomic
def reverse_payment(payment: Payment, reason: str, actor) -> Payment:
    sale = lock(payment.sale, Status.COMPLETED)
    if sale.customer_id is None:
        raise Conflict("Xaridori ko'rsatilmagan sotuv to'lovini storno qilib bo'lmaydi.")
    payment = money.reverse(payment, reason, actor)
    if sale.paid < payment.amount:
        raise Conflict("Bu to'lov mahsulot qaytarilganda xaridorga berilgan.")
    sale.paid -= payment.amount
    sale.due_date = sale.due_date or timezone.localdate()
    sale.save(update_fields=["paid", "due_date"])
    return payment


@transaction.atomic
def return_items(
    sale: Sale, quantities: dict[int, int], method: str, reason: str, actor
) -> SaleReturn:
    """`quantities`: {sotuv qatori id: qaytgan son}.

    Mahsulot sotilgan omborga asl partiyasi va tannarxi bilan qaytadi. Avval qarz kamayadi,
    faqat ortib qolgan qismi xaridorga pul bilan beriladi.
    """
    sale = lock(sale, Status.COMPLETED)
    if not sale.warehouse.is_active:
        raise Conflict("Ombor faol emas.")
    items = {
        item.pk: item
        for item in sale.items.select_related("variant__product").order_by("variant_id")
    }
    if not quantities or set(quantities) - set(items):
        raise Conflict("Sotuv tarkibi o'zgargan. Sahifani yangilang.")
    movements = {
        movement.variant_id: movement
        for movement in StockMovement.objects.filter(
            kind=StockMovement.Kind.SALE, document_id=sale.pk
        )
    }
    rows = []
    for item in items.values():
        quantity = quantities.get(item.pk, 0)
        left = item.quantity - item.returned_quantity
        if quantity > left:
            raise Conflict(f"{item.variant.display_name}: ko'pi bilan {left} ta qaytarish mumkin.")
        if not quantity:
            continue
        _, unreturned = stock.split(
            stock.movement_parts(movements[item.variant_id]), item.returned_quantity
        )
        parts, _ = stock.split(unreturned, quantity)
        amount = stock.share_of(item.total - item.returned_total, quantity, left)
        rows.append((item, quantity, amount, parts))
    total = sum((amount for _, _, amount, _ in rows), Decimal(0))
    cost = sum((part.cost for *_, parts in rows for part in parts), Decimal(0))
    refund = max(Decimal(0), sale.paid - (sale.total - sale.returned_total - total))
    if refund and not method:
        raise ValidationError({"method": ["Pul qaysi hisobdan qaytarilishini tanlang."]})
    document = SaleReturn.objects.create(
        sale=sale,
        reason=reason,
        total=total,
        cost=cost,
        refunded=refund,
        method=method if refund else "",
        created_by=actor,
    )
    posting = stock.Posting(
        sale.warehouse_id, StockMovement.Kind.SALE_RETURN, sale.pk, document.number, actor
    )
    for item, quantity, amount, parts in rows:
        stock.receive(posting, item.variant, parts)
        SaleReturnItem.objects.create(
            document=document,
            sale_item=item,
            quantity=quantity,
            total=amount,
            cost=sum(part.cost for part in parts),
        )
        item.returned_quantity += quantity
        item.returned_total += amount
        item.save(update_fields=["returned_quantity", "returned_total"])
    sale.returned_total += total
    sale.returned_cost += cost
    sale.paid -= refund
    sale.save(update_fields=["returned_total", "returned_cost", "paid"])
    if refund:
        money.post(
            sale.warehouse.branch_id, method, -refund, MoneyEntry.Kind.REFUND, actor,
            document_id=sale.pk, number=document.number, note=reason,
        )  # fmt: skip
    if all(item.returned_quantity == item.quantity for item in items.values()):
        from apps.orders.services import mark_returned

        mark_returned(sale, reason, actor)
    return document
