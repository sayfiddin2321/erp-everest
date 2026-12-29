"""Botga kelgan yangiliklar. Webhook ham, lokal polling ham shu funksiyani chaqiradi."""

import logging
from html import escape

from apps.orders.models import StoreSettings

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


def _contact_text() -> str:
    store = StoreSettings.load()
    lines = ["<b>Everest Mebel — Aloqa</b>"]
    if store.phone:
        lines.append(f"Telefon: <b>{escape(store.phone)}</b>")
    if store.address:
        lines.append(f"Manzil: {escape(store.address)}")
    if store.work_hours:
        lines.append(f"Ish vaqti: {escape(store.work_hours)}")
    if len(lines) == 1:
        lines.append("Biz bilan bog'lanish uchun do'kon ilovasini oching.")
    return "\n".join(lines)


def _message(message: dict) -> None:
    sender = message.get("from")
    if message["chat"]["type"] != "private" or not sender or "text" not in message:
        return
    person = _person(sender)
    raw = message["text"].strip()
    command, _, code = raw.partition(" ")
    cmd = command.split("@", 1)[0].lower()
    user = services.staff(person)

    if cmd == "/start" and code:
        user = services.link(code.strip(), person)
        if user is None:
            _reply(person, "Havola eskirgan yoki ishlatilgan. ERP'dagi profildan yangisini oling.")
            return
        text = f"Hisob ulandi: <b>{escape(user.display_name)}</b>. Xabarlar shu yerga keladi."
        _reply_menu(person, text, staff=True)
        return

    if cmd in {"/aloqa"} or "aloqa" in raw.lower():
        _reply(person, _contact_text(), "Aloqa sahifasi", "/aloqa")
        return

    if cmd in {"/katalog"} or "katalog" in raw.lower():
        _reply(person, "Mebellar katalogini ko'rish uchun tugmani bosing:", "🛍 Katalogni ochish", "/katalog")
        return

    if cmd in {"/aksiyalar"} or "aksiya" in raw.lower():
        _reply(person, "Amaldagi chegirma va aksiyalar:", "🔥 Aksiyalarni ko'rish", "/aksiyalar")
        return

    if cmd in {"/buyurtma", "/buyurtmalar"} or "buyurtma" in raw.lower():
        if user:
            _reply(person, "Onlayn buyurtmalar ro'yxati:", "📦 Buyurtmalarni ochish", "/erp/orders")
        else:
            _reply(person, "Buyurtmalaringiz holatini tekshiring:", "📦 Buyurtmalarim", "/buyurtma/holat")
        return

    if user:
        _reply_menu(
            person,
            "ERP va do'kon shu ilovada. Pastdagi tugmalardan kerakli bo'limni oching.",
            staff=True,
        )
    else:
        TelegramAccount.objects.filter(telegram_id=person.id).update(can_message=True)
        _reply_menu(
            person,
            "Assalomu alaykum! <b>Everest Mebel</b> botiga xush kelibsiz.\nMebel tanlash uchun pastdagi <b>Katalog</b> tugmasini bosing.",
            staff=False,
        )


def _reply(person: TelegramUser, text: str, button: str = "", path: str = "") -> None:
    keyboard = client.app_button(button, path) if button else {}
    client.call("sendMessage", chat_id=person.id, text=text, parse_mode="HTML", **keyboard)


def _reply_menu(person: TelegramUser, text: str, *, staff: bool) -> None:
    keyboard = client.menu_keyboard(staff=staff)
    client.call("sendMessage", chat_id=person.id, text=text, parse_mode="HTML", **keyboard)


def _membership(change: dict) -> None:
    if change["chat"]["type"] == "private":
        allowed = change["new_chat_member"]["status"] != "kicked"
        TelegramAccount.objects.filter(telegram_id=change["chat"]["id"]).update(can_message=allowed)
