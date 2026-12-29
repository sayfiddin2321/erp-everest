from pathlib import PurePath

from django.utils import timezone
from rest_framework import serializers

from apps.accounts.catalog import Perm
from apps.catalog.models import ProductVariant
from apps.catalog.serializers import VariantImageMixin, ensure_unique

from . import services
from .models import (
    Document,
    PurchaseAttachment,
    PurchaseItem,
    PurchaseReceipt,
    StockCount,
    StockCountItem,
    StockMovement,
    Supplier,
    WriteOff,
    WriteOffItem,
)

MAX_FILE_BYTES = 10 * 1024 * 1024
MAX_QUANTITY = 1_000_000
SIGNATURES = {
    ".pdf": (b"%PDF",),
    ".jpg": (b"\xff\xd8\xff",),
    ".jpeg": (b"\xff\xd8\xff",),
    ".png": (b"\x89PNG",),
}


def sees_cost(context) -> bool:
    return context["request"].user.has_grant(Perm.COST_VIEW)


class CostFieldsMixin:
    """cost.view ruxsati bo'lmasa, tannarx maydonlari javobga umuman qo'shilmaydi."""

    cost_fields: tuple[str, ...] = ()

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if not sees_cost(self.context):
            for field in self.cost_fields:
                data.pop(field, None)
        return data


class SupplierSerializer(serializers.ModelSerializer):
    debt = serializers.SerializerMethodField(
        help_text="Bizning qarzimiz, manfiy bo'lsa avans. Ruxsat bo'lmasa null"
    )

    class Meta:
        model = Supplier
        fields = ["id", "name", "phone", "address", "note", "is_active", "debt"]

    def get_debt(self, supplier) -> str | None:
        if not self.context["request"].user.has_grant(Perm.SUPPLIER_PAY):
            return None
        return f"{getattr(supplier, 'debt', 0):.2f}"

    def validate_name(self, value):
        ensure_unique(
            Supplier.objects.all(),
            self.instance,
            "Shu nomli yetkazib beruvchi bor.",
            name__iexact=value,
        )
        return value


class ItemSerializer(CostFieldsMixin, serializers.ModelSerializer):
    variant = serializers.PrimaryKeyRelatedField(
        queryset=ProductVariant.objects.select_related("product")
    )
    variant_name = serializers.CharField(source="variant.display_name", read_only=True)
    sku = serializers.CharField(source="variant.sku", read_only=True)


QUANTITY = {"min_value": 1, "max_value": MAX_QUANTITY}


class PurchaseItemSerializer(ItemSerializer):
    cost_fields = ("unit_price", "landed_cost")

    class Meta:
        model = PurchaseItem
        fields = ["variant", "variant_name", "sku", "quantity", "unit_price", "landed_cost"]
        read_only_fields = ["landed_cost"]
        extra_kwargs = {"quantity": QUANTITY, "unit_price": {"min_value": 0}}


class WriteOffItemSerializer(ItemSerializer):
    cost_fields = ("cost",)

    class Meta:
        model = WriteOffItem
        fields = ["variant", "variant_name", "sku", "quantity", "cost"]
        read_only_fields = ["cost"]
        extra_kwargs = {"quantity": QUANTITY}


class StockCountItemSerializer(ItemSerializer):
    cost_fields = ("cost",)

    class Meta:
        model = StockCountItem
        fields = ["variant", "variant_name", "sku", "expected", "actual", "cost"]
        read_only_fields = ["expected", "cost"]
        extra_kwargs = {"actual": {"max_value": MAX_QUANTITY}}


class DocumentSerializer(CostFieldsMixin, serializers.ModelSerializer):
    number = serializers.CharField(read_only=True)
    warehouse_name = serializers.CharField(source="warehouse.__str__", read_only=True)
    created_by_name = serializers.CharField(source="created_by.display_name", read_only=True)
    confirmed_by_name = serializers.CharField(
        source="confirmed_by.display_name", default=None, read_only=True
    )
    reversed_by_name = serializers.CharField(
        source="reversed_by.display_name", default=None, read_only=True
    )

    BASE_FIELDS = [
        "id", "number", "status", "warehouse", "warehouse_name", "note", "items",
        "created_by_name", "created_at", "confirmed_by_name", "confirmed_at",
        "reversed_by_name", "reversed_at", "reversal_reason",
    ]  # fmt: skip
    READ_ONLY = ["status", "created_at", "confirmed_at", "reversed_at", "reversal_reason"]

    def validate_warehouse(self, warehouse):
        user = self.context["request"].user
        if not user.accessible_warehouses().filter(pk=warehouse.pk).exists():
            raise serializers.ValidationError("Bu ombor sizga biriktirilmagan.")
        if not warehouse.is_active:
            raise serializers.ValidationError("Ombor faol emas.")
        return warehouse

    def validate_items(self, items):
        if len({item["variant"].pk for item in items}) != len(items):
            raise serializers.ValidationError("Bitta mahsulot ikki marta kiritilgan.")
        return items

    def prepare_items(self, document: Document, items: list[dict]) -> list[dict]:
        return items

    def _save_items(self, document, items):
        rows = self.prepare_items(document, items)
        document.items.all().delete()
        document.items.bulk_create(document.items.model(document=document, **row) for row in rows)

    def create(self, validated_data):
        items = validated_data.pop("items", [])
        document = super().create(validated_data)
        self._save_items(document, items)
        return document

    def update(self, document, validated_data):
        items = validated_data.pop("items", None)
        document = super().update(document, validated_data)
        if items is not None:
            self._save_items(document, items)
        return document


class AttachmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = PurchaseAttachment
        fields = ["id", "name"]


class AttachmentUploadSerializer(serializers.Serializer):
    file = serializers.FileField()

    def validate_file(self, value):
        if value.size > MAX_FILE_BYTES:
            raise serializers.ValidationError("Fayl 10 MB dan oshmasin.")
        signatures = SIGNATURES.get(PurePath(value.name).suffix.lower())
        head = value.read(8)
        value.seek(0)
        if not signatures or not head.startswith(signatures):
            raise serializers.ValidationError("Faqat PDF, JPG yoki PNG fayl yuklang.")
        return value


class PurchaseReceiptSerializer(DocumentSerializer):
    cost_fields = ("transport_cost", "other_cost", "goods_total", "total")

    supplier_name = serializers.CharField(source="supplier.name", read_only=True)
    items = PurchaseItemSerializer(many=True, required=False)
    attachments = AttachmentSerializer(many=True, read_only=True)
    goods_total = serializers.SerializerMethodField()
    total = serializers.SerializerMethodField()

    class Meta:
        model = PurchaseReceipt
        fields = [
            *DocumentSerializer.BASE_FIELDS, "supplier", "supplier_name", "date",
            "transport_cost", "other_cost", "goods_total", "total", "attachments",
        ]  # fmt: skip
        read_only_fields = DocumentSerializer.READ_ONLY
        extra_kwargs = {"transport_cost": {"min_value": 0}, "other_cost": {"min_value": 0}}

    def _goods(self, document):
        return sum((i.unit_price or 0) * i.quantity for i in document.items.all())

    def get_goods_total(self, document) -> str:
        return f"{self._goods(document):.2f}"

    def get_total(self, document) -> str:
        extra = document.transport_cost + document.other_cost
        return f"{self._goods(document) + extra:.2f}"

    def validate_date(self, value):
        if value > timezone.localdate():
            raise serializers.ValidationError("Kelajakdagi sanani tanlab bo'lmaydi.")
        return value

    def validate_supplier(self, value):
        unchanged = self.instance and self.instance.supplier_id == value.pk
        if not value.is_active and not unchanged:
            raise serializers.ValidationError("Yetkazib beruvchi faol emas.")
        return value

    def validate(self, attrs):
        if not sees_cost(self.context):
            attrs.pop("transport_cost", None)
            attrs.pop("other_cost", None)
        return attrs

    def prepare_items(self, document, items):
        if sees_cost(self.context):
            return items
        # Narxni ko'rmaydigan xodim tahrirlasa, boshqalar kiritgan narx yo'qolmaydi.
        prices = dict(document.items.values_list("variant_id", "unit_price"))
        return [{**item, "unit_price": prices.get(item["variant"].pk)} for item in items]


class WriteOffSerializer(DocumentSerializer):
    items = WriteOffItemSerializer(many=True, required=False)

    class Meta:
        model = WriteOff
        fields = [*DocumentSerializer.BASE_FIELDS, "reason"]
        read_only_fields = DocumentSerializer.READ_ONLY


class StockCountSerializer(DocumentSerializer):
    category_name = serializers.CharField(source="category.name", default=None, read_only=True)
    items = StockCountItemSerializer(many=True, required=False)

    class Meta:
        model = StockCount
        fields = [*DocumentSerializer.BASE_FIELDS, "category", "category_name"]
        read_only_fields = DocumentSerializer.READ_ONLY

    def validate(self, attrs):
        if self.instance:
            for field in ("warehouse", "category"):
                if field in attrs and attrs[field] != getattr(self.instance, field):
                    raise serializers.ValidationError(
                        {field: ["Boshlangan inventarizatsiyada o'zgartirib bo'lmaydi."]}
                    )
        return attrs

    def create(self, validated_data):
        validated_data.pop("items", None)
        document = super().create(validated_data)
        services.fill_count(document)
        return document

    def prepare_items(self, document, items):
        expected = dict(document.items.values_list("variant_id", "expected"))
        added = [i["variant"].pk for i in items if i["variant"].pk not in expected]
        expected |= {pk: 0 for pk in added}
        expected |= services.expected_quantities(document.warehouse_id, added)
        return [{**item, "expected": expected[item["variant"].pk]} for item in items]


class ReverseSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=255)


class RefreshResultSerializer(serializers.Serializer):
    changed = serializers.IntegerField()


class MovementSerializer(CostFieldsMixin, serializers.ModelSerializer):
    cost_fields = ("cost",)

    warehouse_name = serializers.CharField(source="warehouse.__str__", read_only=True)
    variant_name = serializers.CharField(source="variant.display_name", read_only=True)
    sku = serializers.CharField(source="variant.sku", read_only=True)
    actor_name = serializers.CharField(source="actor.display_name", read_only=True)
    is_reversal = serializers.SerializerMethodField()

    class Meta:
        model = StockMovement
        fields = [
            "id", "created_at", "warehouse", "warehouse_name", "variant", "variant_name", "sku",
            "kind", "is_reversal", "quantity", "cost", "balance_after",
            "document_id", "document_number", "actor_name",
        ]  # fmt: skip

    def get_is_reversal(self, movement) -> bool:
        return movement.reversal_of_id is not None


class StockPlaceSerializer(serializers.Serializer):
    warehouse = serializers.IntegerField(source="warehouse_id")
    warehouse_name = serializers.CharField(source="warehouse.__str__")
    on_hand = serializers.IntegerField()
    reserved = serializers.IntegerField()
    available = serializers.IntegerField()
    incoming = serializers.IntegerField()


class StockSerializer(CostFieldsMixin, VariantImageMixin, serializers.ModelSerializer):
    cost_fields = ("value",)

    display_name = serializers.CharField(read_only=True)
    category_name = serializers.CharField(source="product.category.name", read_only=True)
    on_hand = serializers.IntegerField(read_only=True)
    available = serializers.IntegerField(read_only=True)
    incoming = serializers.IntegerField(read_only=True)
    value = serializers.DecimalField(max_digits=18, decimal_places=2, read_only=True)
    is_low = serializers.BooleanField(read_only=True)
    places = StockPlaceSerializer(source="scoped_balances", many=True, read_only=True)

    class Meta:
        model = ProductVariant
        fields = [
            "id", "product", "image", "display_name", "sku", "barcode", "category_name", "price",
            "min_stock", "on_hand", "available", "incoming", "value", "is_low", "places",
        ]  # fmt: skip


class StockPlaceOptionSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    label = serializers.CharField()
    is_own = serializers.BooleanField()


class StockSummarySerializer(CostFieldsMixin, serializers.Serializer):
    cost_fields = ("value",)

    products = serializers.IntegerField()
    units = serializers.IntegerField()
    low = serializers.IntegerField()
    incoming = serializers.IntegerField()
    value = serializers.DecimalField(max_digits=18, decimal_places=2)
