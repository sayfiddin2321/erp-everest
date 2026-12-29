import hashlib
import secrets
from datetime import timedelta
from html import escape
from io import BytesIO

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from PIL import Image

from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.common.exceptions import Conflict
from apps.orders.selectors import listed_products, listed_variants

from . import client, runtime
from .initdata import STORE_MAX_AGE, TelegramUser, verify
from .models import ChannelPost, LinkCode, Notification, TelegramAccount

LINK_LIFETIME = timedelta(minutes=10)
INIT_DATA_HEADER = "X-Telegram-Init-Data"


def ensure_enabled() -> None:
    if not client.enabled():
        raise Conflict("Telegram bot hali ulanmagan: serverda bot tokeni kiritilmagan.")


def money(value) -> str:
    return f"{value:,.0f}".replace(",", " ") + " so'm"


# ---------- Hisoblar


def remember(person: TelegramUser) -> TelegramAccount:
    values = {"name": person.name, "username": person.username}
    if person.can_message:
        values["can_message"] = True
    account, _ = TelegramAccount.objects.update_or_create(telegram_id=person.id, defaults=values)
    return account


def customer(request) -> TelegramAccount | None:
    """So'rov Mini App'dan kelgan bo'lsa, mijoz hisobi. Soxta yoki eskirgani rad etiladi."""
    raw = request.headers.get(INIT_DATA_HEADER)
    return remember(verify(raw, STORE_MAX_AGE)) if raw else None


def staff(person: TelegramUser) -> User | None:
    return User.objects.filter(telegram__telegram_id=person.id, is_active=True).first()


# ---------- Xodim hisobini bog'lash


def _digest(code: str) -> str:
    return hashlib.sha256(code.encode()).hexdigest()


def create_link(user: User) -> str:
    ensure_enabled()
    code = secrets.token_urlsafe(24)
    LinkCode.objects.update_or_create(
        user=user,
        defaults={"digest": _digest(code), "expires_at": timezone.now() + LINK_LIFETIME},
    )
    return f"https://t.me/{runtime.bot_username()}?start={code}"


@transaction.atomic
def link(code: str, person: TelegramUser) -> User | None:
    """Kod bir marta ishlaydi. Telegram hisobi va xodim bir-biriga bittadan bog'lanadi."""
    row = (
        LinkCode.objects.select_for_update(of=("self",))
        .select_related("user")
        .filter(digest=_digest(code))
        .first()
    )
    if row is None:
        return None
    row.delete()
    if row.expires_at < timezone.now() or not row.user.is_active:
        return None
    account = remember(person)
    TelegramAccount.objects.filter(user=row.user).exclude(pk=account.pk).update(user=None)
    account.user = row.user
    account.can_message = True
    account.muted = []
    account.save()
    AuditLog.objects.create(
        actor=row.user,
        action="auth.telegram_link",
        object_type="user",
        object_id=str(row.user.pk),
        object_label=str(row.user),
        changes={"telegram": str(account)},
    )
    return row.user


def unlink(user: User) -> bool:
    LinkCode.objects.filter(user=user).delete()
    waiting = Notification.objects.filter(account__user=user, sent_at=None)
    waiting.filter(path__startswith="/erp").delete()  # ichki ma'lumot endi yuborilmasin
    return bool(TelegramAccount.objects.filter(user=user).update(user=None))


# ---------- Kanal


def _send_to_channel(method: str, **params) -> int:
    ensure_enabled()
    channel = runtime.channel()
    if not channel:
        raise Conflict("Kanal manzili kiritilmagan (ERP yoki Django Admin'da kiriting).")
    try:
        return client.call(method, chat_id=channel, parse_mode="HTML", **params)["message_id"]
    except client.TelegramError as error:
        raise Conflict(f"Telegram qabul qilmadi: {error}") from error


def _button(text: str, start: str = "") -> dict:
    return {"inline_keyboard": [[{"text": text, "url": client.app_link(start)}]]}


def _jpeg(image) -> bytes:
    with image.file.open() as source:
        picture = Image.open(source).convert("RGB")
    picture.thumbnail((1280, 1280))
    buffer = BytesIO()
    picture.save(buffer, "JPEG", quality=88)
    return buffer.getvalue()


def post_product(product_id: int, actor: User) -> ChannelPost:
    variants = listed_variants()
    product = listed_products(variants).filter(pk=product_id).first()
    if product is None:
        raise Conflict("Mahsulot onlayn do'konda ko'rinmaydi, shuning uchun joylab bo'lmaydi.")
    prices = set(variants.filter(product=product).values_list("amount", flat=True))
    price = money(product.amount) + (" dan" if len(prices) > 1 else "")
    text = f"<b>{escape(product.name)}</b>\n{price}"
    if product.description:
        about = product.description
        text += "\n\n" + escape(about if len(about) <= 400 else about[:400].rstrip() + "...")
    keyboard = _button("Buyurtma berish", f"p{product.pk}")
    image = product.images.first()
    if image:
        message_id = _send_to_channel(
            "sendPhoto", caption=text, reply_markup=keyboard, photo=_jpeg(image)
        )
    else:
        message_id = _send_to_channel("sendMessage", text=text, reply_markup=keyboard)
    return ChannelPost.objects.create(product=product, message_id=message_id, actor=actor)


def post_store(text: str, actor: User) -> tuple[ChannelPost, bool]:
    """Do'kon tugmasini joylab, qadab qo'yadi. Qadash huquqi bo'lmasa post baribir qoladi."""
    message_id = _send_to_channel(
        "sendMessage", text=escape(text), reply_markup=_button("Do'konni ochish")
    )
    post = ChannelPost.objects.create(message_id=message_id, actor=actor)
    try:
        client.call(
            "pinChatMessage",
            chat_id=runtime.channel(),
            message_id=message_id,
            disable_notification=True,
        )
    except client.TelegramError:
        return post, False
    return post, True


def webhook_secret() -> str:
    """Tokendan hosil qilinadi, alohida sozlama kerak emas."""
    return hashlib.sha256(f"webhook:{runtime.bot_token()}".encode()).hexdigest()


def setup_bot() -> dict:
    """Botni saytga ulaydi: webhook, Do'kon menyu tugmasi va 5 ta buyruq."""
    ensure_enabled()
    site = runtime.site_url()
    if not site.startswith("https://"):
        raise Conflict("Bot webhook va Mini App uchun sayt manzili https:// bilan boshlanishi kerak.")
    from . import bot

    try:
        client.call(
            "setWebhook",
            url=f"{site}/api/v1/telegram/webhook/",
            secret_token=webhook_secret(),
            allowed_updates=bot.UPDATES,
        )
        client.call(
            "setChatMenuButton",
            menu_button={"type": "web_app", "text": "Do'kon", "web_app": {"url": f"{site}/tg"}},
        )
        client.call(
            "setMyCommands",
            commands=[
                {"command": "start", "description": "Do'konni ochish"},
                {"command": "katalog", "description": "Mebellar katalogi"},
                {"command": "aksiyalar", "description": "Chegirma va aksiyalar"},
                {"command": "buyurtma", "description": "Buyurtmalar holati"},
                {"command": "aloqa", "description": "Manzil va telefon"},
            ],
        )
    except client.TelegramError as error:
        raise Conflict(f"Telegram xatosi: {error}") from error
    return status()


def status() -> dict:
    """Super Admin uchun: bot va kanal haqiqatan ishlayaptimi."""
    bot_name = runtime.bot_username()
    chan = runtime.channel()
    result = {
        "configured": client.enabled(),
        "bot": bot_name,
        "bot_error": "",
        "channel": chan,
        "channel_title": "",
        "channel_error": "",
        "app_link": client.app_link() if client.enabled() else "",
    }
    if not client.enabled():
        return result
    try:
        me = client.call("getMe")
        if me.get("username", "").lower() != bot_name.lower():
            result["bot_error"] = f"Token @{me.get('username')} botiga tegishli."
    except client.TelegramError as error:
        return {**result, "bot_error": str(error)}
    if result["channel"]:
        try:
            chat = client.call("getChat", chat_id=result["channel"])
            result["channel_title"] = chat.get("title", "")
            member = client.call("getChatMember", chat_id=result["channel"], user_id=me.get("id"))
            if member.get("status") != "administrator" or not member.get("can_post_messages"):
                result["channel_error"] = "Botni kanalga post joylay oladigan administrator qiling."
        except client.TelegramError as error:
            result["channel_error"] = str(error)
    return result
