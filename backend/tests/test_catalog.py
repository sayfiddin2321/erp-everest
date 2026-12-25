from io import BytesIO

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image

from apps.accounts.catalog import Perm
from apps.audit.models import AuditLog
from apps.catalog.models import Category, PriceHistory, Product, ProductVariant
from apps.catalog.search import normalize

URL = "/api/v1/products/"


@pytest.fixture
def client(admin, as_user):
    return as_user(admin)


def payload(**variant):
    return {
        "name": "Manager Desk",
        "category": Category.objects.get(name="Rahbar stollari").pk,
        "variants": [{"price": "2500000", "color": "Yong'oq", **variant}],
    }


def test_initial_categories(db):
    assert Category.objects.count() == 12


def test_create_generates_sku_and_price_history(client, admin, branch):
    data = payload(branch_prices=[{"branch": branch.pk, "price": "2700000"}])
    response = client.post(URL, data, format="json")
    assert response.status_code == 201, response.data
    variant = ProductVariant.objects.get()
    assert variant.sku == f"MB-{variant.pk:06d}"
    assert response.data["variants"][0]["branch_prices"][0]["price"] == "2700000.00"
    assert PriceHistory.objects.filter(variant=variant, actor=admin).count() == 2


def test_price_change_history(client, branch):
    created = client.post(URL, payload(), format="json").data
    pk, variant = created["id"], created["variants"][0]["id"]

    def patch(**fields):
        body = {"variants": [{"id": variant, "price": "2500000", **fields}]}
        assert client.patch(f"{URL}{pk}/", body, format="json").status_code == 200

    patch()  # o'zgarishsiz saqlash tarix yozmaydi
    patch(price="2600000")
    patch(price="2600000", branch_prices=[{"branch": branch.pk, "price": "2650000"}])
    patch(price="2600000", branch_prices=[{"branch": branch.pk, "price": None}])
    rows = client.get(f"{URL}{pk}/price-history/").data["results"]
    assert [(r["branch_name"], r["old_price"], r["new_price"]) for r in rows] == [
        ("Chilonzor", "2650000.00", None),
        ("Chilonzor", None, "2650000.00"),
        (None, "2500000.00", "2600000.00"),
        (None, None, "2500000.00"),
    ]


def test_variants_are_added_not_lost(client):
    created = client.post(URL, payload(), format="json").data
    body = {"variants": [{"price": "2400000", "color": "Oq"}]}
    response = client.patch(f"{URL}{created['id']}/", body, format="json")
    assert {v["color"] for v in response.data["variants"]} == {"Yong'oq", "Oq"}


def test_validation(client, make_variant):
    other = make_variant(sku="BAND-1", barcode="478000")
    cases = [
        {"sku": "band-1"},
        {"barcode": "478000"},
        {"price": "-1"},
        {"id": other.pk},
    ]
    for case in cases:
        response = client.post(URL, payload(**case), format="json")
        assert response.status_code == 400, case
        assert "variants" in response.data["error"]["fields"]
    assert client.post(URL, {**payload(), "variants": []}, format="json").status_code == 400
    assert Product.objects.count() == 1


def test_empty_barcodes_do_not_collide(client):
    for _ in range(2):
        assert client.post(URL, payload(barcode=""), format="json").status_code == 201


def test_search(client, make_variant):
    client.post(URL, payload(sku="RS-77"), format="json")
    make_variant("Ofis kreslosi", color="Qora")

    def names(term):
        return [p["name"] for p in client.get(URL, {"search": term}).data["results"]]

    for term in ("manager desk", "MANAGER", "rs-77", "Yongoq", "Ёнғоқ", "раҳбар", "menager"):
        assert names(term) == ["Manager Desk"], term
    assert names("кресло") == ["Ofis kreslosi"]
    assert names("kreslo oq qizil") == []


def test_search_follows_category_rename(client):
    client.post(URL, payload(), format="json")
    category = Category.objects.get(name="Rahbar stollari")
    client.patch(f"/api/v1/categories/{category.pk}/", {"name": "Direktor xonasi"})
    assert client.get(URL, {"search": "direktor xonasi"}).data["count"] == 1


def test_normalize_unifies_scripts():
    assert normalize("Ғишт  ранг ШКАФ") == normalize("g'isht rang shkaf")
    assert normalize("Xona") == normalize("хона")


def test_category_rules(client, make_variant):
    make_variant()
    used = Category.objects.first()
    url = f"/api/v1/categories/{used.pk}/"
    child = client.post("/api/v1/categories/", {"name": "Kichik", "parent": used.pk}).data
    assert client.patch(url, {"parent": child["id"]}).status_code == 400
    assert client.delete(url).status_code == 409
    assert client.delete(f"/api/v1/categories/{child['id']}/").status_code == 204
    assert client.post("/api/v1/categories/", {"name": used.name.upper()}).status_code == 400


def test_employee_access(employee, branch, other_branch, as_user, client):
    prices = [{"branch": b.pk, "price": "9"} for b in (branch, other_branch)]
    pk = client.post(URL, payload(branch_prices=prices), format="json").data["id"]
    staff = as_user(employee)
    variant = staff.get(f"{URL}{pk}/").data["variants"][0]
    assert [p["branch"] for p in variant["branch_prices"]] == [branch.pk]
    assert staff.patch(f"{URL}{pk}/", {"name": "X"}).status_code == 403
    assert staff.post("/api/v1/categories/", {"name": "X"}).status_code == 403
    assert staff.get(f"{URL}{pk}/price-history/").status_code == 403
    employee.granted_permissions.remove(Perm.PRODUCT_VIEW)
    assert staff.get(URL).status_code == 403


def png(name="a.png", size=(3000, 1500)):
    buffer = BytesIO()
    Image.new("RGB", size, "red").save(buffer, "PNG")
    return SimpleUploadedFile(name, buffer.getvalue(), "image/png")


def test_images(client):
    pk = client.post(URL, payload(), format="json").data["id"]
    first = client.post(f"{URL}{pk}/images/", {"file": png()}, format="multipart")
    assert first.status_code == 201, first.data
    second = client.post(f"{URL}{pk}/images/", {"file": png()}, format="multipart").data
    stored = Product.objects.get().images.first().file
    with Image.open(stored) as image:
        assert image.format == "WEBP" and image.size == (2000, 1000)
    assert client.post(f"{URL}{pk}/images/{second['id']}/primary/").status_code == 204
    assert client.get(f"{URL}{pk}/").data["images"][0]["id"] == second["id"]
    assert client.delete(f"{URL}{pk}/images/{second['id']}/").status_code == 204
    fake = SimpleUploadedFile("a.png", b"<script>alert(1)</script>", "image/png")
    assert client.post(f"{URL}{pk}/images/", {"file": fake}, format="multipart").status_code == 400
    assert AuditLog.objects.filter(action="product.image_add").count() == 2


def test_products_excel_template_import_export_and_kirim_import(client, warehouse, supplier):
    # 1. Namuna faylni yuklab, uni import qilib ko'ramiz
    tpl = client.get(f"{URL}import-template/")
    assert tpl.status_code == 200 and len(tpl.content) > 1000
    xlsx = SimpleUploadedFile("mahsulotlar.xlsx", tpl.content)
    imported = client.post(f"{URL}import/", {"file": xlsx}, format="multipart")
    assert imported.status_code == 200, imported.data
    assert imported.data["created_products"] == 2
    assert imported.data["created_variants"] == 3

    # 2. Qayta import: mavjud SKU lar yangilanadi, takrorlanmaydi
    again = client.post(
        f"{URL}import/",
        {"file": SimpleUploadedFile("mahsulotlar.xlsx", tpl.content)},
        format="multipart",
    )
    assert again.status_code == 200 and again.data["updated_variants"] == 3

    # 3. Eksport
    exported = client.get(f"{URL}export/")
    assert exported.status_code == 200 and len(exported.content) > 1000

    # 4. Xatoli CSV rad etiladi (bazani buzmaydi)
    bad_csv = SimpleUploadedFile("bad.csv", "Nomi;Kategoriya;Tavsiya narx\nStol;Ofis;-500\n".encode())
    assert client.post(f"{URL}import/", {"file": bad_csv}, format="multipart").status_code == 400

    # 5. Kirim hujjatiga Excel/CSV dan mahsulot yuklash
    kirim_tpl = client.get("/api/v1/purchases/import-template/")
    assert kirim_tpl.status_code == 200 and len(kirim_tpl.content) > 1000
    receipt = client.post(
        "/api/v1/purchases/",
        {"warehouse": warehouse.pk, "supplier": supplier.pk, "date": "2026-12-25"},
        format="json",
    ).data
    csv_items = SimpleUploadedFile(
        "kirim.csv",
        "SKU yoki Shtrix-kod;Miqdor;Kelish narxi\nEV-DESK-001;4;2800000\nEV-CHR-001;6;1200000\n".encode(),
    )
    loaded = client.post(
        f"/api/v1/purchases/{receipt['id']}/import-items/",
        {"file": csv_items},
        format="multipart",
    )
    assert loaded.status_code == 200, loaded.data
    assert len(loaded.data["items"]) == 2
