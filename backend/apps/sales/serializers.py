from calendar import monthrange
from decimal import Decimal

from django.utils import timezone
from rest_framework import serializers

from apps.accounts.catalog import Perm
from apps.catalog.models import ProductVariant
from apps.catalog.serializers import VariantImageMixin
from apps.finance.models import Method
from apps.finance.serializers import AMOUNT, POSITIVE
from apps.inventory.serializers import QUANTITY, CostFieldsMixin, ItemSerializer
from apps.locations.models import Warehouse

from .models import Customer, Payment, Sale, SaleItem, SaleReturn
from .services import Checkout


def normalize_phone(value: str) -> str:
    digits = "".join(filter(str.isdigit, value))
    if len(digits) == 9:
        digits = f"998{digits}"
    valid = 10 <= len(digits) <= 15 and (not digits.startswith("998") or len(digits) == 12)
    if not valid:
        raise serializers.ValidationError("Telefon raqamini to'liq kiriting: +998 90 123 45 67.")
    return f"+{digits}"


class CustomerSerializer(serializers.ModelSerializer):
    phone = serializers.CharField(max_length=30)
    debt = serializers.SerializerMethodField(help_text="Sizga ochiq filiallardagi qarzi")

    class Meta:
        model = Customer
        fields = ["id", "name", "phone", "address", "note", "debt"]

    def get_debt(self, customer) -> str:
        return f"{getattr(customer, 'debt', 0):.2f}"

    def validate_phone(self, value):
        phone = normalize_phone(value)
        same = Customer.objects.filter(phone=phone)
        if self.instance:
            same = same.exclude(pk=self.instance.pk)
        existing = same.first()
        if existing:
            raise serializers.ValidationError(f"Bu raqam ro'yxatda bor: {existing.name}.")
        return phone


class OtherWarehouseStockSerializer(serializers.Serializer):
    warehouse = serializers.IntegerField()
    warehouse_name = serializers.CharField()
    available = serializers.IntegerField()


class SaleProductSerializer(VariantImageMixin, serializers.ModelSerializer):
    price = serializers.DecimalField(**AMOUNT, source="branch_price")
    available = serializers.IntegerField()
    other_warehouses = OtherWarehouseStockSerializer(many=True, read_only=True, default=list)

    class Meta:
        model = ProductVariant
        fields = [
            "id", "display_name", "image", "sku", "barcode", "price", "available",
            "other_warehouses",
        ]  # fmt: skip


class SaleItemSerializer(ItemSerializer):
    cost_fields = ("cost",)

    class Meta:
        model = SaleItem
        fields = [
            "id", "variant", "variant_name", "sku", "quantity", "unit_price", "total", "cost",
            "returned_quantity", "returned_total",
        ]  # fmt: skip


class PaymentSerializer(serializers.ModelSerializer):
    number = serializers.CharField(read_only=True)
    created_by_name = serializers.CharField(source="created_by.display_name", read_only=True)

    class Meta:
        model = Payment
        fields = [
            "id", "number", "method", "amount", "created_by_name", "created_at",
            "reversed_at", "reversal_reason",
        ]  # fmt: skip


class SaleReturnSerializer(CostFieldsMixin, serializers.ModelSerializer):
    cost_fields = ("cost",)

    number = serializers.CharField(read_only=True)
    created_by_name = serializers.CharField(source="created_by.display_name", read_only=True)
    items = serializers.SerializerMethodField()

    class Meta:
        model = SaleReturn
        fields = [
            "id", "number", "reason", "total", "cost", "refunded", "method", "items",
            "created_by_name", "created_at",
        ]  # fmt: skip

    def get_items(self, document) -> list[str]:
        return [
            f"{row.sale_item.variant.display_name}: {row.quantity} ta"
            for row in document.items.all()
        ]


class SaleSerializer(CostFieldsMixin, serializers.ModelSerializer):
    cost_fields = ("cost", "profit")

    number = serializers.CharField(read_only=True)
    warehouse_name = serializers.CharField(source="warehouse.__str__", read_only=True)
    customer_name = serializers.CharField(source="customer.name", default=None, read_only=True)
    customer_phone = serializers.CharField(source="customer.phone", default=None, read_only=True)
    created_by_name = serializers.CharField(source="created_by.display_name", read_only=True)
    decided_by_name = serializers.CharField(
        source="decided_by.display_name", default=None, read_only=True
    )
    items = SaleItemSerializer(many=True, read_only=True)
    debt = serializers.DecimalField(**AMOUNT, read_only=True)
    is_overdue = serializers.SerializerMethodField()
    profit = serializers.SerializerMethodField(help_text="Yalpi foyda, qaytarishlardan keyin")

    class Meta:
        model = Sale
        fields = [
            "id", "number", "status", "warehouse", "warehouse_name", "customer", "customer_name",
            "customer_phone", "items", "subtotal", "discount", "service_fee",
            "total", "paid", "returned_total",
            "debt", "due_date", "is_overdue", "cost", "profit", "note", "created_by",
            "created_by_name", "created_at", "decided_by_name", "decision_note", "completed_at",
        ]  # fmt: skip

    def get_is_overdue(self, sale) -> bool:
        return bool(sale.debt and sale.due_date and sale.due_date < timezone.localdate())

    def get_profit(self, sale) -> str | None:
        return None if sale.cost is None else f"{gross_profit(sale):.2f}"


def gross_profit(sale: Sale) -> Decimal:
    return (sale.total - sale.returned_total) - (sale.cost - sale.returned_cost)


class SaleDetailSerializer(SaleSerializer):
    payments = PaymentSerializer(many=True, read_only=True)
    returns = SaleReturnSerializer(many=True, read_only=True)
    order = serializers.SerializerMethodField(help_text="Onlayn buyurtma id si")
    net_profit = serializers.SerializerMethodField(
        help_text="Taxminiy: filialning shu oydagi xarajatlari tushumga mutanosib bo'lingan"
    )

    class Meta(SaleSerializer.Meta):
        fields = [*SaleSerializer.Meta.fields, "payments", "returns", "order", "net_profit"]

    def get_order(self, sale) -> int | None:
        order = getattr(sale, "order", None)
        return order and order.pk

    def get_net_profit(self, sale) -> str | None:
        from apps.finance.selectors import profit

        user = self.context["request"].user
        if sale.cost is None or not (
            user.has_grant(Perm.COST_VIEW) and user.has_grant(Perm.REPORT_VIEW)
        ):
            return None
        day = timezone.localdate(sale.completed_at)
        last = day.replace(day=monthrange(day.year, day.month)[1])
        [month] = profit([sale.warehouse.branch], day.replace(day=1), last)
        if month["revenue"] <= 0:
            return None
        share = month["expenses"] * (sale.total - sale.returned_total) / month["revenue"]
        return f"{gross_profit(sale) - share:.2f}"


class PaymentLineSerializer(serializers.Serializer):
    method = serializers.ChoiceField(choices=Method.choices)
    amount = serializers.DecimalField(**POSITIVE)


class CheckoutSerializer(serializers.Serializer):
    customer = serializers.PrimaryKeyRelatedField(
        queryset=Customer.objects.all(), required=False, allow_null=True, default=None
    )
    payments = PaymentLineSerializer(many=True)
    due_date = serializers.DateField(required=False, allow_null=True, default=None)

    def validate_payments(self, value):
        if len({line["method"] for line in value}) != len(value):
            raise serializers.ValidationError("Bitta to'lov usuli ikki marta ko'rsatilgan.")
        return value

    def checkout(self) -> Checkout:
        data = self.validated_data
        return Checkout(
            [(line["method"], line["amount"]) for line in data["payments"]], data["due_date"]
        )


class SaleLineSerializer(serializers.Serializer):
    variant = serializers.PrimaryKeyRelatedField(
        queryset=ProductVariant.objects.select_related("product")
    )
    quantity = serializers.IntegerField(**QUANTITY)
    unit_price = serializers.DecimalField(
        **POSITIVE, required=False, allow_null=True, default=None
    )


class SaleCreateSerializer(CheckoutSerializer):
    warehouse = serializers.PrimaryKeyRelatedField(
        queryset=Warehouse.objects.select_related("branch")
    )
    items = SaleLineSerializer(many=True, allow_empty=False)
    discount = serializers.DecimalField(**AMOUNT, min_value=0, default=Decimal(0))
    expected_total = serializers.DecimalField(
        **AMOUNT, min_value=0, help_text="Xaridorga aytilgan yakuniy summa"
    )
    note = serializers.CharField(max_length=2000, required=False, allow_blank=True, default="")

    def validate_warehouse(self, warehouse):
        user = self.context["request"].user
        if not user.accessible_warehouses().filter(pk=warehouse.pk).exists():
            raise serializers.ValidationError("Bu ombor sizga biriktirilmagan.")
        return warehouse

    def validate_items(self, items):
        if len({item["variant"].pk for item in items}) != len(items):
            raise serializers.ValidationError("Bitta mahsulot ikki marta kiritilgan.")
        return items


class ReturnLineSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    quantity = serializers.IntegerField(**QUANTITY)


class ReturnCreateSerializer(serializers.Serializer):
    items = ReturnLineSerializer(many=True, allow_empty=False)
    method = serializers.ChoiceField(
        choices=Method.choices, required=False, allow_blank=True, default=""
    )
    reason = serializers.CharField(max_length=255)


class DecisionSerializer(serializers.Serializer):
    approved = serializers.BooleanField()
    note = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")

    def validate(self, attrs):
        if not attrs["approved"] and not attrs["note"]:
            raise serializers.ValidationError({"note": ["Rad etish sababini yozing."]})
        return attrs


class SaleTodoSerializer(serializers.Serializer):
    approve = serializers.IntegerField(help_text="Super Admin: chegirmani tasdiqlash")
    complete = serializers.IntegerField(help_text="O'zining tasdiqlangan, yakunlanmagan sotuvi")


class DebtSummarySerializer(serializers.Serializer):
    total = serializers.DecimalField(**AMOUNT)
    overdue = serializers.DecimalField(**AMOUNT)
