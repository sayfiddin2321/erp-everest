from uuid import uuid4

from django.conf import settings
from django.contrib.postgres.indexes import GinIndex
from django.db import models
from django.db.models.functions import Lower

from apps.common.models import AppendOnlyModel


class Category(models.Model):
    name = models.CharField("Nomi", max_length=120)
    parent = models.ForeignKey(
        "self", null=True, blank=True, on_delete=models.PROTECT, related_name="children"
    )
    position = models.PositiveSmallIntegerField("Tartibi", default=0)

    class Meta:
        ordering = ["position", "name"]
        verbose_name = "Kategoriya"
        verbose_name_plural = "Kategoriyalar"
        constraints = [
            models.UniqueConstraint(
                "parent", Lower("name"), name="category_name_unique", nulls_distinct=False
            )
        ]

    def __str__(self):
        return self.name

    def subtree_ids(self) -> list[int]:
        children: dict[int | None, list[int]] = {}
        for pk, parent_id in Category.objects.order_by().values_list("pk", "parent_id"):
            children.setdefault(parent_id, []).append(pk)
        result, queue = [], [self.pk]
        while queue:
            current = queue.pop()
            result.append(current)
            queue.extend(children.get(current, []))
        return result


class Brand(models.Model):
    name = models.CharField("Nomi", max_length=120)

    class Meta:
        ordering = ["name"]
        verbose_name = "Brend"
        verbose_name_plural = "Brendlar"
        constraints = [models.UniqueConstraint(Lower("name"), name="brand_name_unique")]

    def __str__(self):
        return self.name


class Product(models.Model):
    name = models.CharField("Nomi", max_length=200)
    category = models.ForeignKey(Category, on_delete=models.PROTECT, related_name="products")
    brand = models.ForeignKey(
        Brand, null=True, blank=True, on_delete=models.PROTECT, related_name="products"
    )
    model = models.CharField("Modeli", max_length=120, blank=True)
    description = models.TextField("Tavsifi", blank=True, max_length=5000)
    is_active = models.BooleanField("Aktiv", default=True)
    is_online = models.BooleanField("Onlayn do'konda ko'rinadi", default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name", "id"]
        verbose_name = "Mahsulot"
        verbose_name_plural = "Mahsulotlar"

    def __str__(self):
        return self.name


class ProductVariant(models.Model):
    """Sotiladigan va omborda sanaladigan birlik. Oddiy mahsulotda bitta variant bo'ladi."""

    product = models.ForeignKey(Product, on_delete=models.PROTECT, related_name="variants")
    sku = models.CharField("SKU", max_length=50)
    barcode = models.CharField("Shtrix-kod", max_length=50, null=True, blank=True, unique=True)  # noqa: DJ001
    color = models.CharField("Rangi", max_length=60, blank=True)
    material = models.CharField("Materiali", max_length=60, blank=True)
    length_mm = models.PositiveIntegerField("Uzunligi, mm", null=True, blank=True)
    width_mm = models.PositiveIntegerField("Kengligi, mm", null=True, blank=True)
    height_mm = models.PositiveIntegerField("Balandligi, mm", null=True, blank=True)
    price = models.DecimalField("Umumiy sotuv narxi", max_digits=18, decimal_places=2)
    online_price = models.DecimalField(
        "Onlayn do'kon narxi",
        max_digits=18,
        decimal_places=2,
        null=True,
        blank=True,
        help_text="Bo'sh bo'lsa umumiy narx ishlaydi",
    )
    min_stock = models.PositiveIntegerField("Minimal qoldiq", default=0)
    is_active = models.BooleanField("Aktiv", default=True)
    search_text = models.TextField(editable=False, default="")

    class Meta:
        ordering = ["product__name", "id"]
        verbose_name = "Variant"
        verbose_name_plural = "Variantlar"
        constraints = [
            models.UniqueConstraint(Lower("sku"), name="variant_sku_unique"),
            models.CheckConstraint(condition=models.Q(price__gte=0), name="variant_price_gte_0"),
            models.CheckConstraint(
                condition=models.Q(online_price__gt=0), name="variant_online_price_gt_0"
            ),
        ]
        indexes = [
            GinIndex(fields=["search_text"], opclasses=["gin_trgm_ops"], name="variant_search_idx")
        ]

    def __str__(self):
        return self.display_name

    @property
    def display_name(self) -> str:
        details = ", ".join(filter(None, [self.color, self.material]))
        return f"{self.product.name} ({details})" if details else self.product.name


class BranchPrice(models.Model):
    variant = models.ForeignKey(
        ProductVariant, on_delete=models.CASCADE, related_name="branch_prices"
    )
    branch = models.ForeignKey(
        "locations.Branch", on_delete=models.PROTECT, related_name="product_prices"
    )
    price = models.DecimalField(max_digits=18, decimal_places=2)

    class Meta:
        ordering = ["branch_id"]
        constraints = [
            models.UniqueConstraint(fields=["variant", "branch"], name="branch_price_unique"),
            models.CheckConstraint(condition=models.Q(price__gte=0), name="branch_price_gte_0"),
        ]

    def __str__(self):
        return f"{self.variant_id} / {self.branch_id}: {self.price}"


class PriceHistory(AppendOnlyModel):
    """branch bo'sh bo'lsa umumiy (yoki onlayn) narx. new_price bo'sh bo'lsa narx bekor qilingan."""

    variant = models.ForeignKey(
        ProductVariant, on_delete=models.PROTECT, related_name="price_history"
    )
    branch = models.ForeignKey(
        "locations.Branch", null=True, on_delete=models.PROTECT, related_name="+"
    )
    is_online = models.BooleanField(default=False)
    old_price = models.DecimalField(max_digits=18, decimal_places=2, null=True)
    new_price = models.DecimalField(max_digits=18, decimal_places=2, null=True)
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self):
        return f"{self.variant_id}: {self.old_price} → {self.new_price}"


def image_path(instance, filename):
    return f"products/{instance.product_id}/{uuid4().hex}.webp"


class ProductImage(models.Model):
    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name="images")
    file = models.ImageField(upload_to=image_path)
    thumbnail = models.ImageField(upload_to=image_path, blank=True)
    position = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["position", "id"]

    def __str__(self):
        return self.file.name

    @property
    def small_url(self) -> str:
        return (self.thumbnail or self.file).url
