import json
import time
from datetime import timedelta
from io import BytesIO
from urllib.parse import urlencode

import pytest
from django.core.files.base import ContentFile
from django.core.management import CommandError, call_command
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.orders import services as orders
from apps.orders.models import Order
from apps.telegram import client, notify, services, tasks
from apps.telegram.initdata import signature
from apps.telegram.models import ChannelPost, LinkCode, Notification, TelegramAccount
from apps.telegram.views import webhook_secret
from apps.transfers.models import StockTransfer

from .test_orders import body, place, stocked  # noqa: F401
from .test_sales import desk, post  # noqa: F401
from .test_transfers import central, keeper, make_transfer, shop  # noqa: F401

LOGIN = "/api/v1/auth/telegram/"
LINK = "/api/v1/telegram/link/"
WEBHOOK = "/api/v1/telegram/webhook/"
CHANNEL = "/api/v1/telegram/channel/"
MY_ORDERS = "/api/v1/store/telegram/orders/"
TOKEN = "1234567:SINOV-tokeni"


class FakeTelegram:
    def __init__(self):
        self.calls = []
        self.errors = {}

    def __call__(self, method, body, content_type, timeout):
        is_json = content_type == "application/json"
        self.calls.append((method, json.loads(body) if is_json else body))
        if method in self.errors:
            code, text = self.errors[method]
            return {"ok": False, "error_code": code, "description": text}
        return {"ok": True, "result": {"message_id": len(self.calls)}}

    def sent(self, chat_id=None):
        return [
            params
            for method, params in self.calls
            if method == "sendMessage" and chat_id in (None, params["chat_id"])
        ]


@pytest.fixture
def telegram(db, settings, monkeypatch):
    settings.TELEGRAM_BOT_TOKEN = TOKEN
    settings.TELEGRAM_BOT_USERNAME = "everest_sinov_bot"
    settings.TELEGRAM_APP_NAME = "dokon"
    settings.TELEGRAM_CHANNEL = "@everest_sinov"
    settings.SITE_URL = "https://mebel.test"
    fake = FakeTelegram()
    monkeypatch.setattr(client, "_request", fake)
    return fake


def init_data(telegram_id=500, age=0, token=TOKEN, **user):
    fields = {
        "auth_date": str(int(time.time()) - age),
        "query_id": "AAE",
        "user": json.dumps({"id": telegram_id, "first_name": "Aziza & Co", **user}),
    }
    return urlencode({**fields, "hash": signature(fields, token)})


def enter(raw):
    return APIClient().post(LOGIN, {"init_data": raw}, format="json")


def mini_app(**kwargs):
    return APIClient(headers={"X-Telegram-Init-Data": init_data(**kwargs)})


def update(data, secret=None):
    return APIClient().post(
        WEBHOOK,
        data,
        format="json",
        headers={"X-Telegram-Bot-Api-Secret-Token": secret or webhook_secret()},
    )


def message(text, telegram_id=500, chat="private"):
    sender = {"id": telegram_id, "first_name": "Sardor", "is_bot": False}
    chat = {"id": telegram_id, "type": chat}
    return {"update_id": 1, "message": {"from": sender, "chat": chat, "text": text}}


def connect(user, telegram_id):
    return TelegramAccount.objects.create(telegram_id=telegram_id, user=user, can_message=True)


# ---------- Mini App kirish


def test_forged_or_expired_init_data_is_rejected(telegram, employee):
    connect(employee, 500)
    good = init_data()
    bad = {
        "boshqa token": init_data(token="7:boshqa"),
        "o'zgartirilgan": good.replace("Aziza", "Karim"),
        "boshqa ID": good.replace("500", "501"),
        "eskirgan": init_data(age=2 * 60 * 60),
        "kelajakdan": init_data(age=-3600),
        "imzosiz": good.split("&hash=")[0],
        "takroriy maydon": good + "&user=%7B%22id%22%3A1%7D",
        "bo'sh emas, lekin ma'nosiz": "salom",
        "ASCII bo'lmagan imzo": good.split("&hash=")[0] + "&hash=%D1%8F",
    }
    for name, raw in bad.items():
        answer = enter(raw)
        assert answer.status_code == 401, name
        assert answer.data["error"]["code"] == "telegram_invalid"
        assert "access" not in answer.data and not answer.cookies
    assert enter(good).data["mode"] == "erp"


def test_customer_gets_store_only(telegram, employee):
    answer = enter(init_data(telegram_id=777))
    assert answer.status_code == 200 and answer.data == {"mode": "store"}
    assert not answer.cookies
    guest = mini_app(telegram_id=777)
    for path in ("orders/", "sales/", "inventory/stock/", "auth/me/", "telegram/link/", "audit/"):
        assert guest.get(f"/api/v1/{path}").status_code == 401, path


def test_linked_employee_enters_with_own_permissions(telegram, employee):
    connect(employee, 500)
    answer = enter(init_data())
    assert answer.data["user"]["username"] == "sotuvchi"
    staff = APIClient(headers={"Authorization": f"Bearer {answer.data['access']}"})
    assert staff.get("/api/v1/auth/me/").status_code == 200
    assert staff.get("/api/v1/users/").status_code == 403
    assert AuditLog.objects.get(action="auth.login").changes == {"via": "telegram"}


def test_blocked_employee_loses_erp(telegram, employee, admin, as_user):
    connect(employee, 500)
    access = enter(init_data()).data["access"]
    boss = as_user(admin)
    path = f"/api/v1/users/{employee.pk}/"
    assert boss.patch(path, {"is_active": False}, format="json").status_code == 200
    assert enter(init_data()).data == {"mode": "store"}
    staff = APIClient(headers={"Authorization": f"Bearer {access}"})
    assert staff.get("/api/v1/auth/me/").status_code == 401
    # Qayta faollashtirilganda ham eski Telegram o'z-o'zidan kirmaydi.
    boss.patch(path, {"is_active": True}, format="json")
    assert enter(init_data()).data == {"mode": "store"}


def test_nothing_works_without_token(employee, as_user, admin):
    assert enter(init_data(token="")).status_code == 401
    assert update(message("/start")).status_code == 403
    assert as_user(employee).get(LINK).data["configured"] is False
    assert as_user(employee).post(LINK).status_code == 409
    assert as_user(admin).get(f"{CHANNEL}status/").data["configured"] is False
    with pytest.raises(CommandError):
        call_command("telegram_setup")
    tasks.daily_report()
    tasks.deliver()
    assert not Notification.objects.exists()


# ---------- Hisobni bog'lash


def test_link_works_once(telegram, employee, as_user):
    url = as_user(employee).post(LINK).data["url"]
    code = url.partition("?start=")[2]
    assert url.startswith("https://t.me/everest_sinov_bot?start=") and len(code) <= 64
    assert code not in LinkCode.objects.get().digest
    assert update(message(f"/start {code}")).status_code == 200
    assert employee.telegram.telegram_id == 500
    assert "ulandi" in telegram.sent(500)[-1]["text"]
    # O'sha havola boshqa odamda ishlamaydi.
    update(message(f"/start {code}", telegram_id=666))
    assert "eskirgan" in telegram.sent(666)[-1]["text"]
    assert not TelegramAccount.objects.filter(telegram_id=666).exists()
    assert AuditLog.objects.get(action="auth.telegram_link").actor == employee


def test_expired_and_replaced_links_fail(telegram, employee, as_user):
    seller = as_user(employee)
    first = seller.post(LINK).data["url"].partition("?start=")[2]
    second = seller.post(LINK).data["url"].partition("?start=")[2]
    update(message(f"/start {first}"))
    assert not TelegramAccount.objects.exists()
    LinkCode.objects.update(expires_at=timezone.now() - timedelta(seconds=1))
    update(message(f"/start {second}"))
    assert not TelegramAccount.objects.exists()


def test_new_phone_replaces_old_one(telegram, employee, as_user):
    connect(employee, 400)
    code = as_user(employee).post(LINK).data["url"].partition("?start=")[2]
    update(message(f"/start {code}"))
    assert enter(init_data(telegram_id=400)).data == {"mode": "store"}
    assert enter(init_data(telegram_id=500)).data["mode"] == "erp"


def test_unlink_closes_everything(telegram, employee, as_user):
    account = connect(employee, 500)
    Notification.objects.create(account=account, text="ichki", path="/erp/sales/1")
    session = enter(init_data())
    phone = APIClient()
    phone.cookies = session.cookies
    answer = as_user(employee).delete(LINK)
    assert answer.status_code == 200 and answer.data["access"]
    assert enter(init_data()).data == {"mode": "store"}
    assert phone.post("/api/v1/auth/refresh/").status_code == 401
    assert not Notification.objects.exists()


def test_webhook_needs_secret_and_survives_garbage(telegram, employee, as_user):
    code = as_user(employee).post(LINK).data["url"].partition("?start=")[2]
    assert update(message(f"/start {code}"), secret="soxta").status_code == 403
    assert not TelegramAccount.objects.exists()
    for data in ({}, {"message": {}}, {"my_chat_member": None}, message("/start", chat="group")):
        assert update(data).status_code == 200
    assert not telegram.sent()
    telegram.errors["sendMessage"] = (500, "xato")
    assert update(message("/start")).status_code == 200


# ---------- Mijoz


def test_telegram_order(telegram, stocked):  # noqa: F811
    path = "/api/v1/store/orders/"
    assert post(mini_app(token="7:soxta"), path, body(stocked)).status_code == 401
    assert not Order.objects.exists()
    assert post(mini_app(), path, body(stocked)).status_code == 201
    assert post(APIClient(), path, body(stocked, phone="901112244")).status_code == 201
    site, telegram_order = Order.objects.order_by("-id")
    assert (telegram_order.source, site.source) == ("telegram", "site")
    assert telegram_order.telegram.telegram_id == 500 and site.telegram is None
    # Har kim faqat o'z buyurtmasini ko'radi.
    assert [o["number"] for o in mini_app().get(MY_ORDERS).data] == [telegram_order.number]
    assert mini_app(telegram_id=501).get(MY_ORDERS).data == []
    assert APIClient().get(MY_ORDERS).status_code == 401


def test_customer_is_told_only_with_consent(telegram, place, admin, warehouse):  # noqa: F811
    client_app = mini_app()
    client_app.get(MY_ORDERS)
    account = TelegramAccount.objects.get()
    order = place(telegram=account, source="telegram")
    order = orders.confirm(order, warehouse, admin)
    tasks.deliver()
    assert not telegram.sent()
    assert client_app.post("/api/v1/store/telegram/allow/").status_code == 204
    orders.advance(order, "processing", admin)
    tasks.deliver()
    [sent] = telegram.sent()
    assert sent["chat_id"] == 500 and "tayyorlanmoqda" in sent["text"]
    button = sent["reply_markup"]["inline_keyboard"][0][0]
    assert button["web_app"]["url"] == "https://mebel.test/tg?to=/buyurtma/holat"


def test_blocking_the_bot_withdraws_consent(telegram):
    account = TelegramAccount.objects.create(telegram_id=500, can_message=True)
    status = {"chat": {"id": 500, "type": "private"}, "new_chat_member": {"status": "kicked"}}
    update({"my_chat_member": status})
    account.refresh_from_db()
    assert not account.can_message


# ---------- Xodimlarga xabarlar


def recipients():
    return set(Notification.objects.values_list("account__telegram_id", flat=True))


@pytest.fixture
def team(telegram, admin, employee, other_branch):
    """1: direktor, 2: Chilonzor sotuvchisi, 3: Yunusobod xodimi (hisobot ruxsati bilan)."""
    stranger = User.objects.create_user("begona", "x", full_name="Begona")
    stranger.granted_permissions = [*stranger.granted_permissions, "report.view"]
    stranger.save()
    stranger.assignments.create(branch=other_branch)
    for telegram_id, user in enumerate((admin, employee, stranger), start=1):
        connect(user, telegram_id)


def test_sale_message_respects_branch(team, admin, employee, as_user, stocked, warehouse):  # noqa: F811
    sale = {
        "warehouse": warehouse.pk,
        "items": [{"variant": stocked.pk, "quantity": 1}],
        "expected_total": 1000,
        "payments": [{"method": "cash", "amount": 1000}],
    }
    created = post(as_user(employee), "/api/v1/sales/", sale)
    assert created.status_code == 201, created.data
    # Sotuvchida hisobot ruxsati yo'q (va o'zi sotgan), begona boshqa filialda.
    assert recipients() == {1}
    assert Notification.objects.get().path == f"/erp/sales/{created.data['id']}"


def test_transfer_messages_reach_next_actor(
    telegram,
    admin,
    employee,
    keeper,  # noqa: F811
    as_user,
    make_transfer,  # noqa: F811
    central,  # noqa: F811
    receive_stock,
    stocked,  # noqa: F811
):
    receive_stock(central, (stocked, 5, "600"))
    for telegram_id, user in enumerate((admin, employee, keeper), start=1):
        connect(user, telegram_id)
    transfer = make_transfer((stocked, 2), by=employee)
    url = f"/api/v1/transfers/{transfer.pk}/"
    assert as_user(employee).post(f"{url}submit/").status_code == 200
    assert recipients() == {1, 3}
    Notification.objects.all().delete()
    item = transfer.items.get()
    lines = {"items": [{"id": item.pk, "quantity": 2}]}
    answer = as_user(keeper).post(f"{url}approve/", lines, format="json")
    assert answer.status_code == 200, answer.data
    assert StockTransfer.objects.get().status == "approved"
    assert recipients() == {1, 2}  # so'ragan xodim ham natijani biladi


def test_new_order_and_mute(team, place, employee, as_user):  # noqa: F811
    place()
    assert recipients() == {1, 2, 3}  # tanlanmagan buyurtma hammaga ochiq
    Notification.objects.all().delete()
    seen = as_user(employee).patch(LINK, {"muted": ["order"]}, format="json")
    assert {kind["code"]: kind["enabled"] for kind in seen.data["kinds"]}["order"] is False
    place(phone="+998901112244")
    assert recipients() == {1, 3}


def test_daily_report_hides_cost(team, admin):
    tasks.daily_report()
    texts = dict(Notification.objects.values_list("account__telegram_id", "text"))
    assert set(texts) == {1, 3}
    assert "foyda" in texts[1] and "foyda" not in texts[3]


def test_low_stock_is_scoped(team, stocked, warehouse):  # noqa: F811
    stocked.min_stock = 5
    stocked.save()
    tasks.low_stock()
    texts = dict(Notification.objects.values_list("account__telegram_id", "text"))
    assert "5 dona" in texts[1] and "5 dona" in texts[2]
    assert "5 dona" not in texts.get(3, "")


def test_telegram_failure_never_breaks_business(team, place, monkeypatch):  # noqa: F811
    def broken(*args, **kwargs):
        raise RuntimeError("kutilmagan")

    monkeypatch.setattr(notify, "to_staff", broken)
    assert place().pk
    assert Order.objects.count() == 1


def test_delivery_retries_then_gives_up(telegram):
    account = TelegramAccount.objects.create(telegram_id=1, can_message=True)
    row = Notification.objects.create(account=account, text="Salom")
    telegram.errors["sendMessage"] = (500, "ichki xato")
    tasks.deliver()
    row.refresh_from_db()
    assert row.attempts == 1 and row.next_attempt_at > timezone.now() and row.sent_at is None
    telegram.errors.clear()
    Notification.objects.update(next_attempt_at=timezone.now())
    tasks.deliver()
    tasks.deliver()
    row.refresh_from_db()
    assert row.sent_at and row.next_attempt_at is None
    assert len(telegram.calls) == 2
    telegram.errors["sendMessage"] = (403, "bot was blocked by the user")
    Notification.objects.create(account=account, text="Yana")
    tasks.deliver()
    account.refresh_from_db()
    assert not account.can_message


def test_token_never_leaks_into_errors(telegram, monkeypatch, settings):
    def offline(*args):
        raise OSError(f"https://api.telegram.org/bot{TOKEN}/getMe")

    monkeypatch.setattr(client, "_request", offline)
    with pytest.raises(client.TelegramError) as error:
        client.call("getMe")
    assert TOKEN not in str(error.value) and error.value.__cause__ is None


# ---------- Kanal


def test_channel_is_for_super_admin(telegram, employee, as_user, stocked):  # noqa: F811
    seller = as_user(employee)
    product = f"{CHANNEL}products/{stocked.product_id}/"
    assert seller.get(CHANNEL).status_code == 403
    assert seller.get(f"{CHANNEL}status/").status_code == 403
    assert post(seller, product, {}).status_code == 403
    assert post(seller, f"{CHANNEL}store/", {"text": "x"}).status_code == 403
    assert not telegram.calls


def test_product_post(telegram, admin, as_user, stocked):  # noqa: F811
    boss = as_user(admin)
    product = stocked.product
    product.name = "Stol <katta> & qulay"
    product.save()
    url = f"{CHANNEL}products/{product.pk}/"
    key = "bir-xil-kalit"
    assert post(boss, url, {}, key).status_code == 200
    assert post(boss, url, {}, key).status_code == 200
    [sent] = telegram.sent()
    assert "Stol &lt;katta&gt; &amp; qulay" in sent["text"] and "1 000 so'm" in sent["text"]
    button = sent["reply_markup"]["inline_keyboard"][0][0]
    assert button["url"] == f"https://t.me/everest_sinov_bot/dokon?startapp=p{product.pk}"
    assert ChannelPost.objects.get().product == product
    picture = BytesIO()
    Image.new("RGBA", (30, 20)).save(picture, "WEBP")
    product.images.create(file=ContentFile(picture.getvalue(), "stol.webp"))
    assert post(boss, url, {}).status_code == 200
    method, sent = telegram.calls[-1]
    assert method == "sendPhoto" and b"\xff\xd8\xff" in sent and b"&lt;katta&gt;" in sent
    product.is_online = False
    product.save()
    assert post(boss, url, {}).status_code == 409


def test_store_post_is_pinned(telegram, admin, as_user):
    boss = as_user(admin)
    url = f"{CHANNEL}store/"
    assert post(boss, url, {"text": "Do'konimiz <ochiq>"}).data == {"pinned": True}
    telegram.errors["pinChatMessage"] = (400, "not enough rights")
    assert post(boss, url, {"text": "Yana"}).data == {"pinned": False}
    telegram.errors["sendMessage"] = (403, "bot is not a member of the channel chat")
    refused = post(boss, url, {"text": "Yana"})
    assert refused.status_code == 409 and "not a member" in refused.data["error"]["message"]
    assert ChannelPost.objects.count() == 2


def test_app_link_without_short_name(telegram, settings):
    settings.TELEGRAM_APP_NAME = ""
    assert client.app_link() == "https://t.me/everest_sinov_bot?startapp"
    assert client.app_link("p5") == "https://t.me/everest_sinov_bot?startapp=p5"
    assert services.money(1234567) == "1 234 567 so'm"


def test_setup_command_registers_webhook(telegram, monkeypatch):
    monkeypatch.setattr(services, "status", dict)
    call_command("telegram_setup")
    calls = dict(telegram.calls)
    assert calls["setWebhook"]["url"] == "https://mebel.test/api/v1/telegram/webhook/"
    assert calls["setWebhook"]["secret_token"] == webhook_secret()
    assert calls["setChatMenuButton"]["menu_button"]["web_app"]["url"] == "https://mebel.test/tg"


def test_long_polling_waits_longer_than_telegram(telegram, monkeypatch):
    seen = {}

    def request(method, body, content_type, timeout):
        seen.update(json.loads(body), http=timeout)
        return {"ok": True, "result": []}

    monkeypatch.setattr(client, "_request", request)
    assert client.call("getUpdates", wait=25, offset=0) == []
    assert seen["timeout"] == 25 and seen["http"] > 25


def test_bot_reply_keyboard_and_commands(telegram, employee):
    assert update(message("/start", telegram_id=901)).status_code == 200
    sent = telegram.sent(901)[-1]
    rows = sent["reply_markup"]["keyboard"]
    labels = [btn["text"] for row in rows for btn in row]
    assert "🛍 Katalog" in labels and "📞 Aloqa" in labels
    assert rows[0][0]["web_app"]["url"] == "https://mebel.test/tg?to=/katalog"

    assert update(message("/katalog", telegram_id=901)).status_code == 200
    cat = telegram.sent(901)[-1]
    assert cat["reply_markup"]["inline_keyboard"][0][0]["web_app"]["url"] == "https://mebel.test/tg?to=/katalog"

    assert update(message("📞 Aloqa", telegram_id=901)).status_code == 200
    assert "Everest Mebel" in telegram.sent(901)[-1]["text"]

    connect(employee, 902)
    assert update(message("/start", telegram_id=902)).status_code == 200
    staff_rows = telegram.sent(902)[-1]["reply_markup"]["keyboard"]
    assert staff_rows[0][0]["web_app"]["url"] == "https://mebel.test/tg?to=/erp/dashboard"


def test_dynamic_telegram_settings_from_admin_api_and_django_admin(admin, employee, as_user, monkeypatch, settings):
    settings.TELEGRAM_BOT_TOKEN = ""
    settings.TELEGRAM_BOT_USERNAME = ""
    settings.TELEGRAM_CHANNEL = ""
    settings.SITE_URL = "http://localhost:3000"
    fake = FakeTelegram()
    monkeypatch.setattr(client, "_request", fake)

    # Oddiy xodim o'zgartira olmaydi
    assert as_user(employee).get("/api/v1/telegram/settings/").status_code == 403
    assert as_user(employee).patch("/api/v1/telegram/settings/", {"bot_username": "x"}, format="json").status_code == 403

    boss = as_user(admin)
    saved = boss.patch(
        "/api/v1/telegram/settings/",
        {
            "bot_token": "999999:DYNAMIC-TOKEN-1234",
            "bot_username": "@everest_live_bot",
            "app_name": "shop",
            "channel": "@everest_channel",
            "site_url": "https://erp.everestmebel.uz",
        },
        format="json",
    )
    assert saved.status_code == 200, saved.data
    assert saved.data["has_token"] is True
    assert "999999" in saved.data["token_preview"] and "DYNAMIC-TOKEN" not in saved.data["token_preview"]
    assert saved.data["bot_username"] == "everest_live_bot"
    assert client.enabled() is True
    assert client.app_link() == "https://t.me/everest_live_bot/shop?startapp"

    # 1 bosishda webhook, menyu va buyruqlarni ulash
    setup_res = boss.post("/api/v1/telegram/settings/setup/")
    assert setup_res.status_code == 200, setup_res.data
    called = dict(fake.calls)
    assert called["setWebhook"]["url"] == "https://erp.everestmebel.uz/api/v1/telegram/webhook/"
    assert called["setChatMenuButton"]["menu_button"]["web_app"]["url"] == "https://erp.everestmebel.uz/tg"

    # Django Admin'da TelegramSettings ham, barcha bo'limlar ham ochiladi
    from django.test import Client

    admin.is_superuser = True
    admin.save(update_fields=["is_superuser"])
    browser = Client()
    browser.force_login(admin)
    assert browser.get("/admin/").status_code == 200
    assert browser.get("/admin/telegram/telegramsettings/").status_code == 200
    assert browser.get("/admin/sales/sale/").status_code == 200
    assert browser.get("/admin/catalog/product/").status_code == 200
