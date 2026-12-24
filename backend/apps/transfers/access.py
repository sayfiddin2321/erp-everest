"""Kim qaysi ko'chirishda nima qila oladi. API ham, tugmalar ham shu qoidalarga tayanadi."""

from django.db.models import Q, QuerySet

from apps.accounts.catalog import Perm
from apps.accounts.models import User

from .models import StockTransfer

Status = StockTransfer.Status

ACTION_STATUSES = {
    "edit": {Status.DRAFT},
    "submit": {Status.DRAFT},
    "approve": {Status.PENDING},
    "reject": {Status.PENDING},
    "prepare": {Status.APPROVED},
    "send": {Status.APPROVED, Status.PREPARING},
    "receive": {Status.IN_TRANSIT},
    "cancel": {Status.DRAFT, Status.PENDING, Status.APPROVED, Status.PREPARING},
    "resolve": {Status.RECEIVED},
}


def visible(user: User) -> QuerySet[StockTransfer]:
    if user.is_super_admin:
        return StockTransfer.objects.all()
    own = StockTransfer.objects.touching(user.accessible_warehouses())
    return own.exclude(~Q(created_by=user), status=Status.DRAFT)


def permitted(user: User, transfer: StockTransfer, own: set[int]) -> set[str]:
    """Holatdan qat'i nazar, foydalanuvchi roliga ruxsat etilgan amallar."""
    if user.is_super_admin:
        return set(ACTION_STATUSES)
    actions: set[str] = set()
    author = transfer.created_by_id == user.pk
    works = user.has_grant(Perm.TRANSFER_REQUEST)
    if author and works:
        actions |= {"edit", "submit"}
        if transfer.status in {Status.DRAFT, Status.PENDING}:
            actions.add("cancel")
    if transfer.source_id in own:
        if works:
            actions |= {"prepare", "send"}
        if user.has_grant(Perm.TRANSFER_APPROVE):
            actions.add("cancel")
            if not author:  # o'z so'rovini o'zi tasdiqlamaydi
                actions |= {"approve", "reject"}
    if transfer.destination_id in own and works:
        actions.add("receive")
    return actions


def allowed_now(user: User, transfer: StockTransfer, own: set[int]) -> list[str]:
    actions = {a for a in permitted(user, transfer, own) if transfer.status in ACTION_STATUSES[a]}
    if "resolve" in actions and not any(
        item.difference and not item.resolution for item in transfer.items.all()
    ):
        actions.discard("resolve")
    return sorted(actions)


def todo(user: User, kind: str) -> QuerySet[StockTransfer]:
    """Foydalanuvchining navbatdagi ishi. Menyudagi son va ro'yxat filtri bir xil chiqadi."""
    own = user.accessible_warehouses()
    transfers = visible(user)
    if kind == "approve" and user.has_grant(Perm.TRANSFER_APPROVE):
        result = transfers.filter(status=Status.PENDING, source__in=own)
        return result if user.is_super_admin else result.exclude(created_by=user)
    if kind == "send" and user.has_grant(Perm.TRANSFER_REQUEST):
        return transfers.filter(status__in=[Status.APPROVED, Status.PREPARING], source__in=own)
    if kind == "receive" and user.has_grant(Perm.TRANSFER_REQUEST):
        return transfers.filter(status=Status.IN_TRANSIT, destination__in=own)
    if kind == "resolve" and user.is_super_admin:
        return transfers.unresolved()
    return transfers.none()


TODO_KINDS = ("approve", "send", "receive", "resolve")
