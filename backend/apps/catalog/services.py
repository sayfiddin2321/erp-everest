from decimal import Decimal
from io import BytesIO

from django.core.files.base import ContentFile
from django.db import transaction
from django.db.models import Max
from PIL import Image, ImageOps

from .models import BranchPrice, PriceHistory, Product, ProductImage, ProductVariant
from .search import normalize

MAX_IMAGES = 12


def refresh_search_text(variants) -> None:
    items = list(variants.select_related("product__brand", "product__category__parent"))
    for variant in items:
        product = variant.product
        parent = product.category.parent
        variant.search_text = normalize(
            " ".join(
                filter(
                    None,
                    [
                        product.name, product.model, product.brand and product.brand.name,
                        product.category.name, parent and parent.name,
                        variant.sku, variant.barcode, variant.color, variant.material,
                    ],
                )
            )
        )  # fmt: skip
    ProductVariant.objects.bulk_update(items, ["search_text"], batch_size=500)


def _free_sku(variant: ProductVariant) -> str:
    sku = base = f"MB-{variant.pk:06d}"
    suffix = 1
    while ProductVariant.objects.filter(sku__iexact=sku).exclude(pk=variant.pk).exists():
        suffix += 1
        sku = f"{base}-{suffix}"
    return sku


def _log_price(
    variant, branch, old: Decimal | None, new: Decimal | None, actor, is_online=False
) -> None:
    if old != new:
        PriceHistory.objects.create(
            variant=variant, branch=branch, old_price=old, new_price=new, actor=actor,
            is_online=is_online,
        )  # fmt: skip


def _save_branch_price(variant, branch, price: Decimal | None, actor) -> None:
    current = BranchPrice.objects.filter(variant=variant, branch=branch).first()
    _log_price(variant, branch, current.price if current else None, price, actor)
    if price is None:
        if current:
            current.delete()
    else:
        BranchPrice.objects.update_or_create(
            variant=variant, branch=branch, defaults={"price": price}
        )


@transaction.atomic
def save_variants(product: Product, items: list[dict], actor) -> None:
    """`id` bor variant yangilanadi, yo'g'i qo'shiladi, ro'yxatda yo'g'iga tegilmaydi."""
    existing = {variant.pk: variant for variant in product.variants.select_for_update()}
    for item in items:
        data = dict(item)
        branch_prices = data.pop("branch_prices", [])
        variant = existing.get(data.pop("id", None)) or ProductVariant(product=product)
        old_price, old_online = variant.price, variant.online_price
        if not data.get("sku"):
            data.pop("sku", None)
        for field, value in data.items():
            setattr(variant, field, value)
        needs_sku = not variant.sku
        if needs_sku:
            variant.sku = f"tmp-{id(variant)}-{product.pk}"
        variant.save()
        if needs_sku:
            variant.sku = _free_sku(variant)
            variant.save(update_fields=["sku"])
        _log_price(variant, None, old_price, variant.price, actor)
        _log_price(variant, None, old_online, variant.online_price, actor, is_online=True)
        for entry in branch_prices:
            _save_branch_price(variant, entry["branch"], entry["price"], actor)


def _webp(image: Image.Image) -> ContentFile:
    buffer = BytesIO()
    image.save(buffer, "WEBP", quality=85)
    return ContentFile(buffer.getvalue())


def small_copy(image: Image.Image) -> ContentFile:
    """Katalog kartochkasi uchun kichik nusxa: telefonda sahifa tez ochiladi."""
    small = image.copy()
    small.thumbnail((640, 640))
    return _webp(small)


def add_image(product: Product, upload) -> ProductImage:
    """Rasmni kichraytirib WebP qiladi. EXIF (jumladan GPS) olib tashlanadi."""
    upload.seek(0)
    image = ImageOps.exif_transpose(Image.open(upload))
    image = image.convert("RGBA" if image.has_transparency_data else "RGB")
    image.thumbnail((2000, 2000))
    last = product.images.aggregate(last=Max("position"))["last"]
    result = ProductImage(product=product, position=0 if last is None else last + 1)
    result.file.save("image.webp", _webp(image), save=False)
    result.thumbnail.save("small.webp", small_copy(image), save=True)
    return result


@transaction.atomic
def make_primary(image: ProductImage) -> None:
    others = image.product.images.exclude(pk=image.pk)
    for position, item in enumerate([image, *others]):
        ProductImage.objects.filter(pk=item.pk).update(position=position)
