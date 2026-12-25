"""Mahsulotlar va Kirim hujjatlari uchun Excel (.xlsx) va CSV import/eksport."""

import csv
import re
from decimal import Decimal, InvalidOperation
from io import BytesIO, StringIO

from django.conf import settings
from django.db import transaction
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from rest_framework.exceptions import ValidationError

from apps.catalog import services as catalog_services
from apps.catalog.models import Brand, Category, Product, ProductVariant
from apps.catalog.search import normalize

MAX_FILE_BYTES = 10 * 1024 * 1024
MAX_ROWS = 2_000
XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

PRODUCT_COLUMNS = [
    ("name", "Nomi *", 28),
    ("category", "Kategoriya *", 22),
    ("price", "Tavsiya narx *", 16),
    ("online_price", "Onlayn narx", 16),
    ("color", "Rang", 15),
    ("material", "Material", 16),
    ("sku", "SKU", 16),
    ("barcode", "Shtrix-kod", 16),
    ("brand", "Brend", 15),
    ("model", "Model", 15),
    ("length_mm", "Uzunlik (mm)", 14),
    ("width_mm", "Kenglik (mm)", 14),
    ("height_mm", "Balandlik (mm)", 14),
    ("min_stock", "Minimal qoldiq", 14),
    ("description", "Tavsif", 32),
]

PRODUCT_SAMPLES = [
    [
        "Rahbar stoli Executive", "Rahbar stollari", 4500000, 3990000, "Yong'oq", "MDF / Shpon",
        "EV-DESK-001", "4780000000012", "Everest", "EX-200", 2000, 920, 770, 2,
        "Keng rahbar stoli, tumba va kabel kanali bilan",
    ],
    [
        "Rahbar stoli Executive", "Rahbar stollari", 4500000, 3990000, "Qora eman", "MDF / Shpon",
        "EV-DESK-002", "4780000000029", "Everest", "EX-200", 2000, 920, 770, 2,
        "Keng rahbar stoli, tumba va kabel kanali bilan",
    ],
    [
        "Ergonomik ofis kreslosi Pro", "Ofis kreslolari", 1990000, "", "Qora", "Eko-charm",
        "EV-CHR-001", "", "Everest", "PRO-1", 650, 650, 1220, 5,
        "Bel tayanchi va balandlik sozlagichli ofis kreslosi",
    ],
]

PURCHASE_COLUMNS = [
    ("code", "SKU yoki Shtrix-kod *", 24),
    ("quantity", "Miqdor *", 14),
    ("unit_price", "Kelish narxi (so'm)", 20),
]

HEADER_ALIASES: dict[str, str] = {
    "nomi": "name",
    "mahsulot nomi": "name",
    "mahsulot": "name",
    "name": "name",
    "kategoriya": "category",
    "bolim": "category",
    "category": "category",
    "tavsiya narx": "price",
    "tavsiya sotuv narxi": "price",
    "sotuv narxi": "price",
    "narx": "price",
    "narxi": "price",
    "price": "price",
    "onlayn narx": "online_price",
    "chegirma narxi": "online_price",
    "online_price": "online_price",
    "rang": "color",
    "rangi": "color",
    "color": "color",
    "material": "material",
    "materiali": "material",
    "sku": "sku",
    "artikul": "sku",
    "shtrix kod": "barcode",
    "shtrixkod": "barcode",
    "barcode": "barcode",
    "brend": "brand",
    "brand": "brand",
    "model": "model",
    "modeli": "model",
    "uzunlik": "length_mm",
    "uzunlik mm": "length_mm",
    "uzunligi": "length_mm",
    "length_mm": "length_mm",
    "kenglik": "width_mm",
    "kenglik mm": "width_mm",
    "kengligi": "width_mm",
    "width_mm": "width_mm",
    "balandlik": "height_mm",
    "balandlik mm": "height_mm",
    "balandligi": "height_mm",
    "height_mm": "height_mm",
    "minimal qoldiq": "min_stock",
    "min qoldiq": "min_stock",
    "min_stock": "min_stock",
    "tavsif": "description",
    "tavsifi": "description",
    "description": "description",
    # Kirim ustunlari
    "sku yoki shtrix kod": "code",
    "kod": "code",
    "code": "code",
    "miqdor": "quantity",
    "soni": "quantity",
    "quantity": "quantity",
    "kelish narxi": "unit_price",
    "kelish narxi som": "unit_price",
    "birlik narxi": "unit_price",
    "tannarx": "unit_price",
    "unit_price": "unit_price",
}


def _clean_key(raw) -> str:
    text = normalize(str(raw or ""))
    return re.sub(r"[^a-z0-9_]+", " ", text).strip()


_NORM_ALIASES: dict[str, str] = {_clean_key(k): v for k, v in HEADER_ALIASES.items()}


def _clean_header(raw) -> str:
    key = _clean_key(raw)
    return _NORM_ALIASES.get(key, key)


def _cell_str(value) -> str:
    if value is None:
        return ""
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value).strip()


def _parse_decimal(raw, label: str, row_num: int, *, required: bool = False, positive: bool = False):
    text = _cell_str(raw).replace(" ", "").replace("\u00a0", "").replace(",", ".")
    if not text:
        if required:
            raise ValueError(f"{row_num}-qator: «{label}» bo'sh bo'lmasligi kerak.")
        return None
    try:
        value = Decimal(text)
    except InvalidOperation as err:
        raise ValueError(f"{row_num}-qator: «{label}» son bo'lishi kerak (kiritilgan: {raw}).") from err
    if positive and value <= 0:
        raise ValueError(f"{row_num}-qator: «{label}» 0 dan katta bo'lishi kerak.")
    if value < 0:
        raise ValueError(f"{row_num}-qator: «{label}» manfiy bo'lmasligi kerak.")
    return value.quantize(Decimal("0.01"))


def _parse_int(raw, label: str, row_num: int, *, required: bool = False, positive: bool = False):
    value = _parse_decimal(raw, label, row_num, required=required, positive=positive)
    if value is None:
        return None
    if value != int(value):
        raise ValueError(f"{row_num}-qator: «{label}» butun son bo'lishi kerak.")
    return int(value)


def _style_header(sheet, columns: list[tuple[str, str, int]]) -> None:
    fill = PatternFill("solid", fgColor="202124")
    font = Font(bold=True, color="FFFFFF")
    sheet.append([label for _, label, _ in columns])
    for idx, (_, _, width) in enumerate(columns, start=1):
        cell = sheet.cell(row=1, column=idx)
        cell.fill = fill
        cell.font = font
        cell.alignment = Alignment(vertical="center", wrap_text=True)
        sheet.column_dimensions[get_column_letter(idx)].width = width
    sheet.row_dimensions[1].height = 24
    sheet.freeze_panes = "A2"


def build_products_template() -> bytes:
    book = Workbook()
    sheet = book.active
    sheet.title = "Mahsulotlar"
    _style_header(sheet, PRODUCT_COLUMNS)
    for row in PRODUCT_SAMPLES:
        sheet.append(row)

    guide = book.create_sheet("Yo'riqnoma")
    guide.column_dimensions["A"].width = 30
    guide.column_dimensions["B"].width = 72
    rows = [
        ("EVEREST MEBEL — Import qo'llanmasi", ""),
        ("Majburiy ustunlar (*)", "Nomi, Kategoriya va Tavsiya narx albatta to'ldirilishi shart."),
        ("Bir nechta rang/variant", "Bir xil Nomi va Kategoriya yozilgan qatorlar bitta mahsulotning turli variantlari bo'lib saqlanadi."),
        ("Mavjud mahsulotni yangilash", "Agar SKU bazada bor bo'lsa, o'sha variantning narxi va xususiyatlari yangilanadi."),
        ("Kategoriya va Brend", "Bazada yo'q kategoriya yoki brend yozilsa, tizim o'zi avtomatik yaratadi."),
        ("Narx formati", "Faqat raqam yozing (masalan: 3500000). So'm yozuvi kerak emas."),
        ("Mavjud kategoriyalar", ", ".join(Category.objects.values_list("name", flat=True)) or "Hali yo'q"),
    ]
    for idx, (k, v) in enumerate(rows, start=1):
        guide.append([k, v])
        guide.cell(row=idx, column=1).font = Font(bold=True)
    buffer = BytesIO()
    book.save(buffer)
    return buffer.getvalue()


def export_products_xlsx(queryset) -> bytes:
    book = Workbook()
    sheet = book.active
    sheet.title = "Mahsulotlar"
    _style_header(sheet, PRODUCT_COLUMNS)
    for product in queryset:
        for variant in product.variants.all():
            sheet.append(
                [
                    product.name,
                    product.category.name,
                    float(variant.price),
                    float(variant.online_price) if variant.online_price is not None else "",
                    variant.color,
                    variant.material,
                    variant.sku,
                    variant.barcode or "",
                    product.brand.name if product.brand else "",
                    product.model,
                    variant.length_mm or "",
                    variant.width_mm or "",
                    variant.height_mm or "",
                    variant.min_stock,
                    product.description,
                ]
            )
    buffer = BytesIO()
    book.save(buffer)
    return buffer.getvalue()


def build_purchase_template() -> bytes:
    book = Workbook()
    sheet = book.active
    sheet.title = "Kirim"
    _style_header(sheet, PURCHASE_COLUMNS)
    sample_skus = list(
        ProductVariant.objects.filter(is_active=True, product__is_active=True)
        .values_list("sku", flat=True)[:3]
    )
    for idx, sku in enumerate(sample_skus or ["MB-000001", "MB-000002"], start=1):
        sheet.append([sku, idx * 2, 1800000 + idx * 450000])
    guide = book.create_sheet("Yo'riqnoma")
    guide.column_dimensions["A"].width = 28
    guide.column_dimensions["B"].width = 70
    for k, v in [
        ("SKU yoki Shtrix-kod *", "Mahsulotlar ro'yxatidagi aniq SKU yoki shtrix-kodni yozing."),
        ("Miqdor *", "Kelgan dona soni (butun musbat son)."),
        ("Kelish narxi (so'm)", "1 dona uchun xarid narxi (tannarx). Ixtiyoriy — bo'sh qoldirsa keyin kiritiladi."),
    ]:
        guide.append([k, v])
        guide.cell(row=guide.max_row, column=1).font = Font(bold=True)
    buffer = BytesIO()
    book.save(buffer)
    return buffer.getvalue()


def read_spreadsheet(uploaded_file) -> list[tuple[int, dict[str, object]]]:
    if not uploaded_file:
        raise ValidationError({"file": ["Faylni tanlang (.xlsx yoki .csv)."]})
    if uploaded_file.size > MAX_FILE_BYTES:
        raise ValidationError({"file": ["Fayl hajmi 10 MB dan oshmasligi kerak."]})
    name = (uploaded_file.name or "").lower()
    raw = uploaded_file.read()

    if name.endswith(".xlsx"):
        try:
            book = load_workbook(BytesIO(raw), read_only=True, data_only=True)
            sheet = book.active
            rows_iter = list(sheet.iter_rows(values_only=True))
            book.close()
        except Exception as err:
            raise ValidationError({"file": ["Excel faylini o'qib bo'lmadi. Namuna .xlsx dan foydalaning."]}) from err
    elif name.endswith(".csv"):
        text = None
        for enc in ("utf-8-sig", "utf-8", "cp1251"):
            try:
                text = raw.decode(enc)
                break
            except UnicodeDecodeError:
                continue
        if text is None:
            raise ValidationError({"file": ["CSV fayl kodirovkasi o'qilmadi (UTF-8 da saqlang)."]})
        sample = text[:2048]
        delimiter = ";" if sample.count(";") >= sample.count(",") else ","
        rows_iter = list(csv.reader(StringIO(text), delimiter=delimiter))
    else:
        raise ValidationError({"file": ["Faqat .xlsx (Excel) yoki .csv fayl yuklash mumkin."]})

    if not rows_iter:
        raise ValidationError({"file": ["Fayl bo'sh."]})

    headers = [_clean_header(col) for col in rows_iter[0]]
    result: list[tuple[int, dict[str, object]]] = []
    for row_num, values in enumerate(rows_iter[1:], start=2):
        if not any(_cell_str(v) for v in values):
            continue
        if len(result) >= MAX_ROWS:
            raise ValidationError({"file": [f"Bir martada ko'pi bilan {MAX_ROWS} qator import qilish mumkin."]})
        row = {
            headers[idx]: values[idx]
            for idx in range(min(len(headers), len(values)))
            if headers[idx]
        }
        result.append((row_num, row))
    if not result:
        raise ValidationError({"file": ["Faylda ma'lumot qatorlari topilmadi."]})
    return result


@transaction.atomic
def import_products(uploaded_file, actor) -> dict:
    rows = read_spreadsheet(uploaded_file)
    errors: list[str] = []
    parsed: list[dict] = []

    for row_num, row in rows:
        try:
            name = _cell_str(row.get("name"))[:200]
            cat_name = _cell_str(row.get("category"))[:120]
            if not name:
                raise ValueError(f"{row_num}-qator: «Nomi» kiritilmagan.")
            if not cat_name:
                raise ValueError(f"{row_num}-qator: «Kategoriya» kiritilmagan.")
            price = _parse_decimal(row.get("price"), "Tavsiya narx", row_num, required=True, positive=True)
            online_price = _parse_decimal(row.get("online_price"), "Onlayn narx", row_num, positive=True)
            length_mm = _parse_int(row.get("length_mm"), "Uzunlik", row_num, positive=True)
            width_mm = _parse_int(row.get("width_mm"), "Kenglik", row_num, positive=True)
            height_mm = _parse_int(row.get("height_mm"), "Balandlik", row_num, positive=True)
            min_stock = _parse_int(row.get("min_stock"), "Minimal qoldiq", row_num) or 0
            parsed.append(
                {
                    "row_num": row_num,
                    "name": name,
                    "category": cat_name,
                    "price": price,
                    "online_price": online_price,
                    "color": _cell_str(row.get("color"))[:60],
                    "material": _cell_str(row.get("material"))[:60],
                    "sku": _cell_str(row.get("sku"))[:50],
                    "barcode": _cell_str(row.get("barcode"))[:50] or None,
                    "brand": _cell_str(row.get("brand"))[:120],
                    "model": _cell_str(row.get("model"))[:120],
                    "length_mm": length_mm,
                    "width_mm": width_mm,
                    "height_mm": height_mm,
                    "min_stock": min_stock,
                    "description": _cell_str(row.get("description"))[:5000],
                }
            )
        except ValueError as err:
            errors.append(str(err))
            if len(errors) >= 15:
                break

    if errors:
        raise ValidationError({"file": errors})

    categories = {c.name.lower(): c for c in Category.objects.all()}
    brands = {b.name.lower(): b for b in Brand.objects.all()}
    sku_map = {v.sku.lower(): v for v in ProductVariant.objects.select_related("product")}

    created_products = 0
    created_variants = 0
    updated_variants = 0
    categories_created = 0
    touched_ids: set[int] = set()

    # Avval SKU orqali mavjud variantlarni yangilaymiz; yangilarini (nomi, kategoriya) bo'yicha guruhlaymiz
    new_groups: dict[tuple[str, int], dict] = {}

    for item in parsed:
        cat_key = item["category"].lower()
        category = categories.get(cat_key)
        if not category:
            category = Category.objects.create(name=item["category"])
            categories[cat_key] = category
            categories_created += 1

        brand = None
        if item["brand"]:
            brand_key = item["brand"].lower()
            brand = brands.get(brand_key)
            if not brand:
                brand = Brand.objects.create(name=item["brand"])
                brands[brand_key] = brand

        existing = sku_map.get(item["sku"].lower()) if item["sku"] else None
        if existing:
            catalog_services.save_variants(
                existing.product,
                [
                    {
                        "id": existing.pk,
                        "sku": item["sku"],
                        "barcode": item["barcode"],
                        "color": item["color"] or existing.color,
                        "material": item["material"] or existing.material,
                        "length_mm": item["length_mm"] if item["length_mm"] is not None else existing.length_mm,
                        "width_mm": item["width_mm"] if item["width_mm"] is not None else existing.width_mm,
                        "height_mm": item["height_mm"] if item["height_mm"] is not None else existing.height_mm,
                        "price": item["price"],
                        "online_price": item["online_price"],
                        "min_stock": item["min_stock"],
                        "is_active": True,
                    }
                ],
                actor,
            )
            touched_ids.add(existing.pk)
            updated_variants += 1
            continue

        group_key = (item["name"].lower(), category.pk)
        group = new_groups.setdefault(
            group_key,
            {
                "name": item["name"],
                "category": category,
                "brand": brand,
                "model": item["model"],
                "description": item["description"],
                "variants": [],
            },
        )
        group["variants"].append(
            {
                "sku": item["sku"],
                "barcode": item["barcode"],
                "color": item["color"],
                "material": item["material"],
                "length_mm": item["length_mm"],
                "width_mm": item["width_mm"],
                "height_mm": item["height_mm"],
                "price": item["price"],
                "online_price": item["online_price"],
                "min_stock": item["min_stock"],
                "is_active": True,
            }
        )

    for group in new_groups.values():
        product = Product.objects.filter(name__iexact=group["name"], category=group["category"]).first()
        if not product:
            product = Product.objects.create(
                name=group["name"],
                category=group["category"],
                brand=group["brand"],
                model=group["model"],
                description=group["description"],
                is_active=True,
                is_online=True,
            )
            created_products += 1
        before = set(product.variants.values_list("pk", flat=True))
        catalog_services.save_variants(product, group["variants"], actor)
        after = set(product.variants.values_list("pk", flat=True))
        added = after - before
        created_variants += len(added)
        touched_ids.update(after)

    if touched_ids:
        catalog_services.refresh_search_text(ProductVariant.objects.filter(pk__in=touched_ids))

    return {
        "created_products": created_products,
        "created_variants": created_variants,
        "updated_variants": updated_variants,
        "categories_created": categories_created,
        "total_rows": len(parsed),
    }


@transaction.atomic
def import_purchase_items(document, uploaded_file, *, sees_cost: bool) -> int:
    rows = read_spreadsheet(uploaded_file)
    by_sku = {
        v.sku.lower(): v
        for v in ProductVariant.objects.filter(is_active=True, product__is_active=True)
    }
    by_barcode = {
        v.barcode.lower(): v
        for v in ProductVariant.objects.filter(is_active=True, product__is_active=True)
        if v.barcode
    }

    errors: list[str] = []
    merged: dict[int, dict] = {}
    for row_num, row in rows:
        try:
            code = _cell_str(row.get("code") or row.get("sku") or row.get("barcode"))
            if not code:
                raise ValueError(f"{row_num}-qator: «SKU yoki Shtrix-kod» kiritilmagan.")
            variant = by_sku.get(code.lower()) or by_barcode.get(code.lower())
            if not variant:
                raise ValueError(f"{row_num}-qator: «{code}» kodli mahsulot topilmadi.")
            qty = _parse_int(row.get("quantity"), "Miqdor", row_num, required=True, positive=True)
            unit_price = (
                _parse_decimal(row.get("unit_price"), "Kelish narxi", row_num)
                if sees_cost
                else None
            )
            if variant.pk in merged:
                merged[variant.pk]["quantity"] += qty
                if unit_price is not None:
                    merged[variant.pk]["unit_price"] = unit_price
            else:
                merged[variant.pk] = {"variant": variant, "quantity": qty, "unit_price": unit_price}
        except ValueError as err:
            errors.append(str(err))
            if len(errors) >= 15:
                break

    if errors:
        raise ValidationError({"file": errors})

    existing = {item.variant_id: item for item in document.items.all()}
    for variant_id, entry in merged.items():
        if variant_id in existing:
            item = existing[variant_id]
            item.quantity += entry["quantity"]
            if sees_cost and entry["unit_price"] is not None:
                item.unit_price = entry["unit_price"]
            item.save(update_fields=["quantity", "unit_price"])
        else:
            document.items.create(
                variant=entry["variant"],
                quantity=entry["quantity"],
                unit_price=entry["unit_price"] if sees_cost else None,
            )
    return len(merged)
