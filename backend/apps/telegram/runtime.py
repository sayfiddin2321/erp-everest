"""Telegram sozlamalarini o'qish: avval bazadan (Admin/ERP), bo'sh bo'lsa `.env` dan."""

from django.conf import settings
from django.db.utils import OperationalError, ProgrammingError


def _db_row():
    from .models import TelegramSettings

    try:
        return TelegramSettings.objects.filter(pk=1).first()
    except (OperationalError, ProgrammingError):
        return None


def bot_token() -> str:
    row = _db_row()
    if row and row.bot_token.strip():
        return row.bot_token.strip()
    return (settings.TELEGRAM_BOT_TOKEN or "").strip()


def bot_username() -> str:
    row = _db_row()
    if row and row.bot_username.strip():
        return row.bot_username.strip().lstrip("@")
    return (settings.TELEGRAM_BOT_USERNAME or "").strip().lstrip("@")


def app_name() -> str:
    row = _db_row()
    if row and row.app_name.strip():
        return row.app_name.strip()
    return (settings.TELEGRAM_APP_NAME or "").strip()


def channel() -> str:
    row = _db_row()
    if row and row.channel.strip():
        return row.channel.strip()
    return (settings.TELEGRAM_CHANNEL or "").strip()


def site_url() -> str:
    row = _db_row()
    if row and row.site_url.strip():
        return row.site_url.strip().rstrip("/")
    return (settings.SITE_URL or "").strip().rstrip("/")


def mask_token(token: str) -> str:
    if not token:
        return ""
    if len(token) <= 12:
        return "*" * len(token)
    return f"{token[:6]}...{token[-4:]}"
