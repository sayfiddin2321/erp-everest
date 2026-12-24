from datetime import timedelta

from celery import shared_task
from django.db import transaction
from django.utils import timezone

from . import client, notify
from .models import LinkCode, Notification

MAX_ATTEMPTS = 6
BATCH = 100


@shared_task(name="telegram.deliver")
def deliver():
    """Navbatdagi xabarlarni yuboradi. Har daqiqada ham ishlaydi: hech biri qolib ketmaydi."""
    if not client.enabled():
        return
    waiting = Notification.objects.filter(next_attempt_at__lte=timezone.now())
    for pk in list(waiting.values_list("pk", flat=True)[:BATCH]):
        with transaction.atomic():
            row = (
                Notification.objects.select_for_update(skip_locked=True, of=("self",))
                .select_related("account")
                .filter(pk=pk, next_attempt_at__lte=timezone.now())
                .first()
            )
            if row and not _send(row):
                return


def _send(row: Notification) -> bool:
    """False: Telegram hozircha qabul qilmayapti, qolganlari keyingi safarga."""
    account = row.account
    row.next_attempt_at = None
    keep_going = True
    if account.can_message:
        try:
            client.call(
                "sendMessage",
                chat_id=account.telegram_id,
                text=row.text,
                parse_mode="HTML",
                **client.app_button("Ochish", row.path),
            )
            row.sent_at = timezone.now()
        except client.TelegramError as error:
            row.attempts += 1
            if error.code == 403:  # mijoz botni bloklagan
                account.can_message = False
                account.save(update_fields=["can_message"])
            elif error.code != 400 and row.attempts < MAX_ATTEMPTS:
                delay = error.retry_after or 60 * 2**row.attempts
                row.next_attempt_at = timezone.now() + timedelta(seconds=delay)
                keep_going = False
    row.save()
    return keep_going


@shared_task(name="telegram.low_stock")
def low_stock():
    notify.safely(notify.low_stock)


@shared_task(name="telegram.daily_report")
def daily_report():
    notify.safely(notify.daily_report)


@shared_task(name="telegram.forget")
def forget():
    now = timezone.now()
    LinkCode.objects.filter(expires_at__lt=now).delete()
    Notification.objects.filter(created_at__lt=now - timedelta(days=30)).delete()
