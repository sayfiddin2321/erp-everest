"""Botga kelgan yangiliklar. Webhook ham, lokal polling ham shu funksiyani chaqiradi."""

import logging
from html import escape

from . import client, services
from .initdata import TelegramUser
from .models import TelegramAccount

logger = logging.getLogger(__name__)
UPDATES = ["message", "my_chat_member"]


def handle(update: dict) -> None:
    try:
        if "message" in update:
            _message(update["message"])
        elif "my_chat_member" in update:
            _membership(update["my_chat_member"])
    except Exception:
        # Xato qaytarilsa Telegram o'sha yangilikni qayta-qayta yuboraveradi.
        logger.exception("Telegram yangiligi qayta ishlanmadi")


def _person(data: dict) -> TelegramUser:
    names = (data.get("first_name", ""), data.get("last_name", ""))
    return TelegramUser(
        id=data["id"],
        name=" ".join(filter(None, names))[:130],
        username=data.get("username", "")[:64],
        can_message=True,
    )


def _message(message: dict) -> None:
    sender = message.get("from")
    if message["chat"]["type"] != "private" or not sender or "text" not in message:
        return
    person = _person(sender)
    command, _, code = message["text"].partition(" ")
    user = services.staff(person)
    if command == "/start" and code:
        user = services.link(code.strip(), person)
        if user is None:
            _reply(person, "Havola eskirgan yoki ishlatilgan. ERP'dagi profildan yangisini oling.")
            return
        text = f"Hisob ulandi: <b>{escape(user.display_name)}</b>. Xabarlar shu yerga keladi."
        _reply(person, text, "ERP'ni ochish", "/erp/dashboard")
    elif user:
        _reply(person, "ERP va do'kon shu ilovada.", "ERP'ni ochish", "/erp/dashboard")
    else:
        TelegramAccount.objects.filter(telegram_id=person.id).update(can_message=True)
        _reply(person, "Assalomu alaykum! Mebel tanlash uchun do'konni oching.", "Do'konni ochish")


def _reply(person: TelegramUser, text: str, button: str = "", path: str = "") -> None:
    keyboard = client.app_button(button, path) if button else {}
    client.call("sendMessage", chat_id=person.id, text=text, parse_mode="HTML", **keyboard)


def _membership(change: dict) -> None:
    if change["chat"]["type"] == "private":
        allowed = change["new_chat_member"]["status"] != "kicked"
        TelegramAccount.objects.filter(telegram_id=change["chat"]["id"]).update(can_message=allowed)
