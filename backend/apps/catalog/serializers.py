from rest_framework import serializers

from apps.accounts.models import User

from . import services
from .models import (
    BranchPrice,
    Brand,
    Category,
    PriceHistory,
    Product,
    ProductImage,
    ProductVariant,
)

MAX_IMAGE_BYTES = 10 * 1024 * 1024
MAX_IMAGE_PIXELS = 50_000_000
IMAGE_FORMATS = {"JPEG", "PNG", "WEBP"}


def ensure_unique(queryset, instance, message: str, **lookup) -> None:
    if instance:
        queryset = queryset.exclude(pk=instance.pk)
    if queryset.filter(**lookup).exists():
        raise serializers.ValidationError(message)


class CategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = ["id", "name", "parent", "position"]

    def validate(self, attrs):
        parent = attrs.get("parent", getattr(self.instance, "parent", None))
        name = attrs.get("name", getattr(self.instance, "name", ""))
        if self.instance and parent and parent.pk in self.instance.subtree_ids():
            raise serializers.ValidationError(
                {"parent": ["Kategoriyani o'zining ichiga joylab bo'lmaydi."]}
            )
        try:
            ensure_unique(
                Category.objects.filter(parent=parent),
                self.instance,
                "Shu nomli kategoriya bor.",
                name__iexact=name,
            )
        except serializers.ValidationError as error:
            raise serializers.ValidationError({"name": error.detail}) from error
        return attrs


class BrandSerializer(serializers.ModelSerializer):
    class Meta:
        model = Brand
        fields = ["id", "name"]

    def validate_name(self, value):
        ensure_unique(
            Brand.objects.all(), self.instance, "Shu nomli brend bor.", name__iexact=value
        )
        return value


class BranchPriceSerializer(serializers.ModelSerializer):
    branch_name = serializers.CharField(source="branch.name", read_only=True)
    price = serializers.DecimalField(
        max_digits=18, decimal_places=2, min_value=0, allow_null=True, help_text="null: bekor"
    )

    class Meta:
        model = BranchPrice
        fields = ["branch", "branch_name", "price"]


class VariantSerializer(serializers.ModelSerializer):
    id = serializers.IntegerField(required=False)
    sku = serializers.CharField(max_length=50, required=False, allow_blank=True)
    barcode = serializers.CharField(
        max_length=50, required=False, allow_blank=True, allow_null=True
    )
    branch_prices = serializers.SerializerMethodField()

    class Meta:
        model = ProductVariant
        fields = [
            "id", "sku", "barcode", "color", "material", "length_mm", "width_mm", "height_mm",
            "price", "online_price", "min_stock", "is_active", "branch_prices",
        ]  # fmt: skip
        extra_kwargs = {"price": {"min_value": 0}, "online_price": {"min_value": 1}}

    def get_branch_prices(self, variant) -> list[dict]:
        user: User = self.context["request"].user
        own = self.context.setdefault(
            "own_branches",
            None if user.is_super_admin else set(user.assignments.values_list("branch", flat=True)),
        )
        prices = [p for p in variant.branch_prices.all() if own is None or p.branch_id in own]
        return BranchPriceSerializer(prices, many=True).data

    def to_internal_value(self, data):
        result = super().to_internal_value(data)
        if "branch_prices" in data:
            prices = BranchPriceSerializer(data=data["branch_prices"], many=True)
            if not prices.is_valid():
                raise serializers.ValidationError({"branch_prices": prices.errors})
            result["branch_prices"] = prices.validated_data
        if "barcode" in result:
            result["barcode"] = result["barcode"] or None
        return result


class ProductImageSerializer(serializers.ModelSerializer):
    url = serializers.CharField(source="file.url", read_only=True)

    class Meta:
        model = ProductImage
        fields = ["id", "url"]


class ImageUploadSerializer(serializers.Serializer):
    file = serializers.ImageField()

    def validate_file(self, value):
        if value.size > MAX_IMAGE_BYTES:
            raise serializers.ValidationError("Rasm 10 MB dan oshmasin.")
        if value.image.format not in IMAGE_FORMATS:
            raise serializers.ValidationError("Faqat JPG, PNG yoki WebP rasm yuklang.")
        if value.image.width * value.image.height > MAX_IMAGE_PIXELS:
            raise serializers.ValidationError("Rasm o'lchami juda katta.")
        return value


class ProductSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source="category.name", read_only=True)
    brand_name = serializers.CharField(source="brand.name", default=None, read_only=True)
    variants = VariantSerializer(many=True, required=False)
    images = ProductImageSerializer(many=True, read_only=True)

    class Meta:
        model = Product
        fields = [
            "id", "name", "category", "category_name", "brand", "brand_name", "model",
            "description", "is_active", "is_online", "variants", "images", "created_at",
        ]  # fmt: skip

    def validate_variants(self, items):
        own = set(self.instance.variants.values_list("pk", flat=True)) if self.instance else set()
        errors: list[dict] = [{} for _ in items]
        seen_ids: set[int] = set()
        for field, message in (("sku", "Bu SKU band."), ("barcode", "Bu shtrix-kod band.")):
            seen: set[str] = set()
            for index, item in enumerate(items):
                value = item.get(field)
                if not value:
                    continue
                taken = ProductVariant.objects.filter(**{f"{field}__iexact": value})
                if value.lower() in seen or taken.exclude(pk=item.get("id")).exists():
                    errors[index][field] = [message]
                seen.add(value.lower())
        for index, item in enumerate(items):
            pk = item.get("id")
            if pk is not None and (pk not in own or pk in seen_ids):
                errors[index]["id"] = ["Bu variant ushbu mahsulotga tegishli emas."]
            elif pk is None and "price" not in item:
                errors[index]["price"] = ["Narxni kiriting."]
            seen_ids.add(pk)
        if any(errors):
            raise serializers.ValidationError(errors)
        return items

    def validate(self, attrs):
        if not self.instance and not attrs.get("variants"):
            raise serializers.ValidationError({"variants": ["Kamida bitta variant kiriting."]})
        return attrs

    def _save(self, product, variants):
        services.save_variants(product, variants, self.context["request"].user)
        services.refresh_search_text(ProductVariant.objects.filter(product=product))

    def create(self, validated_data):
        variants = validated_data.pop("variants")
        product = super().create(validated_data)
        self._save(product, variants)
        return product

    def update(self, product, validated_data):
        variants = validated_data.pop("variants", [])
        product = super().update(product, validated_data)
        self._save(product, variants)
        return product


class VariantImageMixin(serializers.Serializer):
    """Variant qatoridagi kichik rasm. So'rovda `product__images` oldindan yuklangan bo'lsin."""

    image = serializers.SerializerMethodField()

    def get_image(self, variant) -> str | None:
        images = variant.product.images.all()
        return images[0].small_url if images else None


class VariantOptionSerializer(VariantImageMixin, serializers.ModelSerializer):
    class Meta:
        model = ProductVariant
        fields = ["id", "sku", "barcode", "display_name", "image"]


class PriceHistorySerializer(serializers.ModelSerializer):
    variant_name = serializers.CharField(source="variant.display_name", read_only=True)
    sku = serializers.CharField(source="variant.sku", read_only=True)
    branch_name = serializers.CharField(source="branch.name", default=None, read_only=True)
    actor_name = serializers.CharField(source="actor.display_name", read_only=True)

    class Meta:
        model = PriceHistory
        fields = [
            "id", "created_at", "variant", "variant_name", "sku",
            "branch_name", "is_online", "old_price", "new_price", "actor_name",
        ]  # fmt: skip
