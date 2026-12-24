import pytest

from apps.audit.models import AuditLog
from apps.locations.models import Branch, Warehouse


def test_new_branch_gets_default_warehouse(admin, as_user):
    response = as_user(admin).post(
        "/api/v1/branches/", {"name": "Sergeli", "code": "sergeli", "kind": "store"}
    )
    assert response.status_code == 201, response.data
    warehouse = Warehouse.objects.get(branch_id=response.data["id"])
    assert warehouse.is_default
    assert AuditLog.objects.filter(action="branch.create").exists()


def test_employee_sees_only_own_locations(employee, branch, other_branch, as_user):
    client = as_user(employee)
    assert [b["id"] for b in client.get("/api/v1/branches/").data["results"]] == [branch.pk]
    warehouses = client.get("/api/v1/warehouses/").data["results"]
    assert {w["branch"] for w in warehouses} == {branch.pk}
    assert client.get(f"/api/v1/branches/{other_branch.pk}/").status_code == 404
    foreign = other_branch.warehouses.get()
    assert client.get(f"/api/v1/warehouses/{foreign.pk}/").status_code == 404


def test_employee_cannot_change_locations(employee, branch, as_user):
    client = as_user(employee)
    assert client.post("/api/v1/branches/", {"name": "X", "code": "x"}).status_code == 403
    assert client.patch(f"/api/v1/branches/{branch.pk}/", {"name": "X"}).status_code == 403
    assert client.post("/api/v1/warehouses/", {"branch": branch.pk, "name": "X"}).status_code == 403


def test_locations_cannot_be_deleted(admin, branch, as_user):
    client = as_user(admin)
    assert client.delete(f"/api/v1/branches/{branch.pk}/").status_code == 405
    assert client.delete(f"/api/v1/warehouses/{branch.warehouses.get().pk}/").status_code == 405


def test_unique_names_ignore_case(admin, branch, as_user):
    client = as_user(admin)
    response = client.post("/api/v1/branches/", {"name": "CHILONZOR", "code": "yangi"})
    assert "name" in response.data["error"]["fields"]
    response = client.post("/api/v1/warehouses/", {"branch": branch.pk, "name": "asosiy OMBOR"})
    assert "name" in response.data["error"]["fields"]


def test_warehouse_rules(admin, branch, other_branch, as_user):
    client = as_user(admin)
    url = f"/api/v1/warehouses/{branch.warehouses.get().pk}/"
    assert client.patch(url, {"is_active": False}).status_code == 400
    assert client.patch(url, {"branch": other_branch.pk}).status_code == 400
    assert client.patch(url, {"address": "Qatortol 5"}).status_code == 200


def test_audit_is_admin_only_and_immutable(admin, employee, as_user):
    client = as_user(admin)
    client.post("/api/v1/branches/", {"name": "Sergeli", "code": "sergeli"})
    assert as_user(employee).get("/api/v1/audit/").status_code == 403
    result = client.get("/api/v1/audit/?action=branch.create").data["results"][0]
    assert result["actor_name"] == "Direktor"
    assert result["object_id"] == str(Branch.objects.get(code="sergeli").pk)
    entry = AuditLog.objects.get(action="branch.create")
    with pytest.raises(TypeError):
        entry.save()
    with pytest.raises(TypeError):
        entry.delete()


def test_health_and_schema(client, db):
    assert client.get("/api/health/").json() == {"status": "ok"}
    assert client.get("/api/schema/").status_code in {200, 403}
