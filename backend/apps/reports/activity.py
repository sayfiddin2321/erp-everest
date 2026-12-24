"""Kuzatuv: bugun qaysi do'konda va qaysi xodimda nima bo'lyapti.

Xodim o'z filialini ko'radi, `activity.view_all` ruxsati bilan barcha do'konlarni. Tannarx, foyda
va kassa qoldig'i bu yerga hech qachon qo'shilmaydi: ular uchun alohida ruxsatlar bor.
"""

from datetime import timedelta
from decimal import Decimal

from django.db.models import Count, F, Max, Q, Sum
from django.db.models.functions import TruncDate
from django.utils import timezone

from apps.accounts.catalog import Perm
from apps.accounts.models import EmployeeAssignment, User
from apps.common.period import during
from apps.inventory.models import Document, PurchaseReceipt, StockBalance, WriteOff
from apps.locations.models import Branch
from apps.orders.models import Order
from apps.sales.models import Sale, SaleReturn
from apps.transfers.models import StockTransfer, TransferEvent

ONLINE = timedelta(minutes=5)
WEEK = 7
FEED = 40
ZERO = Decimal(0)

TRANSFER_STEPS = {
    "submit": "Mahsulot so'radi",
    "approve": "Ko'chirishni tasdiqladi",
    "reject": "Ko'chirishni rad etdi",
    "send": "Mahsulot jo'natdi",
    "receive": "Mahsulotni qabul qildi",
}


def visible_branches(user: User):
    own = user.accessible_branches()
    found = Branch.objects.all() if user.has_grant(Perm.ACTIVITY_VIEW_ALL) else own
    return found.filter(is_active=True)


def _money_by_day(ids: list[int], start, today) -> tuple[dict, dict]:
    """{(filial, kun): tushum} va {filial: bugungi sotuvlar}."""
    revenue: dict = {}
    sales = Sale.objects.filter(
        during("completed_at", start, today), warehouse__branch__in=ids
    ).order_by()
    returns = SaleReturn.objects.filter(
        during("created_at", start, today), sale__warehouse__branch__in=ids
    ).order_by()
    sold = sales.values(place=F("warehouse__branch"), day=TruncDate("completed_at"))
    back = returns.values(place=F("sale__warehouse__branch"), day=TruncDate("created_at"))
    for sign, rows in ((1, sold), (-1, back)):
        for row in rows.annotate(sum=Sum("total")):
            key = row["place"], row["day"]
            revenue[key] = revenue.get(key, ZERO) + sign * row["sum"]
    now = {
        row["place"]: row
        for row in sales.filter(during("completed_at", today, today))
        .values(place=F("warehouse__branch"))
        .annotate(count=Count("pk"), last=Max("completed_at"))
    }
    return revenue, now


def _counts(queryset, place: str) -> dict[int, int]:
    rows = queryset.order_by().values(place=F(place)).annotate(n=Count("pk"))
    return {row["place"]: row["n"] for row in rows}


def _unassigned(ids: list[int]) -> Q:
    """Ombori hali tanlanmagan buyurtmalar: olib ketish joyi begona filial bo'lmasa."""
    return Q(warehouse=None) & (Q(pickup_branch=None) | Q(pickup_branch__in=ids))


def _people(viewer: User, ids: list[int], today) -> list[dict]:
    """Shu filiallarda ishlaydigan xodimlar va ularning bugungi ishi."""
    places: dict[int, list[Branch]] = {}
    for link in EmployeeAssignment.objects.filter(branch__in=ids).select_related("branch"):
        branches = places.setdefault(link.user_id, [])
        if link.branch not in branches:
            branches.append(link.branch)
    who = Q(pk__in=places)
    if viewer.is_super_admin:
        who |= Q(role=User.Role.SUPER_ADMIN)
    users = User.objects.filter(who, is_active=True)
    sold = {
        row["created_by"]: row
        for row in Sale.objects.filter(
            during("completed_at", today, today), warehouse__branch__in=ids
        )
        .order_by()
        .values("created_by")
        .annotate(count=Count("pk"), sum=Sum("total"))
    }
    edge = timezone.now() - ONLINE
    rows = [
        {
            "id": user.pk,
            "name": user.display_name,
            "is_admin": user.is_super_admin,
            "branches": [branch.name for branch in places.get(user.pk, [])],
            "branch_ids": [branch.pk for branch in places.get(user.pk, [])],
            "last_seen": user.last_seen_at,
            "online": bool(user.last_seen_at and user.last_seen_at >= edge),
            "sales": sold.get(user.pk, {}).get("count", 0),
            "revenue": sold.get(user.pk, {}).get("sum", ZERO),
        }
        for user in users
    ]
    rows.sort(key=lambda row: (-row["revenue"], not row["online"], row["name"]))
    return rows


def _feed(ids: list[int], start) -> list[dict]:
    """Oxirgi voqealar bitta lentada. Har manbadan FEED tadan ko'p o'qilmaydi."""
    since = during("created_at", start, timezone.localdate())
    rows: list[dict] = []

    def put(kind, text, at, actor, branch, number, path, amount=None):
        rows.append(
            {
                "kind": kind,
                "text": text,
                "at": at,
                "actor": actor.display_name if actor else "Mijoz",
                "branch": branch.pk if branch else None,
                "branch_name": branch.name if branch else "",
                "number": number,
                "path": path,
                "amount": amount,
            }
        )

    sales = Sale.objects.filter(
        during("completed_at", start, timezone.localdate()), warehouse__branch__in=ids
    )
    for sale in sales.select_related("warehouse__branch", "created_by").order_by("-completed_at")[
        :FEED
    ]:
        place, path = sale.warehouse.branch, f"/erp/sales/{sale.pk}"
        put(
            "sale",
            "Sotdi",
            sale.completed_at,
            sale.created_by,
            place,
            sale.number,
            path,
            sale.total,
        )
    returns = SaleReturn.objects.filter(since, sale__warehouse__branch__in=ids)
    for back in returns.select_related("sale__warehouse__branch", "created_by")[:FEED]:
        sale = back.sale
        place, path = sale.warehouse.branch, f"/erp/sales/{sale.pk}"
        text = "Qaytarib oldi"
        put("return", text, back.created_at, back.created_by, place, sale.number, path, back.total)
    for model, kind, text, folder in (
        (PurchaseReceipt, "receipt", "Kirim qildi", "purchases"),
        (WriteOff, "writeoff", "Chiqim qildi", "writeoffs"),
    ):
        found = model.objects.filter(
            during("confirmed_at", start, timezone.localdate()),
            status=Document.Status.CONFIRMED,
            warehouse__branch__in=ids,
        ).select_related("warehouse__branch", "confirmed_by")
        for document in found.order_by("-confirmed_at")[:FEED]:
            path = f"/erp/{folder}/{document.pk}"
            place = document.warehouse.branch
            who = document.confirmed_by
            put(kind, text, document.confirmed_at, who, place, document.number, path)
    events = TransferEvent.objects.filter(since, action__in=TRANSFER_STEPS).filter(
        Q(transfer__source__branch__in=ids) | Q(transfer__destination__branch__in=ids)
    )
    for event in events.select_related(
        "transfer__source__branch", "transfer__destination__branch", "actor"
    ).order_by("-id")[:FEED]:
        transfer = event.transfer
        inward = event.action in ("submit", "receive")
        place = (transfer.destination if inward else transfer.source).branch
        text, path = TRANSFER_STEPS[event.action], f"/erp/transfers/{transfer.pk}"
        put("transfer", text, event.created_at, event.actor, place, transfer.number, path)
    orders = Order.objects.filter(since).filter(Q(warehouse__branch__in=ids) | _unassigned(ids))
    for order in orders.select_related("warehouse__branch", "pickup_branch")[:FEED]:
        place = order.warehouse.branch if order.warehouse else order.pickup_branch
        path = f"/erp/orders/{order.pk}"
        text = "Onlayn buyurtma berdi"
        put("order", text, order.created_at, None, place, order.number, path, order.total)
    rows.sort(key=lambda row: row["at"], reverse=True)
    return rows[:FEED]


def board(user: User) -> dict:
    today = timezone.localdate()
    start = today - timedelta(days=WEEK - 1)
    branches = list(visible_branches(user).order_by("kind", "name"))
    ids = [branch.pk for branch in branches]
    own = set(user.accessible_branches().values_list("pk", flat=True))
    revenue, now = _money_by_day(ids, start, today)
    days = [start + timedelta(days=n) for n in range(WEEK)]
    people = _people(user, ids, today)
    low = _counts(
        StockBalance.objects.filter(
            warehouse__branch__in=ids,
            variant__is_active=True,
            variant__min_stock__gt=0,
            on_hand__lte=F("reserved") + F("variant__min_stock"),
        ),
        "warehouse__branch",
    )
    active = Order.objects.exclude(
        status__in=[Order.Status.COMPLETED, Order.Status.CANCELLED, Order.Status.RETURNED]
    )
    waiting = _counts(
        active.filter(warehouse__branch__in=ids),
        "warehouse__branch",
    )
    coming = _counts(
        StockTransfer.objects.filter(
            destination__branch__in=ids, status=StockTransfer.Status.IN_TRANSIT
        ),
        "destination__branch",
    )
    cards = []
    for branch in branches:
        week = [revenue.get((branch.pk, day), ZERO) for day in days]
        staff = [row for row in people if branch.pk in row["branch_ids"]]
        cards.append(
            {
                "id": branch.pk,
                "name": branch.name,
                "is_store": branch.kind == Branch.Kind.STORE,
                "own": branch.pk in own,
                "revenue": week[-1],
                "yesterday": week[-2],
                "week": week,
                "sales": now.get(branch.pk, {}).get("count", 0),
                "last_sale": now.get(branch.pk, {}).get("last"),
                "low_stock": low.get(branch.pk, 0),
                "orders": waiting.get(branch.pk, 0),
                "incoming": coming.get(branch.pk, 0),
                "staff": len(staff),
                "online": sum(row["online"] for row in staff),
            }
        )
    feed = _feed(ids, start)
    for row in feed:  # boshqa filial hujjati ochilmaydi, shuning uchun havolasi ham berilmaydi
        if row["branch"] is not None and row["branch"] not in own:
            row["path"] = ""
    return {
        "date": today,
        "days": days,
        "sees_all": user.has_grant(Perm.ACTIVITY_VIEW_ALL),
        "new_orders": active.filter(_unassigned(ids)).count(),
        "branches": cards,
        "people": people,
        "feed": feed,
    }
