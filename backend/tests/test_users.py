import json

from apps.accounts.catalog import DEFAULT_EMPLOYEE_PERMISSIONS, Perm
from apps.accounts.models import EmployeeAssignment, User
from apps.audit.models import AuditLog
from apps.locations.models import Warehouse

from .conftest import PASSWORD

URL = "/api/v1/users/"


def payload(branch, **extra):
    return {
        "username": "yangi",
        "full_name": "Yangi Xodim",
        "password": PASSWORD,
        "assignments": [{"branch": branch.pk}],
        **extra,
    }


def test_admin_creates_employee(admin, branch, as_user):
    response = as_user(admin).post(URL, payload(branch), format="json")
    assert response.status_code == 201, response.data
    user = User.objects.get(username="yangi")
    assert user.check_password(PASSWORD)
    assert user.role == User.Role.EMPLOYEE
    assert set(user.granted_permissions) == set(DEFAULT_EMPLOYEE_PERMISSIONS)
    assert list(user.accessible_warehouses()) == list(branch.warehouses.all())
    assert "password" not in response.data


def test_password_never_reaches_audit(admin, branch, as_user):
    client = as_user(admin)
    pk = client.post(URL, payload(branch), format="json").data["id"]
    client.patch(f"{URL}{pk}/", {"password": "Boshqa-parol-93"}, format="json")
    text = json.dumps(list(AuditLog.objects.values_list("changes", flat=True)))
    assert PASSWORD not in text and "Boshqa-parol-93" not in text
    assert AuditLog.objects.filter(action="user.password_reset").count() == 1


def test_employee_cannot_manage_users(employee, branch, as_user):
    client = as_user(employee)
    assert client.get(URL).status_code == 403
    assert client.post(URL, payload(branch), format="json").status_code == 403
    response = client.patch(f"{URL}{employee.pk}/", {"role": "super_admin"}, format="json")
    assert response.status_code == 403
    employee.refresh_from_db()
    assert employee.role == User.Role.EMPLOYEE


def test_last_super_admin_is_protected(admin, as_user):
    client = as_user(admin)
    for change in ({"is_active": False}, {"role": "employee"}):
        response = client.patch(f"{URL}{admin.pk}/", change, format="json")
        assert response.status_code == 409
    User.objects.create_user("ikkinchi", PASSWORD, role=User.Role.SUPER_ADMIN)
    response = client.patch(f"{URL}{admin.pk}/", {"role": "employee"}, format="json")
    assert response.status_code == 200


def test_validation(admin, branch, other_branch, employee, as_user):
    client = as_user(admin)
    foreign = other_branch.warehouses.get()
    cases = {
        "username": {"username": "SOTUVCHI"},
        "password": {"password": "12345678"},
        "granted_permissions": {"granted_permissions": ["hammasi"]},
        "assignments": {"assignments": [{"branch": branch.pk, "warehouse": foreign.pk}]},
    }
    for field, change in cases.items():
        response = client.post(URL, payload(branch, **change), format="json")
        assert response.status_code == 400, field
        assert field in response.data["error"]["fields"]
    twice = [{"branch": branch.pk}, {"branch": branch.pk}]
    response = client.post(URL, payload(branch, assignments=twice), format="json")
    assert response.status_code == 400


def test_update_is_audited_with_old_and_new(admin, employee, other_branch, as_user):
    response = as_user(admin).patch(
        f"{URL}{employee.pk}/",
        {"phone": "+998901234567", "assignments": [{"branch": other_branch.pk}]},
        format="json",
    )
    assert response.status_code == 200, response.data
    assert response.data["assignments"][0]["branch"] == other_branch.pk
    entry = AuditLog.objects.get(action="user.update")
    assert entry.actor == admin
    assert entry.changes["phone"] == {"old": "", "new": "+998901234567"}
    assert entry.changes["assignments"]["new"][0]["branch"] == other_branch.pk


def test_grants(admin, employee):
    assert admin.has_grant(Perm.COST_VIEW)
    assert employee.has_grant(Perm.SALE_CREATE)
    assert not employee.has_grant(Perm.COST_VIEW)
    employee.is_active = False
    assert not employee.has_grant(Perm.SALE_CREATE)


def test_warehouse_level_assignment(employee, branch):
    extra = Warehouse.objects.create(branch=branch, name="Qo'shimcha")
    assert employee.accessible_warehouses().count() == 2
    EmployeeAssignment.objects.filter(user=employee).update(warehouse=extra)
    assert list(employee.accessible_warehouses()) == [extra]
