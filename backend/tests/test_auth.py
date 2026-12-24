import pytest
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.audit.models import AuditLog

from .conftest import PASSWORD

AUTH = "/api/v1/auth/"


def login(username="direktor", password=PASSWORD):
    client = APIClient()
    response = client.post(f"{AUTH}login/", {"username": username, "password": password})
    if response.status_code == 200:
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {response.data['access']}")
    return client, response


def test_login_returns_access_and_httponly_cookie(admin):
    client, response = login()
    assert response.status_code == 200
    assert "refresh" not in response.data
    cookie = response.cookies["everest_refresh"]
    assert cookie["httponly"] and cookie["samesite"] == "Strict"
    assert client.get(f"{AUTH}me/").data["role"] == "super_admin"
    assert AuditLog.objects.filter(action="auth.login", actor=admin).exists()
    admin.refresh_from_db()
    assert admin.last_login is not None


def test_login_is_case_insensitive(admin):
    assert login("DIREKTOR")[1].status_code == 200


def test_wrong_password_is_rejected_and_audited(admin):
    _, response = login(password="xato")
    assert response.status_code == 401
    assert response.data["error"]["code"] == "invalid_credentials"
    entry = AuditLog.objects.get(action="auth.login_failed")
    assert entry.changes == {"username": "direktor"}


def test_login_is_rate_limited(admin):
    statuses = [login(password="xato")[1].status_code for _ in range(11)]
    assert statuses[:10] == [401] * 10
    assert statuses[10] == 429


@pytest.mark.parametrize("path", ["auth/me/", "users/", "branches/", "warehouses/", "audit/"])
def test_anonymous_gets_401(db, path):
    response = APIClient().get(f"/api/v1/{path}")
    assert response.status_code == 401
    assert response.data["error"]["code"] == "not_authenticated"


def test_refresh_rotates_and_old_token_dies(admin):
    client, response = login()
    old = response.cookies["everest_refresh"].value
    assert client.post(f"{AUTH}refresh/").status_code == 200
    client.cookies["everest_refresh"] = old
    assert client.post(f"{AUTH}refresh/").status_code == 401


def test_refresh_without_cookie(db):
    assert APIClient().post(f"{AUTH}refresh/").status_code == 401


def test_logout_revokes_refresh(admin):
    client, response = login()
    token = response.cookies["everest_refresh"].value
    assert client.post(f"{AUTH}logout/").status_code == 204
    client.cookies["everest_refresh"] = token
    assert client.post(f"{AUTH}refresh/").status_code == 401


def test_blocking_ends_sessions_immediately(admin, employee, as_user):
    client, _ = login("sotuvchi")
    assert client.get(f"{AUTH}me/").status_code == 200
    as_user(admin).patch(f"/api/v1/users/{employee.pk}/", {"is_active": False})
    assert client.get(f"{AUTH}me/").status_code == 401
    assert client.post(f"{AUTH}refresh/").status_code == 401
    assert login("sotuvchi")[1].status_code == 401


def test_password_change_ends_other_sessions(admin):
    other, _ = login()
    client, _ = login()
    body = {"current_password": PASSWORD, "password": "Yangi-mustahkam-82"}
    response = client.post(f"{AUTH}change-password/", body)
    assert response.status_code == 200
    assert other.get(f"{AUTH}me/").status_code == 401
    assert other.post(f"{AUTH}refresh/").status_code == 401
    assert client.post(f"{AUTH}refresh/").status_code == 200


def test_password_change_needs_current_password(admin):
    client, _ = login()
    response = client.post(
        f"{AUTH}change-password/", {"current_password": "xato", "password": "Yangi-parol-82"}
    )
    assert response.status_code == 400
    assert "current_password" in response.data["error"]["fields"]
    assert User.objects.get(pk=admin.pk).check_password(PASSWORD)
