import json
import logging
import time

import pytest
from django.core.cache import cache
from django.test import Client

from apps.common import monitoring
from apps.common.logging import JsonFormatter
from apps.telegram.models import Notification, TelegramAccount

READY = "/api/health/ready/"


@pytest.fixture
def production(settings, tmp_path, monkeypatch):
    """Barcha tekshiruvlar yoqilgan va hammasi joyida."""
    settings.REDIS_URL = "redis://sinov"
    settings.BACKUP_STATUS_FILE = str(tmp_path / "last_success")
    (tmp_path / "last_success").write_text(f"{int(time.time())}\n")
    monkeypatch.setattr(monitoring, "_disk", lambda: (True, "Bo'sh joy 50%"))
    cache.set(monitoring.HEARTBEAT, time.time(), None)
    return tmp_path / "last_success"


def failing():
    return [check.code for check in monitoring.run() if not check.ok]


def test_healthy_system(db, production):
    assert failing() == []
    response = Client().get(READY)
    assert response.status_code == 200 and response.json() == {"status": "ok"}


def test_old_or_missing_backup(db, production):
    production.write_text(str(int(time.time()) - 27 * 3600))
    assert failing() == ["backup"]
    production.unlink()
    assert failing() == ["backup"]
    response = Client().get(READY)
    assert response.status_code == 503 and response.json() == {"status": "problem"}


def test_stopped_jobs(db, production):
    cache.set(monitoring.HEARTBEAT, time.time() - 600, None)
    assert failing() == ["jobs"]


def test_broken_cache_is_reported_not_raised(db, production, monkeypatch):
    def broken(*args, **kwargs):
        raise ConnectionError

    monkeypatch.setattr(monitoring.cache, "get", broken)
    assert {"cache", "jobs"} <= set(failing())
    assert Client().get(READY).status_code == 503


def test_server_errors_are_counted(db, production, monkeypatch):
    def explode():
        raise RuntimeError("sinov")

    monkeypatch.setattr("apps.common.views.monitoring.run", explode)
    browser = Client(raise_request_exception=False)
    for _ in range(6):
        assert browser.get(READY).status_code == 500
    monkeypatch.undo()
    assert monitoring.errors_last_hour() == 6


def test_alert_goes_once_to_super_admin(admin, employee, production, settings):
    settings.TELEGRAM_BOT_TOKEN, settings.TELEGRAM_BOT_USERNAME = "1:sinov", "sinov_bot"
    boss = TelegramAccount.objects.create(telegram_id=1, user=admin, can_message=True)
    TelegramAccount.objects.create(telegram_id=2, user=employee, can_message=True)
    monitoring.watch()
    assert not Notification.objects.exists()
    production.unlink()
    for _ in range(3):
        monitoring.watch()
    note = Notification.objects.get()
    assert note.account == boss and "Zaxira nusxa" in note.text
    production.write_text(str(int(time.time())))
    monitoring.watch()
    assert Notification.objects.count() == 2 and "✅" in Notification.objects.last().text


def test_details_are_only_for_super_admin(admin, employee, as_user):
    assert Client().get("/api/v1/system/").status_code == 401
    assert as_user(employee).get("/api/v1/system/").status_code == 403
    rows = as_user(admin).get("/api/v1/system/").data
    assert {row["code"] for row in rows} == {"database", "cache", "disk", "errors", "telegram"}


def test_log_has_path_without_query_or_body(rf):
    request = rf.post("/api/v1/auth/login/?token=sir", {"password": "sir"})
    record = logging.LogRecord("django.request", logging.ERROR, "", 0, "xato", None, None)
    record.request = request
    text = JsonFormatter().format(record)
    assert json.loads(text)["path"] == "/api/v1/auth/login/" and "sir" not in text
