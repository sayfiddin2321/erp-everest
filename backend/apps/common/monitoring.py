"""Tizim holati. Bitta ro'yxat uch joyda ishlaydi: tashqi kuzatuvchi, ERP sahifasi, Telegram."""

import logging
import shutil
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import timedelta
from html import escape
from pathlib import Path

from django.conf import settings
from django.core.cache import cache
from django.db import connection
from django.utils import timezone

logger = logging.getLogger(__name__)

HEARTBEAT = "monitoring:heartbeat"
FAILING = "monitoring:failing"
ERRORS = "monitoring:errors"
MIN_FREE_PERCENT = 10
MAX_BACKUP_HOURS = 26
MAX_ERRORS = 5


@dataclass(frozen=True)
class Check:
    code: str
    label: str
    ok: bool
    detail: str


def _database() -> tuple[bool, str]:
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_database_size(current_database())")
        size = cursor.fetchone()[0]
    return True, f"Hajmi {size / 1024**2:,.0f} MB".replace(",", " ")


def _cache() -> tuple[bool, str]:
    cache.set("monitoring:ping", 1, 10)
    return cache.get("monitoring:ping") == 1, "Javob beryapti"


def _jobs() -> tuple[bool, str]:
    """Rejali vazifalar: Telegram xabarlari, tozalash. Belgi har daqiqada yangilanadi."""
    seen = cache.get(HEARTBEAT)
    if seen is None:
        return False, "Ishlamayapti"
    minutes = int((time.time() - seen) / 60)
    return minutes < 5, "Ishlayapti" if minutes < 5 else f"{minutes} daqiqadan beri to'xtagan"


def _disk() -> tuple[bool, str]:
    usage = shutil.disk_usage(settings.BASE_DIR)
    free = usage.free * 100 / usage.total
    return free >= MIN_FREE_PERCENT, f"Bo'sh joy {free:.0f}%, {usage.free / 1024**3:.0f} GB"


def _backup() -> tuple[bool, str]:
    path = Path(settings.BACKUP_STATUS_FILE)
    if not path.exists():
        return False, "Hali olinmagan"
    hours = (time.time() - int(path.read_text().strip())) / 3600
    return hours <= MAX_BACKUP_HOURS, f"Oxirgisi {hours:.0f} soat oldin olingan"


def _errors() -> tuple[bool, str]:
    count = errors_last_hour()
    return count <= MAX_ERRORS, f"Oxirgi soatda {count} ta" if count else "Oxirgi soatda yo'q"


def _telegram() -> tuple[bool, str]:
    from apps.telegram import client
    from apps.telegram.models import Notification

    if not client.enabled():
        return True, "Ulanmagan"
    limit = timezone.now() - timedelta(minutes=30)
    late = Notification.objects.filter(next_attempt_at__isnull=False, created_at__lt=limit).count()
    return late == 0, f"{late} ta xabar kechikmoqda" if late else "Xabarlar vaqtida ketmoqda"


def _checks() -> list[tuple[str, str, Callable[[], tuple[bool, str]]]]:
    found = [
        ("database", "Ma'lumotlar bazasi", _database),
        ("cache", "Redis", _cache),
        ("disk", "Disk", _disk),
        ("errors", "Server xatolari", _errors),
        ("telegram", "Telegram", _telegram),
    ]
    if settings.REDIS_URL:  # lokalda alohida vazifalar jarayoni yo'q
        found.insert(2, ("jobs", "Rejali vazifalar", _jobs))
    if settings.BACKUP_STATUS_FILE:
        found.insert(-2, ("backup", "Zaxira nusxa", _backup))
    return found


def run() -> list[Check]:
    result = []
    for code, label, check in _checks():
        try:
            ok, detail = check()
        except Exception:
            logger.exception("Tekshiruv ishlamadi: %s", code)
            ok, detail = False, "Javob bermayapti"
        result.append(Check(code, label, ok, detail))
    return result


# ---------- Xatolar hisobi


def _slot() -> int:
    return int(time.time() // 600)


def count_error() -> None:
    """Redis ishlamasa ham xatoni yozish yangi xato chiqarmaydi."""
    try:
        key = f"{ERRORS}:{_slot()}"
        cache.add(key, 0, 2 * 3600)
        cache.incr(key)
    except Exception:  # noqa: S110
        pass


def errors_last_hour() -> int:
    keys = [f"{ERRORS}:{_slot() - back}" for back in range(6)]
    return sum(cache.get_many(keys).values())


# ---------- Ogohlantirish


def watch() -> None:
    """Holat o'zgarganda bir marta xabar beradi: har daqiqada takrorlanmaydi."""
    cache.set(HEARTBEAT, time.time(), None)
    checks = run()
    before = set(cache.get(FAILING) or [])
    now = {check.code for check in checks if not check.ok}
    if now == before:
        return
    cache.set(FAILING, sorted(now), None)
    lines = [
        f"{'⚠️' if not check.ok else '✅'} {check.label}: {escape(check.detail)}"
        for check in checks
        if check.code in now ^ before
    ]
    if now - before:
        logger.error("Tizim holati yomonlashdi: %s", ", ".join(sorted(now - before)))
    from apps.telegram import notify

    notify.safely(notify.system_alert, "<b>Tizim holati</b>\n" + "\n".join(lines))
