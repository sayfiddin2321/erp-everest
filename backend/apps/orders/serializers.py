from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.accounts.catalog import Perm
from apps.finance.serializers import AMOUNT
from apps.inventory.serializers import MAX_QUANTITY
from apps.locations.models import Branch, Warehouse
from apps.sales.serializers import PaymentLineSerializer

from .models import Order, OrderEvent, OrderItem, StoreSettings
from .selectors import places
from .services import OPEN, next_status


class StoreSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = StoreSettings
        fields = [
            "phone", "address", "work_hours", "telegram", "instagram",
            "about", "delivery", "returns",
        ]  # fmt: skip


class OrderItemSerializer(serializers.ModelSerializer):
    variant_name = serializers.CharField(source="variant.display_name", read_only=True)
    sku = serializers.CharField(source="variant.sku", read_only=True)
    total = serializers.DecimalField(**AMOUNT, read_only=True)

    class Meta:
        model = OrderItem
        fields = ["id", "variant", "variant_name", "sku", "quantity", "unit_price", "total"]


class OrderSerializer(serializers.ModelSerializer):
    number = serializers.CharField(read_only=True)
    pickup_branch_name = serializers.CharField(
        source="pickup_branch.name", default=None, read_only=True
    )
    warehouse_name = serializers.StringRelatedField(source="warehouse")
    items = OrderItemSerializer(many=True, read_only=True)
    next_status = serializers.SerializerMethodField(help_text="Ruxsat bo'lsa, keyingi bosqich")
    can_close = serializers.SerializerMethodField()

    class Meta:
        model = Order
        fields = [
            "id", "number", "status", "source", "name", "phone", "delivery_method", "address",
            "pickup_branch", "pickup_branch_name", "comment", "note", "warehouse",
            "warehouse_name", "customer", "sale", "items", "subtotal", "service_fee", "total",
            "created_at", "next_status", "can_close",
        ]  # fmt: skip

    def _manages(self) -> bool:
        return self.context["request"].user.has_grant(Perm.ORDER_MANAGE)

    def get_next_status(self, order) -> str | None:
        return next_status(order) if self._manages() else None

    def get_can_close(self, order) -> bool:
        return self._manages() and order.status in OPEN


class OrderEventSerializer(serializers.ModelSerializer):
    actor_name = serializers.CharField(source="actor.display_name", default=None, read_only=True)

    class Meta:
        model = OrderEvent
        fields = ["id", "status", "actor_name", "comment", "created_at"]


class PlaceSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()
    missing = serializers.ListField(child=serializers.CharField())


class OrderDetailSerializer(OrderSerializer):
    events = OrderEventSerializer(many=True, read_only=True)
    places = serializers.SerializerMethodField(help_text="Yangi buyurtma uchun mos omborlar")

    class Meta(OrderSerializer.Meta):
        fields = [*OrderSerializer.Meta.fields, "events", "places"]

    @extend_schema_field(PlaceSerializer(many=True))
    def get_places(self, order):
        if order.status != Order.Status.NEW or not self._manages():
            return []
        return PlaceSerializer(places(order, self.context["request"].user), many=True).data


class OrderLineEditSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    quantity = serializers.IntegerField(min_value=0, max_value=MAX_QUANTITY)


class OrderUpdateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150, required=False)
    address = serializers.CharField(max_length=255, required=False, allow_blank=True)
    note = serializers.CharField(max_length=1000, required=False, allow_blank=True)
    service_fee = serializers.DecimalField(**AMOUNT, min_value=0, required=False)
    delivery_method = serializers.ChoiceField(choices=Order.Delivery.choices, required=False)
    pickup_branch = serializers.PrimaryKeyRelatedField(
        queryset=Branch.objects.filter(is_active=True), required=False, allow_null=True
    )
    items = OrderLineEditSerializer(many=True, required=False)

    def changes(self) -> dict:
        data = dict(self.validated_data)
        if "items" in data:
            data["quantities"] = {item["id"]: item["quantity"] for item in data.pop("items")}
        return data


class ConfirmSerializer(serializers.Serializer):
    warehouse = serializers.PrimaryKeyRelatedField(
        queryset=Warehouse.objects.select_related("branch")
    )

    def validate_warehouse(self, warehouse):
        user = self.context["request"].user
        if not user.accessible_warehouses().filter(pk=warehouse.pk).exists():
            raise serializers.ValidationError("Bu ombor sizga biriktirilmagan.")
        return warehouse


class AdvanceSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=Order.Status.choices)


class CloseSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=255)


class OrderCheckoutSerializer(serializers.Serializer):
    payments = PaymentLineSerializer(many=True)
    due_date = serializers.DateField(required=False, allow_null=True, default=None)

    def validate_payments(self, value):
        if len({line["method"] for line in value}) != len(value):
            raise serializers.ValidationError("Bitta to'lov usuli ikki marta ko'rsatilgan.")
        return value


class OrderTodoSerializer(serializers.Serializer):
    new = serializers.IntegerField()
