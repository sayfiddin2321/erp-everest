"""Kimga, qachon va nima yozilishi. Har xabar oluvchining ERP'dagi huquqlariga bo'ysunadi."""

import logging
from collections.abc import Callable
from html import escape

from django.db import transaction
from django.utils import timezone

from apps.accounts.catalog import Perm
from apps.accounts.models import User
from apps.finance.selectors import profit, total_of
from apps.inventory.models import PurchaseReceipt, WriteOff
from apps.inventory.selectors import stock_overview
from apps.orders.models import Order
from apps.orders.selectors import visible as visible_orders
from apps.sales.models import Sale
from apps.transfers.access import allowed_now
from apps.transfers.models import StockTransfer

from . import client
from .models import Kind, Notification, TelegramAccount
from .services import money

logger = logging.getLogger(__name__)

# Shu turdagi xabarni umuman olishi mumkin bo'lganlar. Aniq hujjatga huquq alohida tekshiriladi.
ELIGIBLE: dict[str, Callable[[User], bool]] = {
    Kind.ORDER: lambda user: user.has_grant(Perm.ORDER_VIEW) or user.has_grant(Perm.ORDER_MANAGE),
    Kind.APPROVAL: lambda user: (
        user.is_super_admin
        or user.has_grant(Perm.TRANSFER_APPROVE)
        or user.has_grant(Perm.SALE_DISCOUNT)
    ),
    Kind.TRANSFER: lambda user: user.has_grant(Perm.TRANSFER_REQUEST),
    Kind.SALE: lambda user: user.has_grant(Perm.REPORT_VIEW),
    Kind.STOCK: lambda user: user.has_grant(Perm.REPORT_VIEW),
    Kind.LOW_STOCK: lambda user: user.has_grant(Perm.STOCK_VIEW),
    Kind.REPORT: lambda user: user.has_grant(Perm.REPORT_VIEW),
}


def _queue(rows: list[Notification]) -> None:
    from .tasks import deliver

    if rows:
        Notification.objects.bulk_create(rows)
        transaction.on_commit(deliver.delay, robust=True)


def staff_accounts(kind: str, actor_id: int | None = None):
    accounts = TelegramAccount.objects.filter(user__is_active=True, can_message=True)
    for account in accounts.exclude(user=actor_id).select_related("user"):
        if kind not in account.muted and ELIGIBLE[kind](account.user):
            yield account


def to_staff(
    kind: str, text: str, path: str, allowed: Callable[[User], bool], actor_id: int | None = None
) -> None:
    _queue(
        [
            Notification(account=account, text=text, path=path)
            for account in staff_accounts(kind, actor_id)
            if allowed(account.user)
        ]
    )


def safely(handler: Callable, *args) -> None:
    """Xabardagi xato asosiy amalni (sotuv, buyurtma) hech qachon to'xtatmaydi."""
    if not client.enabled():
        return
    try:
        with transaction.atomic():
            handler(*args)
    except Exception:
        logger.exception("Telegram xabari tayyorlanmadi")


def _works_at(warehouse_id: int) -> Callable[[User], bool]:
    return lambda user: user.accessible_warehouses().filter(pk=warehouse_id).exists()


# ---------- Onlayn buyurtma

CUSTOMER_TEXTS = {
    Order.Status.CONFIRMED: "tasdiqlandi",
    Order.Status.PROCESSING: "tayyorlanmoqda",
    Order.Status.READY: "tayyor",
    Order.Status.DELIVERING: "yo'lga chiqdi",
    Order.Status.DELIVERED: "topshirildi",
    Order.Status.CANCELLED: "bekor qilindi",
    Order.Status.RETURNED: "qaytarildi",
}


def on_order_event(event) -> None:
    order = event.order
    if event.status == Order.Status.NEW:
        to_staff(
            Kind.ORDER,
            f"<b>Yangi buyurtma {order.number}</b>\n{escape(order.name)}, {money(order.total)}\n"
            f"{order.get_delivery_method_display()}",
            f"/erp/orders/{order.pk}",
            lambda user: visible_orders(user).filter(pk=order.pk).exists(),
        )
    elif order.telegram and order.telegram.can_message and event.status in CUSTOMER_TEXTS:
        text = f"Buyurtmangiz {order.number} <b>{CUSTOMER_TEXTS[event.status]}</b>."
        if event.status == Order.Status.CONFIRMED:
            text += f"\nJami: {money(order.total)}"
        _queue([Notification(account=order.telegram, text=text, path="/buyurtma/holat")])


# ---------- ERP hujjatlari (audit yozuvidan)


def on_audit(log) -> None:
    name, _, event = log.action.partition(".")
    handler = {
        "transfer": _transfer,
        "sale": _sale,
        "order": _order,
        "purchase": _purchase,
        "writeoff": _writeoff,
    }.get(name)
    if handler:
        handler(event, log.object_id, log.actor_id)


def _transfer(event: str, pk: str, actor_id: int) -> None:
    # Keyingi qadamni bajara oladiganlar: ro'yxatdagi tugmalar bilan bir xil qoida.
    step, kind, title = {
        "submit": ("approve", Kind.APPROVAL, "Ko'chirish tasdiq kutmoqda"),
        "approve": ("send", Kind.TRANSFER, "Ko'chirish tasdiqlandi, jo'natish kerak"),
        "reject": ("", Kind.TRANSFER, "Ko'chirish rad etildi"),
        "send": ("receive", Kind.TRANSFER, "Mahsulot yo'lda, qabul qilish kerak"),
        "receive": ("resolve", Kind.APPROVAL, "Ko'chirishda farq chiqdi"),
    }.get(event, (None, None, None))
    if title is None:
        return
    transfer = StockTransfer.objects.select_related("source__branch", "destination__branch").get(
        pk=pk
    )

    def allowed(user: User) -> bool:
        if event in ("approve", "reject") and transfer.created_by_id == user.pk:
            return True
        own = set(user.accessible_warehouses().values_list("pk", flat=True))
        return step in allowed_now(user, transfer, own)

    text = (
        f"<b>{title}: {transfer.number}</b>\n"
        f"{escape(str(transfer.source))} → {escape(str(transfer.destination))}"
    )
    to_staff(kind, text, f"/erp/transfers/{pk}", allowed, actor_id)


def _sale(event: str, pk: str, actor_id: int) -> None:
    sale = Sale.objects.select_related("warehouse__branch").get(pk=pk)
    path = f"/erp/sales/{pk}"
    place = escape(str(sale.warehouse))
    if event == "create" and sale.status == Sale.Status.PENDING:
        text = (
            f"<b>Chegirma tasdiq kutmoqda: {sale.number}</b>\n{place}\n"
            f"Jami {money(sale.total)}, chegirma {money(sale.discount)}"
        )
        to_staff(Kind.APPROVAL, text, path, lambda user: user.is_super_admin, actor_id)
    elif event in ("approve", "reject"):
        result = "tasdiqlandi" if event == "approve" else "rad etildi"
        text = f"<b>Chegirma {result}: {sale.number}</b>\nJami {money(sale.total)}"
        to_staff(Kind.APPROVAL, text, path, lambda user: user.pk == sale.created_by_id, actor_id)
    elif event == "return" or (
        event in ("create", "complete") and sale.status == Sale.Status.COMPLETED
    ):
        title = "Qaytarish, jami qaytarilgan" if event == "return" else "Sotuv"
        amount = sale.returned_total if event == "return" else sale.total
        text = f"<b>{title}: {sale.number}</b>\n{place}\n{money(amount)}"
        to_staff(Kind.SALE, text, path, _works_at(sale.warehouse_id), actor_id)


def _order(event: str, pk: str, actor_id: int) -> None:
    if event == "complete":
        _sale("complete", str(Order.objects.get(pk=pk).sale_id), actor_id)


def _document(model, title: str, path: str, event: str, pk: str, actor_id: int) -> None:
    if event == "confirm":
        document = model.objects.select_related("warehouse__branch").get(pk=pk)
        text = f"<b>{title}: {document.number}</b>\n{escape(str(document.warehouse))}"
        allowed = _works_at(document.warehouse_id)
        to_staff(Kind.STOCK, text, f"/erp/{path}/{pk}", allowed, actor_id)


def _purchase(*args) -> None:
    _document(PurchaseReceipt, "Kirim tasdiqlandi", "purchases", *args)


def _writeoff(*args) -> None:
    _document(WriteOff, "Chiqim tasdiqlandi", "writeoffs", *args)


# ---------- Kunlik xabarlar


def low_stock() -> None:
    rows = []
    for account in staff_accounts(Kind.LOW_STOCK):
        own = account.user.accessible_warehouses()
        found = list(stock_overview(account.user, own).filter(is_low=True)[:11])
        if found:
            lines = [f"{escape(v.display_name)}: {v.available} dona" for v in found[:10]]
            if len(found) > 10:
                lines.append("va boshqalar")
            text = "<b>Kam qolgan mahsulotlar</b>\n" + "\n".join(lines)
            rows.append(Notification(account=account, text=text, path="/erp/inventory?state=low"))
    _queue(rows)


def system_alert(text: str) -> None:
    """Texnik ogohlantirish o'chirib qo'yilmaydi va faqat Super Admin'ga boradi."""
    accounts = TelegramAccount.objects.filter(
        user__is_active=True, user__role=User.Role.SUPER_ADMIN, can_message=True
    )
    _queue([Notification(account=item, text=text, path="/erp/system") for item in accounts])


def daily_report() -> None:
    day = timezone.localdate()
    rows = []
    for account in staff_accounts(Kind.REPORT):
        user = account.user
        branches = profit(user.accessible_branches(), day, day)
        total = total_of(branches)
        lines = [
            f"<b>Kunlik hisobot, {day:%d.%m.%Y}</b>",
            f"Sotuvlar: {total['sales']} ta",
            f"Tushum: {money(total['revenue'])}",
        ]
        if user.has_grant(Perm.COST_VIEW):
            lines.append(f"Yalpi foyda: {money(total['gross_profit'])}")
            lines.append(f"Xarajatlar: {money(total['expenses'])}")
            lines.append(f"Sof foyda: {money(total['net_profit'])}")
        active = [row for row in branches if row["revenue"]]
        if len(active) > 1:
            lines += ["", *(f"{escape(r['branch_name'])}: {money(r['revenue'])}" for r in active)]
        rows.append(Notification(account=account, text="\n".join(lines), path="/erp/dashboard"))
    _queue(rows)
