"""Telegram Bot API. Token faqat shu yerda ishlatiladi, log va xato matniga tushmaydi."""

import json
import urllib.error
import urllib.request
from urllib.parse import quote
from uuid import uuid4

from django.conf import settings


class TelegramError(Exception):
    def __init__(self, message: str, code: int = 0, retry_after: int = 0):
        super().__init__(message)
        self.code = code
        self.retry_after = retry_after


def enabled() -> bool:
    return bool(settings.TELEGRAM_BOT_TOKEN and settings.TELEGRAM_BOT_USERNAME)


def _multipart(fields: dict, name: str, content: bytes) -> tuple[bytes, str]:
    boundary = uuid4().hex
    parts = [
        f'--{boundary}\r\nContent-Disposition: form-data; name="{key}"\r\n\r\n'
        f"{value if isinstance(value, str) else json.dumps(value)}\r\n".encode()
        for key, value in fields.items()
    ]
    parts.append(
        f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"; filename="{name}.jpg"\r\n'
        "Content-Type: image/jpeg\r\n\r\n".encode()
        + content
        + f"\r\n--{boundary}--\r\n".encode()
    )
    return b"".join(parts), f"multipart/form-data; boundary={boundary}"


def _request(method: str, body: bytes, content_type: str, timeout: int) -> dict:
    request = urllib.request.Request(
        f"https://api.telegram.org/bot{settings.TELEGRAM_BOT_TOKEN}/{method}",
        body,
        {"Content-Type": content_type},
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        return json.load(error)


def call(method: str, *, photo: bytes | None = None, timeout: int = 10, wait: int = 0, **params):
    if wait:  # long polling: Telegram javobni shuncha soniya ushlab turadi
        params["timeout"], timeout = wait, wait + 10
    if photo is None:
        body, content_type = json.dumps(params).encode(), "application/json"
    else:
        body, content_type = _multipart(params, "photo", photo)
    try:
        answer = _request(method, body, content_type, timeout)
    except (OSError, ValueError):
        raise TelegramError("Telegram bilan aloqa yo'q.") from None
    if not answer.get("ok"):
        raise TelegramError(
            answer.get("description", "Noma'lum xato"),
            answer.get("error_code", 0),
            answer.get("parameters", {}).get("retry_after", 0),
        )
    return answer["result"]


def app_link(start: str = "") -> str:
    """Kanal postidagi havola: Telegram u yerda `web_app` tugmasini qo'llamaydi."""
    app = f"/{settings.TELEGRAM_APP_NAME}" if settings.TELEGRAM_APP_NAME else ""
    return f"https://t.me/{settings.TELEGRAM_BOT_USERNAME}{app}?startapp{start and f'={start}'}"


def app_url(path: str = "") -> str:
    return f"{settings.SITE_URL}/tg{path and f'?to={quote(path)}'}"


def app_button(text: str, path: str = "") -> dict:
    """Shaxsiy chatdagi tugma. Telegram faqat HTTPS manzilni qabul qiladi."""
    if not settings.SITE_URL.startswith("https://"):
        return {}
    return {"reply_markup": {"inline_keyboard": [[{"text": text, "web_app": {"url": app_url(path)}}]]}}


def menu_keyboard(staff: bool = False) -> dict:
    """Kiritish qatori yonidagi 4 ta to'rtburchak (Reply Keyboard) tugmalari."""
    https = settings.SITE_URL.startswith("https://")

    def btn(text: str, path: str = "") -> dict:
        if path and https:
            return {"text": text, "web_app": {"url": app_url(path)}}
        return {"text": text}

    if staff:
        rows = [
            [btn("📊 ERP Panel", "/erp/dashboard"), btn("🛍 Katalog", "/katalog")],
            [btn("📦 Buyurtmalar", "/erp/orders"), btn("📞 Aloqa")],
        ]
    else:
        rows = [
            [btn("🛍 Katalog", "/katalog"), btn("🔥 Aksiyalar", "/aksiyalar")],
            [btn("📦 Buyurtmalarim", "/buyurtma/holat"), btn("📞 Aloqa")],
        ]
    return {
        "reply_markup": {
            "keyboard": rows,
            "resize_keyboard": True,
            "is_persistent": True,
        }
    }
