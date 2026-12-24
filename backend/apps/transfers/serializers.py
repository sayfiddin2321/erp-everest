from rest_framework import serializers

from apps.accounts.catalog import Perm
from apps.inventory.selectors import visible_warehouses
from apps.inventory.serializers import MAX_QUANTITY, QUANTITY, ItemSerializer
from apps.locations.models import Warehouse

from . import access, services
from .models import StockTransfer, TransferEvent, TransferItem


def own_warehouses(context) -> set[int]:
    if "own_warehouses" not in context:
        user = context["request"].user
        context["own_warehouses"] = set(user.accessible_warehouses().values_list("pk", flat=True))
    return context["own_warehouses"]


class TransferPlaceSerializer(serializers.ModelSerializer):
    label = serializers.CharField(source="__str__", read_only=True)
    is_own = serializers.SerializerMethodField()

    class Meta:
        model = Warehouse
        fields = ["id", "label", "is_own"]

    def get_is_own(self, warehouse) -> bool:
        return warehouse.pk in own_warehouses(self.context)


class TransferItemSerializer(ItemSerializer):
    cost_fields = ("cost", "loss_cost")

    difference = serializers.IntegerField(read_only=True)
    available = serializers.SerializerMethodField(
        help_text="Jo'natuvchi omborda bo'sh qoldiq. Ko'rish ruxsati bo'lmasa null"
    )

    class Meta:
        model = TransferItem
        fields = [
            "id", "variant", "variant_name", "sku", "quantity", "approved_quantity",
            "received_quantity", "difference", "resolution", "available", "cost",
            "loss_cost",
        ]  # fmt: skip
        read_only_fields = [
            "approved_quantity", "received_quantity", "resolution", "cost", "loss_cost",
        ]  # fmt: skip
        extra_kwargs = {"quantity": QUANTITY}

    def get_available(self, item) -> int | None:
        if "visible_warehouses" not in self.context:
            user = self.context["request"].user
            visible = visible_warehouses(user) if user.has_grant(Perm.STOCK_VIEW) else ()
            own = own_warehouses(self.context)
            self.context["visible_warehouses"] = {*own, *(place.pk for place in visible)}
        if item.transfer.source_id not in self.context["visible_warehouses"]:
            return None
        return getattr(item, "available", None)


class TransferEventSerializer(serializers.ModelSerializer):
    actor_name = serializers.CharField(source="actor.display_name", read_only=True)

    class Meta:
        model = TransferEvent
        fields = ["id", "action", "comment", "actor_name", "created_at"]


class TransferSerializer(serializers.ModelSerializer):
    number = serializers.CharField(read_only=True)
    source_name = serializers.CharField(source="source.__str__", read_only=True)
    destination_name = serializers.CharField(source="destination.__str__", read_only=True)
    created_by_name = serializers.CharField(source="created_by.display_name", read_only=True)
    items = TransferItemSerializer(many=True)
    events = TransferEventSerializer(many=True, read_only=True)
    actions = serializers.SerializerMethodField()

    class Meta:
        model = StockTransfer
        fields = [
            "id", "number", "status", "source", "source_name", "destination", "destination_name",
            "note", "items", "events", "actions", "created_by_name", "created_at",
        ]  # fmt: skip
        read_only_fields = ["status", "created_at"]

    def get_actions(self, transfer) -> list[str]:
        user = self.context["request"].user
        return access.allowed_now(user, transfer, own_warehouses(self.context))

    def validate_items(self, items):
        if len({item["variant"].pk for item in items}) != len(items):
            raise serializers.ValidationError("Bitta mahsulot ikki marta kiritilgan.")
        return items

    def validate(self, attrs):
        source = attrs.get("source", getattr(self.instance, "source", None))
        destination = attrs.get("destination", getattr(self.instance, "destination", None))
        if source == destination:
            raise serializers.ValidationError({"destination": ["Boshqa omborni tanlang."]})
        for field, place in (("source", source), ("destination", destination)):
            if not place.is_active:
                raise serializers.ValidationError({field: ["Ombor faol emas."]})
        if not {source.pk, destination.pk} & own_warehouses(self.context):
            raise serializers.ValidationError(
                "Omborlardan kamida bittasi sizga biriktirilgan bo'lishi kerak."
            )
        return attrs

    def _save_items(self, transfer, items):
        transfer.items.all().delete()
        TransferItem.objects.bulk_create(TransferItem(transfer=transfer, **item) for item in items)

    def create(self, validated_data):
        items = validated_data.pop("items")
        transfer = super().create(validated_data)
        self._save_items(transfer, items)
        services.log(transfer, "create", transfer.created_by)
        return transfer

    def update(self, transfer, validated_data):
        items = validated_data.pop("items", None)
        transfer = super().update(transfer, validated_data)
        if items is not None:
            self._save_items(transfer, items)
        return transfer


class CommentSerializer(serializers.Serializer):
    comment = serializers.CharField(max_length=400, required=False, allow_blank=True, default="")


class RejectSerializer(serializers.Serializer):
    comment = serializers.CharField(max_length=400)


class LineQuantitySerializer(serializers.Serializer):
    id = serializers.IntegerField()
    quantity = serializers.IntegerField(min_value=0, max_value=MAX_QUANTITY)


class QuantitiesSerializer(CommentSerializer):
    items = LineQuantitySerializer(many=True, required=False, default=list)

    def quantities(self) -> dict[int, int]:
        return {item["id"]: item["quantity"] for item in self.validated_data["items"]}


class ResolveSerializer(CommentSerializer):
    item = serializers.IntegerField()
    resolution = serializers.ChoiceField(choices=TransferItem.Resolution.choices)


class TodoSerializer(serializers.Serializer):
    approve = serializers.IntegerField()
    send = serializers.IntegerField()
    receive = serializers.IntegerField()
    resolve = serializers.IntegerField()
