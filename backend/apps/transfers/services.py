"""Ko'chirish holatlari.

Tasdiqlangunga qadar qoldiq o'zgarmaydi. Approved: jo'natuvchida rezerv. Yo'lga chiqqanda
jo'natuvchi qoldig'idan chiqadi va qabul qiluvchida "yo'lda" bo'lib turadi. Partiyalar sanasi va
tannarxi bilan ko'chadi, shuning uchun ichki ko'chirish foydaga ta'sir qilmaydi.
"""

from django.db import transaction
from django.utils import timezone

from apps.accounts.models import User
from apps.common.exceptions import Conflict
from apps.inventory import services as stock
from apps.inventory.models import StockMovement
from apps.inventory.services import LotPart, Posting

from .access import ACTION_STATUSES
from .models import StockTransfer, TransferEvent, TransferItem

Status = StockTransfer.Status
Kind = StockMovement.Kind
Resolution = TransferItem.Resolution


def log(transfer: StockTransfer, action: str, actor: User, comment: str = "") -> None:
    TransferEvent.objects.create(transfer=transfer, action=action, actor=actor, comment=comment)


def lock(transfer: StockTransfer, action: str) -> StockTransfer:
    locked = (
        StockTransfer.objects.select_for_update(of=("self",))
        .select_related("source", "destination")
        .get(pk=transfer.pk)
    )
    if locked.status not in ACTION_STATUSES[action]:
        status = locked.get_status_display().lower()
        raise Conflict(f"Ko'chirish holati: {status}. Sahifani yangilang.")
    return locked


def _move(transfer, status: str, action: str, actor, comment: str = "") -> StockTransfer:
    transfer.status = status
    transfer.save(update_fields=["status"])
    log(transfer, action, actor, comment)
    return transfer


def _items(transfer) -> list[TransferItem]:
    return list(transfer.items.select_related("variant__product").order_by("variant_id"))


def _check_places(transfer) -> None:
    for place in (transfer.source, transfer.destination):
        if not place.is_active:
            raise Conflict(f"{place}: ombor faol emas.")


def _posting(transfer, warehouse_id: int, kind: str, actor) -> Posting:
    return Posting(warehouse_id, kind, transfer.pk, transfer.number, actor)


@transaction.atomic
def submit(transfer, actor):
    transfer = lock(transfer, "submit")
    if not transfer.items.exists():
        raise Conflict("Kamida bitta mahsulot qo'shing.")
    _check_places(transfer)
    return _move(transfer, Status.PENDING, "submit", actor)


@transaction.atomic
def approve(transfer, quantities: dict[int, int], actor, comment=""):
    """`quantities`: {qator id: tasdiqlangan son}. Ko'rsatilmagan qator to'liq tasdiqlanadi."""
    transfer = lock(transfer, "approve")
    _check_places(transfer)
    items = _items(transfer)
    if set(quantities) - {item.pk for item in items}:
        raise Conflict("So'rov tarkibi o'zgargan. Sahifani yangilang.")
    for item in items:
        item.approved_quantity = quantities.get(item.pk, item.quantity)
        if item.approved_quantity > item.quantity:
            raise Conflict(f"{item.variant.display_name}: so'ralgandan ko'p tasdiqlab bo'lmaydi.")
        if item.approved_quantity:
            stock.reserve(transfer.source_id, item.variant, item.approved_quantity)
        item.save(update_fields=["approved_quantity"])
    if not any(item.approved_quantity for item in items):
        raise Conflict("Hech narsa tasdiqlanmadi. So'rovni rad eting.")
    return _move(transfer, Status.APPROVED, "approve", actor, comment)


@transaction.atomic
def reject(transfer, actor, comment):
    return _move(lock(transfer, "reject"), Status.REJECTED, "reject", actor, comment)


@transaction.atomic
def prepare(transfer, actor):
    return _move(lock(transfer, "prepare"), Status.PREPARING, "prepare", actor)


@transaction.atomic
def cancel(transfer, actor, comment=""):
    transfer = lock(transfer, "cancel")
    if transfer.status in {Status.APPROVED, Status.PREPARING}:
        for item in _items(transfer):
            if item.approved_quantity:
                stock.release(transfer.source_id, item.variant, item.approved_quantity)
    return _move(transfer, Status.CANCELLED, "cancel", actor, comment)


def _lock_both(transfer, variant) -> None:
    """Ikki ombor doim bir xil tartibda qulflanadi: qarama-qarshi ko'chirishlar tiqilmaydi."""
    for warehouse_id in sorted((transfer.source_id, transfer.destination_id)):
        stock.lock_balance(warehouse_id, variant)


@transaction.atomic
def send(transfer, actor):
    transfer = lock(transfer, "send")
    _check_places(transfer)
    posting = _posting(transfer, transfer.source_id, Kind.TRANSFER_OUT, actor)
    for item in _items(transfer):
        if not item.approved_quantity:
            continue
        _lock_both(transfer, item.variant)
        stock.release(transfer.source_id, item.variant, item.approved_quantity)
        item.cost = -stock.issue(posting, item.variant, item.approved_quantity).cost
        item.save(update_fields=["cost"])
        stock.change_incoming(transfer.destination_id, item.variant, item.approved_quantity)
    return _move(transfer, Status.IN_TRANSIT, "send", actor)


def _sent_parts(transfer, item) -> list[LotPart]:
    movement = (
        StockMovement.objects.filter(
            kind=Kind.TRANSFER_OUT, document_id=transfer.pk, variant=item.variant
        )
        .order_by("id")
        .first()
    )
    return stock.movement_parts(movement)


@transaction.atomic
def receive(transfer, quantities: dict[int, int], actor, comment=""):
    """`quantities`: {qator id: amalda kelgan son}. Har bir qator shart."""
    transfer = lock(transfer, "receive")
    items = [item for item in _items(transfer) if item.approved_quantity]
    if set(quantities) != {item.pk for item in items}:
        raise Conflict("Har bir mahsulotning kelgan sonini kiriting.")
    posting = _posting(transfer, transfer.destination_id, Kind.TRANSFER_IN, actor)
    for item in items:
        item.received_quantity = quantities[item.pk]
        item.save(update_fields=["received_quantity"])
        stock.change_incoming(transfer.destination_id, item.variant, -item.approved_quantity)
        # Ortiqchasi hisobga olinmaydi: uni Super Admin alohida hal qiladi.
        arrived, _ = stock.split(_sent_parts(transfer, item), item.received_quantity)
        if arrived:
            stock.receive(posting, item.variant, arrived)
    return _move(transfer, Status.RECEIVED, "receive", actor, comment)


@transaction.atomic
def resolve(transfer, item_id: int, resolution: str, actor, comment=""):
    transfer = lock(transfer, "resolve")
    item = transfer.items.select_related("variant__product").filter(pk=item_id).first()
    if item is None or not item.difference or item.resolution:
        raise Conflict("Bu qatorda hal qilinadigan farq yo'q. Sahifani yangilang.")
    shortage = item.difference < 0
    if resolution == (Resolution.ACCEPT if shortage else Resolution.LOSS):
        raise Conflict("Bu qaror ushbu farqqa mos emas.")
    _lock_both(transfer, item.variant)
    if shortage:
        _, missing = stock.split(_sent_parts(transfer, item), item.received_quantity)
        if resolution == Resolution.LOSS:
            item.loss_cost = sum(part.cost for part in missing)
        else:
            posting = _posting(transfer, transfer.source_id, Kind.TRANSFER_IN, actor)
            stock.receive(posting, item.variant, missing)
    elif resolution == Resolution.ACCEPT:
        out = _posting(transfer, transfer.source_id, Kind.TRANSFER_OUT, actor)
        extra = stock.issue(out, item.variant, item.difference)
        into = _posting(transfer, transfer.destination_id, Kind.TRANSFER_IN, actor)
        stock.receive(into, item.variant, stock.movement_parts(extra))
    # Ortiqchasi qaytarilsa: jo'natuvchi qoldig'idan chiqmagan edi, hisob o'zgarmaydi.
    item.resolution = resolution
    item.resolved_at = timezone.now()
    item.save(update_fields=["resolution", "loss_cost", "resolved_at"])
    text = f"{item.variant.display_name}: {item.get_resolution_display().lower()}"
    log(transfer, "resolve", actor, f"{text}. {comment}".strip()[:500] if comment else text[:500])
    return transfer
