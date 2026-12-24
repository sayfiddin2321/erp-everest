from rest_framework import serializers

from .models import Branch, Warehouse


def has_stock(**lookup) -> bool:
    from apps.inventory.models import StockBalance

    return StockBalance.objects.filter(on_hand__gt=0, **lookup).exists()


def has_open_transfers(**lookup) -> bool:
    from apps.transfers.models import StockTransfer

    return StockTransfer.objects.touching(Warehouse.objects.filter(**lookup)).open().exists()


def has_money(branch) -> bool:
    from apps.finance.models import MoneyAccount

    return MoneyAccount.objects.filter(branch=branch, balance__gt=0).exists()


class WarehouseSerializer(serializers.ModelSerializer):
    branch_name = serializers.CharField(source="branch.name", read_only=True)

    class Meta:
        model = Warehouse
        fields = ["id", "branch", "branch_name", "name", "address", "is_default", "is_active"]
        read_only_fields = ["is_default"]

    def validate_branch(self, branch):
        if self.instance and self.instance.branch_id != branch.pk:
            raise serializers.ValidationError("Omborni boshqa filialga o'tkazib bo'lmaydi.")
        return branch

    def validate(self, attrs):
        if self.instance and self.instance.is_default and attrs.get("is_active") is False:
            raise serializers.ValidationError({"is_active": ["Asosiy omborni yopib bo'lmaydi."]})
        if self.instance and attrs.get("is_active") is False and has_stock(warehouse=self.instance):
            raise serializers.ValidationError(
                {"is_active": ["Omborda mahsulot bor, avval uni bo'shating."]}
            )
        if (
            self.instance
            and attrs.get("is_active") is False
            and has_open_transfers(pk=self.instance.pk)
        ):
            raise serializers.ValidationError(
                {"is_active": ["Yakunlanmagan ko'chirish bor, avval uni tugating."]}
            )
        branch = attrs.get("branch") or self.instance.branch
        name = attrs.get("name")
        if name:
            same = Warehouse.objects.filter(branch=branch, name__iexact=name)
            if self.instance:
                same = same.exclude(pk=self.instance.pk)
            if same.exists():
                raise serializers.ValidationError(
                    {"name": ["Bu filialda shu nomli ombor allaqachon bor."]}
                )
        return attrs


class BranchSerializer(serializers.ModelSerializer):
    manager_name = serializers.CharField(
        source="manager.display_name", default=None, read_only=True
    )
    warehouses = WarehouseSerializer(many=True, read_only=True)

    class Meta:
        model = Branch
        fields = [
            "id",
            "name",
            "code",
            "kind",
            "address",
            "phone",
            "manager",
            "manager_name",
            "is_active",
            "warehouses",
        ]

    def _ensure_unique(self, field: str, value: str, message: str) -> str:
        same = Branch.objects.filter(**{f"{field}__iexact": value})
        if self.instance:
            same = same.exclude(pk=self.instance.pk)
        if same.exists():
            raise serializers.ValidationError(message)
        return value

    def validate_name(self, value):
        return self._ensure_unique("name", value, "Shu nomli filial allaqachon bor.")

    def validate_code(self, value):
        return self._ensure_unique("code", value, "Bu kod band.")

    def validate_is_active(self, value):
        if self.instance and not value and has_stock(warehouse__branch=self.instance):
            raise serializers.ValidationError("Filialda mahsulot bor, avval uni bo'shating.")
        if self.instance and not value and has_open_transfers(branch=self.instance):
            raise serializers.ValidationError("Yakunlanmagan ko'chirish bor, avval uni tugating.")
        if self.instance and not value and has_money(self.instance):
            raise serializers.ValidationError("Filial hisobida pul bor, avval uni o'tkazing.")
        return value

    def create(self, validated_data):
        # perform_create tranzaksiyasi ichida: filial omborsiz qolmaydi.
        branch = super().create(validated_data)
        Warehouse.objects.create(branch=branch, name="Asosiy ombor", is_default=True)
        return branch
