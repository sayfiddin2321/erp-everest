"""Ombor yadrosi. Qoldiqni o'zgartiradigan yagona joy.

Har bir amal tranzaksiya ichida ishlaydi va qoldiq qatorlarini variant tartibida qulflaydi:
parallel so'rovlar bir-birini kutadi, o'zaro qulflanib qolmaydi va qoldiq manfiyga tushmaydi.
"""

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date
from decimal import ROUND_DOWN, ROUND_HALF_UP, Decimal
from typing import NamedTuple

from django.db import transaction
from django.utils import timezone

from apps.accounts.models import User
from apps.common.exceptions import Conflict

from .models import (
    Document,
    LotAllocation,
    PurchaseReceipt,
    StockBalance,
    StockCount,
    StockLot,
    StockMovement,
    WriteOff,
)

CENT = Decimal("0.01")


class LotPart(NamedTuple):
    received_on: date
    quantity: int
    cost: Decimal


@dataclass(frozen=True)
class Posting:
    """Harakat qaysi omborda, qaysi hujjat asosida va kim tomonidan yozilayotgani."""

    warehouse_id: int
    kind: str
    document_id: int
    document_number: str
    actor: User


def _posting(document: Document, actor) -> Posting:
    return Posting(
        document.warehouse_id, document.MOVEMENT_KIND, document.pk, document.number, actor
    )


def lock_balance(warehouse_id: int, variant) -> StockBalance:
    StockBalance.objects.bulk_create(
        [StockBalance(warehouse_id=warehouse_id, variant=variant)], ignore_conflicts=True
    )
    return StockBalance.objects.select_for_update().get(warehouse_id=warehouse_id, variant=variant)


def ensure_available(balance: StockBalance, variant, quantity: int) -> None:
    if balance.available < quantity:
        reserved = f" (yana {balance.reserved} tasi rezervda)" if balance.reserved else ""
        raise Conflict(
            f"{variant.display_name}: omborda {balance.available} ta bor{reserved}, "
            f"{quantity} ta kerak."
        )


def reserve(warehouse_id: int, variant, quantity: int) -> None:
    balance = lock_balance(warehouse_id, variant)
    ensure_available(balance, variant, quantity)
    balance.reserved += quantity
    balance.save(update_fields=["reserved"])


def release(warehouse_id: int, variant, quantity: int) -> None:
    balance = lock_balance(warehouse_id, variant)
    balance.reserved -= quantity
    balance.save(update_fields=["reserved"])


def change_incoming(warehouse_id: int, variant, quantity: int) -> None:
    balance = lock_balance(warehouse_id, variant)
    balance.incoming += quantity
    balance.save(update_fields=["incoming"])


def _write(posting: Posting, variant, balance, quantity, cost, reversal_of=None):
    balance.on_hand += quantity
    balance.save(update_fields=["on_hand"])
    return StockMovement.objects.create(
        warehouse_id=posting.warehouse_id,
        variant=variant,
        kind=posting.kind,
        quantity=quantity,
        cost=cost,
        balance_after=balance.on_hand,
        document_id=posting.document_id,
        document_number=posting.document_number,
        reversal_of=reversal_of,
        actor=posting.actor,
    )


def receive(posting: Posting, variant, parts: list[LotPart]) -> StockMovement:
    """Har bir qism uchun yangi partiya ochadi. `cost` butun qismning tannarxi."""
    balance = lock_balance(posting.warehouse_id, variant)
    quantity, cost = sum(p.quantity for p in parts), sum(p.cost for p in parts)
    movement = _write(posting, variant, balance, quantity, cost)
    for part in parts:
        lot = StockLot.objects.create(
            warehouse_id=posting.warehouse_id,
            variant=variant,
            received_on=part.received_on,
            quantity=part.quantity,
            cost=part.cost,
            remaining=part.quantity,
            remaining_cost=part.cost,
        )
        LotAllocation.objects.create(
            movement=movement, lot=lot, quantity=part.quantity, cost=part.cost
        )
    return movement


def share_of(cost: Decimal, part: int, whole: int) -> Decimal:
    """Oxirgi bo'lak qolgan tannarxni to'liq oladi: yaxlitlash xatosi yig'ilmaydi."""
    return cost if part == whole else (cost * part / whole).quantize(CENT, ROUND_HALF_UP)


def issue(posting: Posting, variant, quantity: int) -> StockMovement:
    """Eng eski partiyalardan chiqaradi (FIFO). Rezervdagi mahsulotga tegmaydi."""
    balance = lock_balance(posting.warehouse_id, variant)
    ensure_available(balance, variant, quantity)
    needed, total, taken = quantity, Decimal(0), []
    lots = StockLot.objects.select_for_update().filter(
        warehouse_id=posting.warehouse_id, variant=variant, remaining__gt=0
    )
    for lot in lots:
        if not needed:
            break
        part = min(needed, lot.remaining)
        cost = share_of(lot.remaining_cost, part, lot.remaining)
        lot.remaining -= part
        lot.remaining_cost -= cost
        lot.save(update_fields=["remaining", "remaining_cost"])
        taken.append((lot, part, cost))
        needed -= part
        total += cost
    if needed:
        raise RuntimeError(f"Partiyalar qoldiqqa mos emas: variant={variant.pk}")
    movement = _write(posting, variant, balance, -quantity, -total)
    LotAllocation.objects.bulk_create(
        LotAllocation(movement=movement, lot=lot, quantity=part, cost=cost)
        for lot, part, cost in taken
    )
    return movement


def movement_parts(movement: StockMovement) -> list[LotPart]:
    return [
        LotPart(a.lot.received_on, a.quantity, a.cost)
        for a in movement.allocations.select_related("lot").order_by("id")
    ]


def split(parts: list[LotPart], quantity: int) -> tuple[list[LotPart], list[LotPart]]:
    """Birinchi `quantity` dona va qolgani. Tannarx yig'indisi o'zgarmaydi."""
    taken, rest = [], []
    for part in parts:
        count = min(quantity, part.quantity)
        quantity -= count
        cost = share_of(part.cost, count, part.quantity)
        if count:
            taken.append(LotPart(part.received_on, count, cost))
        if count < part.quantity:
            rest.append(LotPart(part.received_on, part.quantity - count, part.cost - cost))
    return taken, rest


def _ordered(items) -> Iterable:
    return items.select_related("variant__product").order_by("variant_id")


def lock_document(document: Document, expected: str) -> Document:
    locked = type(document).objects.select_for_update(of=("self",)).get(pk=document.pk)
    if locked.status != expected:
        raise Conflict(f"Hujjat holati: {locked.get_status_display().lower()}. Sahifani yangilang.")
    return locked


def allocate_extra(values: list[Decimal], extra: Decimal) -> list[Decimal]:
    """Qo'shimcha xarajatni qiymatga mutanosib bo'ladi, yig'indi tiyinigacha teng chiqadi."""
    total = sum(values)
    if not extra or not total:
        return [Decimal(0)] * len(values)
    shares = [(extra * value / total).quantize(CENT, ROUND_DOWN) for value in values]
    shares[values.index(max(values))] += extra - sum(shares)
    return shares


def _confirm_receipt(document: PurchaseReceipt, actor) -> None:
    items = list(_ordered(document.items))
    if any(item.unit_price is None for item in items):
        raise Conflict("Barcha mahsulotlarning kirim narxini kiriting.")
    values = [item.unit_price * item.quantity for item in items]
    extra = document.transport_cost + document.other_cost
    if extra and not sum(values):
        raise Conflict("Mahsulotlar qiymati nol, qo'shimcha xarajatni taqsimlab bo'lmaydi.")
    for item, value, share in zip(items, values, allocate_extra(values, extra), strict=True):
        item.landed_cost = value + share
        item.save(update_fields=["landed_cost"])
        part = LotPart(document.date, item.quantity, item.landed_cost)
        receive(_posting(document, actor), item.variant, [part])


def _confirm_writeoff(document: WriteOff, actor) -> None:
    for item in _ordered(document.items):
        item.cost = -issue(_posting(document, actor), item.variant, item.quantity).cost
        item.save(update_fields=["cost"])


def _latest_unit_cost(warehouse_id: int, variant) -> Decimal:
    lots = StockLot.objects.filter(variant=variant).order_by("-received_on", "-id")
    lot = lots.filter(warehouse_id=warehouse_id).first() or lots.first()
    if lot is None:
        raise Conflict(
            f"{variant.display_name}: tannarxi noma'lum, avval kirim hujjati orqali qabul qiling."
        )
    return lot.cost / lot.quantity


def _confirm_count(document: StockCount, actor) -> None:
    items = list(_ordered(document.items))
    uncounted = sum(item.actual is None for item in items)
    if uncounted:
        raise Conflict(f"{uncounted} ta mahsulot sanalmagan. Sonini kiriting yoki qatorni oling.")
    for item in items:
        balance = lock_balance(document.warehouse_id, item.variant)
        if balance.on_hand != item.expected:
            raise Conflict(
                f"{item.variant.display_name}: sanash davomida qoldiq o'zgargan "
                f"({item.expected} → {balance.on_hand}). Qoldiqni yangilab, qayta sanang."
            )
        difference = item.actual - item.expected
        if difference > 0:
            unit = _latest_unit_cost(document.warehouse_id, item.variant)
            cost = (unit * difference).quantize(CENT, ROUND_HALF_UP)
            part = LotPart(timezone.localdate(), difference, cost)
            item.cost = receive(_posting(document, actor), item.variant, [part]).cost
        elif difference < 0:
            item.cost = issue(_posting(document, actor), item.variant, -difference).cost
        else:
            item.cost = Decimal(0)
        item.save(update_fields=["cost"])


_CONFIRM = {
    PurchaseReceipt: _confirm_receipt,
    WriteOff: _confirm_writeoff,
    StockCount: _confirm_count,
}


@transaction.atomic
def confirm(document: Document, actor) -> Document:
    document = lock_document(document, Document.Status.DRAFT)
    if not document.items.exists():
        raise Conflict("Hujjatda mahsulot yo'q.")
    if not document.warehouse.is_active:
        raise Conflict("Ombor faol emas.")
    _CONFIRM[type(document)](document, actor)
    document.status = Document.Status.CONFIRMED
    document.confirmed_by, document.confirmed_at = actor, timezone.now()
    document.save(update_fields=["status", "confirmed_by", "confirmed_at"])
    return document


@transaction.atomic
def cancel(document: Document) -> Document:
    document = lock_document(document, Document.Status.DRAFT)
    document.status = Document.Status.CANCELLED
    document.save(update_fields=["status"])
    return document


@transaction.atomic
def reverse(document: Document, reason: str, actor) -> Document:
    """Storno: teskari harakatlar yoziladi, asl yozuvlar joyida qoladi."""
    document = lock_document(document, Document.Status.CONFIRMED)
    movements = (
        StockMovement.objects.filter(
            kind=document.MOVEMENT_KIND, document_id=document.pk, reversal_of=None
        )
        .select_related("variant__product")
        .order_by("variant_id")
    )
    for movement in movements:
        balance = lock_balance(document.warehouse_id, movement.variant)
        allocations = list(movement.allocations.all())
        lots = StockLot.objects.select_for_update().in_bulk([a.lot_id for a in allocations])
        incoming = movement.quantity > 0
        if incoming and balance.available < movement.quantity:
            raise Conflict(
                f"{movement.variant.display_name}: mahsulot rezervda yoki chiqib ketgan."
            )
        for allocation in allocations:
            lot = lots[allocation.lot_id]
            if incoming:
                if lot.remaining != lot.quantity:
                    raise Conflict(
                        f"{movement.variant.display_name}: bu partiyadan "
                        f"{lot.quantity - lot.remaining} tasi ishlatilgan, storno qilib bo'lmaydi."
                    )
                lot.remaining, lot.remaining_cost = 0, Decimal(0)
            else:
                lot.remaining += allocation.quantity
                lot.remaining_cost += allocation.cost
            lot.save(update_fields=["remaining", "remaining_cost"])
        opposite = _write(
            _posting(document, actor),
            movement.variant,
            balance,
            -movement.quantity,
            -movement.cost,
            reversal_of=movement,
        )
        LotAllocation.objects.bulk_create(
            LotAllocation(
                movement=opposite,
                lot=lots[allocation.lot_id],
                quantity=allocation.quantity,
                cost=allocation.cost,
            )
            for allocation in allocations
        )
    document.status = Document.Status.REVERSED
    document.reversed_by, document.reversed_at = actor, timezone.now()
    document.reversal_reason = reason
    document.save(update_fields=["status", "reversed_by", "reversed_at", "reversal_reason"])
    return document


def expected_quantities(warehouse_id: int, variant_ids) -> dict[int, int]:
    return dict(
        StockBalance.objects.filter(
            warehouse_id=warehouse_id, variant_id__in=variant_ids
        ).values_list("variant_id", "on_hand")
    )


@transaction.atomic
def fill_count(document: StockCount) -> None:
    balances = StockBalance.objects.filter(warehouse_id=document.warehouse_id, on_hand__gt=0)
    if document.category:
        balances = balances.filter(variant__product__category__in=document.category.subtree_ids())
    document.items.bulk_create(
        document.items.model(document=document, variant_id=variant_id, expected=on_hand)
        for variant_id, on_hand in balances.order_by("variant__product__name").values_list(
            "variant_id", "on_hand"
        )
    )


@transaction.atomic
def refresh_count(document: StockCount) -> int:
    """Qoldig'i o'zgargan qatorlarni yangilaydi va qayta sanash uchun bo'shatadi."""
    document = lock_document(document, Document.Status.DRAFT)
    items = list(document.items.all())
    current = expected_quantities(document.warehouse_id, [item.variant_id for item in items])
    changed = [item for item in items if item.expected != current.get(item.variant_id, 0)]
    for item in changed:
        item.expected, item.actual = current.get(item.variant_id, 0), None
    document.items.model.objects.bulk_update(changed, ["expected", "actual"])
    return len(changed)
