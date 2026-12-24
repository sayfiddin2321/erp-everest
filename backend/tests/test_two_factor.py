import time

import pytest
from django.core.management import call_command
from django.test import Client

from apps.accounts import two_factor
from apps.accounts.models import SecondFactor, User
from apps.audit.models import AuditLog
from apps.telegram.models import TelegramAccount

from .conftest import PASSWORD
from .test_auth import AUTH, login

FA = f"{AUTH}2fa/"


@pytest.fixture
def clock(monkeypatch):
    """Vaqtni qo'lda suradi: har bir kod faqat bir marta ishlaydi."""

    class Clock:
        now = 1_800_000_000

    monkeypatch.setattr(time, "time", lambda: Clock.now)
    return Clock


def code_now(secret):
    return two_factor.totp(secret, int(time.time()) // 30)


def turn_on(user, clock):
    secret = two_factor.start(user)["secret"]
    codes = two_factor.confirm(user, code_now(secret))
    clock.now += 60
    return secret, codes


def enter(code=None, username="direktor"):
    from rest_framework.test import APIClient

    client = APIClient()
    body = {"username": username, "password": PASSWORD}
    response = client.post(f"{AUTH}login/", body | ({"code": code} if code else {}))
    if response.status_code == 200:
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {response.data['access']}")
    return client, response


def test_rfc_6238_vectors():
    secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"
    for moment, expected in ((59, "287082"), (1111111109, "081804"), (20000000000, "353130")):
        assert two_factor.totp(secret, moment // 30) == expected


def test_turning_on_through_api(admin, clock):
    client, _ = login()
    other, _ = login()
    assert client.post(FA, {"password": "xato"}).status_code == 400
    started = client.post(FA, {"password": PASSWORD}).data
    assert started["uri"].startswith("otpauth://totp/Everest%3Adirektor?secret=")
    assert started["qr"]["size"] > 20
    assert client.get(FA).data["enabled"] is False
    assert enter()[1].status_code == 200  # tasdiqlanmaguncha kirish o'zgarmaydi
    assert client.post(f"{FA}confirm/", {"code": "000000"}).status_code == 400
    done = client.post(f"{FA}confirm/", {"code": code_now(started["secret"])})
    assert done.status_code == 200 and len(done.data["recovery_codes"]) == 10
    assert other.post(f"{AUTH}refresh/").status_code == 401
    assert client.post(f"{AUTH}refresh/").status_code == 200
    assert AuditLog.objects.filter(action="auth.2fa_enable", actor=admin).exists()
    assert started["secret"] not in str(list(AuditLog.objects.values_list("changes")))


def test_login_needs_a_fresh_code(admin, clock):
    secret, _ = turn_on(admin, clock)
    _, response = enter()
    assert (response.status_code, response.data["error"]["code"]) == (401, "otp_required")
    assert "access" not in response.data and not response.cookies
    code = code_now(secret)
    assert enter(code)[1].status_code == 200
    assert enter(code)[1].data["error"]["code"] == "otp_invalid"
    clock.now += 30
    assert enter(code_now(secret))[1].status_code == 200
    clock.now += 120
    assert enter(two_factor.totp(secret, clock.now // 30 - 3))[1].status_code == 401


def test_wrong_password_does_not_reveal_second_factor(admin, clock):
    turn_on(admin, clock)
    assert login(password="xato")[1].data["error"]["code"] == "invalid_credentials"


def test_recovery_code_works_once(admin, clock):
    _, codes = turn_on(admin, clock)
    assert enter(codes[0].upper())[1].status_code == 200
    assert enter(codes[0])[1].status_code == 401
    client, _ = enter(codes[1])
    assert client.get(FA).data["recovery_left"] == 8
    assert codes[2].replace("-", "") not in str(SecondFactor.objects.values().get())


def test_guessing_is_locked(admin, clock):
    secret, _ = turn_on(admin, clock)
    assert [enter("000000")[1].status_code for _ in range(6)] == [401] * 5 + [429]
    assert enter(code_now(secret))[1].status_code == 429


def test_super_admin_must_turn_it_on(admin, employee, clock, settings):
    settings.REQUIRE_2FA = True
    client, response = login()
    assert response.data["user"]["must_set_up_2fa"] is True
    for path in ("users/", "reports/", "branches/"):
        blocked = client.get(f"/api/v1/{path}")
        assert blocked.data["error"]["code"] == "otp_setup_required" and blocked.status_code == 403
    secret = client.post(FA, {"password": PASSWORD}).data["secret"]
    done = client.post(f"{FA}confirm/", {"code": code_now(secret)})
    assert done.data["user"]["must_set_up_2fa"] is False
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {done.data['access']}")
    assert client.get("/api/v1/users/").status_code == 200
    clock.now += 30
    body = {"password": PASSWORD, "code": code_now(secret)}
    assert client.post(f"{FA}disable/", body).status_code == 409
    worker, response = login("sotuvchi")
    assert response.data["user"]["must_set_up_2fa"] is False
    assert worker.get("/api/v1/branches/").status_code == 200


def test_moving_to_another_phone_needs_the_old_code(admin, clock):
    secret, _ = turn_on(admin, clock)
    client, _ = enter(code_now(secret))
    clock.now += 30
    assert client.post(FA, {"password": PASSWORD}).status_code == 400
    new = client.post(FA, {"password": PASSWORD, "code": code_now(secret)}).data["secret"]
    clock.now += 30
    assert enter(code_now(secret))[1].status_code == 200  # yangisi tasdiqlanmagan
    clock.now += 30
    assert client.post(f"{FA}confirm/", {"code": code_now(new)}).status_code == 200
    clock.now += 30
    assert enter(code_now(secret))[1].status_code == 401
    assert enter(code_now(new))[1].status_code == 200


def test_employee_may_turn_it_off(employee, clock):
    secret, _ = turn_on(employee, clock)
    client, _ = enter(code_now(secret), "sotuvchi")
    assert client.post(f"{FA}disable/", {"password": PASSWORD}).status_code == 400
    clock.now += 30
    body = {"password": PASSWORD, "code": code_now(secret)}
    assert client.post(f"{FA}disable/", body).status_code == 204
    assert enter(username="sotuvchi")[1].status_code == 200


def test_reset_by_admin_and_from_server(admin, employee, clock, as_user):
    turn_on(employee, clock)
    turn_on(admin, clock)
    boss = as_user(admin)
    assert boss.get(f"/api/v1/users/{employee.pk}/").data["has_2fa"] is True
    assert boss.post(f"/api/v1/users/{admin.pk}/reset-2fa/").status_code == 409
    assert as_user(employee).post(f"/api/v1/users/{admin.pk}/reset-2fa/").status_code == 403
    assert boss.post(f"/api/v1/users/{employee.pk}/reset-2fa/").status_code == 204
    assert not two_factor.enabled(employee)
    assert boss.get(f"/api/v1/users/{employee.pk}/").data["has_2fa"] is False
    call_command("reset_2fa", "Direktor")
    assert not SecondFactor.objects.exists()
    assert AuditLog.objects.filter(action="user.2fa_reset").count() == 2


def test_telegram_does_not_skip_the_code(admin, clock, settings, monkeypatch):
    from apps.telegram import views

    account = TelegramAccount.objects.create(telegram_id=5, name="D", user=admin)
    monkeypatch.setattr(views, "verify", lambda *args: account)
    monkeypatch.setattr(views.services, "staff", lambda given: given.user)
    url = f"{AUTH}telegram/"
    assert Client().post(url, {"init_data": "x"}).json()["mode"] == "erp"
    turn_on(admin, clock)
    answer = Client().post(url, {"init_data": "x"})
    assert answer.status_code == 401 and answer.json()["error"]["code"] == "otp_required"
    assert not answer.cookies


def test_django_admin_needs_the_code(db, clock, settings):
    boss = User.objects.create_superuser("texnik", PASSWORD)
    form = {"username": "texnik", "password": PASSWORD}
    settings.REQUIRE_2FA = True
    page = Client().post("/admin/login/", form)
    assert page.status_code == 200 and "Avval ERP profilida" in page.content.decode()
    secret, _ = turn_on(boss, clock)
    assert Client().post("/admin/login/", form).status_code == 200
    browser = Client()
    done = browser.post("/admin/login/", form | {"code": code_now(secret)})
    assert done.status_code == 302 and browser.get("/admin/").status_code == 200
