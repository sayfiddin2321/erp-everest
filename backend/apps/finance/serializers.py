from django.utils import timezone
from rest_framework import serializers

from apps.inventory.models import Supplier
from apps.locations.models import Branch

from .models import CashClosing, Expense, Method, MoneyEntry, SupplierPayment

AMOUNT = {"max_digits": 18, "decimal_places": 2}
POSITIVE = {**AMOUNT, "min_value": 1}
OPERATION_KINDS = [("deposit", "Kiritish"), ("withdraw", "Olish")]


class OwnBranchField(serializers.PrimaryKeyRelatedField):
    """Faqat foydalanuvchiga biriktirilgan filial."""

    default_error_messages = {"does_not_exist": "Bu filial sizga biriktirilmagan."}

    def __init__(self, **kwargs):
        super().__init__(queryset=Branch.objects.all(), **kwargs)

    def get_queryset(self):
        return self.context["request"].user.accessible_branches().filter(is_active=True)


class MoneyDocumentSerializer(serializers.ModelSerializer):
    number = serializers.CharField(read_only=True)
    branch = OwnBranchField()
    branch_name = serializers.CharField(source="branch.name", read_only=True)
    amount = serializers.DecimalField(**POSITIVE)
    created_by_name = serializers.CharField(source="created_by.display_name", read_only=True)
    reversed_by_name = serializers.CharField(
        source="reversed_by.display_name", default=None, read_only=True
    )

    BASE_FIELDS = [
        "id", "number", "branch", "branch_name", "method", "amount", "note",
        "created_by_name", "created_at", "reversed_by_name", "reversed_at", "reversal_reason",
    ]  # fmt: skip
    READ_ONLY = ["created_at", "reversed_at", "reversal_reason"]


class ExpenseSerializer(MoneyDocumentSerializer):
    class Meta:
        model = Expense
        fields = [*MoneyDocumentSerializer.BASE_FIELDS, "category", "date"]
        read_only_fields = MoneyDocumentSerializer.READ_ONLY

    def validate_date(self, value):
        if value > timezone.localdate():
            raise serializers.ValidationError("Kelajakdagi sanani tanlab bo'lmaydi.")
        return value

    def validate(self, attrs):
        if attrs["category"] == Expense.Category.OTHER and not attrs.get("note"):
            raise serializers.ValidationError({"note": ["Nimaga sarflanganini yozing."]})
        return attrs


class SupplierPaymentSerializer(MoneyDocumentSerializer):
    supplier = serializers.PrimaryKeyRelatedField(queryset=Supplier.objects.all())
    supplier_name = serializers.CharField(source="supplier.name", read_only=True)

    class Meta:
        model = SupplierPayment
        fields = [*MoneyDocumentSerializer.BASE_FIELDS, "supplier", "supplier_name"]
        read_only_fields = MoneyDocumentSerializer.READ_ONLY


class MoneyEntrySerializer(serializers.ModelSerializer):
    branch_name = serializers.CharField(source="account.branch.name", read_only=True)
    method = serializers.ChoiceField(source="account.method", choices=Method, read_only=True)
    actor_name = serializers.CharField(source="actor.display_name", read_only=True)

    class Meta:
        model = MoneyEntry
        fields = [
            "id", "created_at", "branch_name", "method", "kind", "amount", "balance_after",
            "is_reversal", "document_id", "document_number", "note", "actor_name",
        ]  # fmt: skip


class BranchCashSerializer(serializers.Serializer):
    branch = serializers.IntegerField()
    branch_name = serializers.CharField()
    cash = serializers.DecimalField(**AMOUNT)
    card = serializers.DecimalField(**AMOUNT)
    bank = serializers.DecimalField(**AMOUNT)
    closed_at = serializers.DateTimeField(allow_null=True, help_text="Naqd kassa oxirgi yopilgan")


class CashOperationSerializer(serializers.Serializer):
    kind = serializers.ChoiceField(choices=OPERATION_KINDS)
    branch = OwnBranchField()
    method = serializers.ChoiceField(choices=Method.choices)
    amount = serializers.DecimalField(**POSITIVE)
    note = serializers.CharField(max_length=255)


class CashMoveSerializer(serializers.Serializer):
    branch = OwnBranchField()
    method = serializers.ChoiceField(choices=Method.choices)
    to_branch = OwnBranchField()
    to_method = serializers.ChoiceField(choices=Method.choices)
    amount = serializers.DecimalField(**POSITIVE)
    note = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")

    def validate(self, attrs):
        if (attrs["branch"], attrs["method"]) == (attrs["to_branch"], attrs["to_method"]):
            raise serializers.ValidationError({"to_method": ["Boshqa hisobni tanlang."]})
        return attrs


class CashClosingSerializer(serializers.ModelSerializer):
    branch = OwnBranchField()
    number = serializers.CharField(read_only=True)
    difference = serializers.DecimalField(**AMOUNT, read_only=True)

    class Meta:
        model = CashClosing
        fields = ["number", "branch", "expected", "actual", "difference", "note"]
        extra_kwargs = {"actual": {"min_value": 0}}

    def validate(self, attrs):
        if attrs["actual"] != attrs["expected"] and not attrs.get("note"):
            raise serializers.ValidationError({"note": ["Farq sababini yozing."]})
        return attrs


class ProfitTotalsSerializer(serializers.Serializer):
    sales = serializers.IntegerField()
    revenue = serializers.DecimalField(**AMOUNT)
    cost = serializers.DecimalField(**AMOUNT)
    gross_profit = serializers.DecimalField(**AMOUNT)
    expenses = serializers.DecimalField(**AMOUNT)
    stock_result = serializers.DecimalField(
        **AMOUNT, help_text="Chiqim, inventarizatsiya va yo'lda yo'qolgan mahsulot"
    )
    cash_result = serializers.DecimalField(**AMOUNT, help_text="Kassa yopishdagi farqlar")
    net_profit = serializers.DecimalField(**AMOUNT)
    expenses_by_category = serializers.DictField(child=serializers.DecimalField(**AMOUNT))


class BranchProfitSerializer(ProfitTotalsSerializer):
    branch = serializers.IntegerField()
    branch_name = serializers.CharField()


class ProfitSerializer(serializers.Serializer):
    date_from = serializers.DateField()
    date_to = serializers.DateField()
    total = ProfitTotalsSerializer()
    branches = BranchProfitSerializer(many=True)


class PeriodSerializer(serializers.Serializer):
    date_from = serializers.DateField()
    date_to = serializers.DateField()
    branch = OwnBranchField(required=False)

    def validate(self, attrs):
        if attrs["date_from"] > attrs["date_to"]:
            raise serializers.ValidationError({"date_to": ["Boshlanish sanasidan oldin."]})
        return attrs
