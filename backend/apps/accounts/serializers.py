from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from . import services, two_factor
from .catalog import Perm
from .models import EmployeeAssignment, User


def check_password_strength(password: str, user: User) -> None:
    try:
        validate_password(password, user)
    except DjangoValidationError as error:
        raise serializers.ValidationError({"password": error.messages}) from error


class AssignmentSerializer(serializers.ModelSerializer):
    branch_name = serializers.CharField(source="branch.name", read_only=True)
    warehouse_name = serializers.CharField(source="warehouse.name", default=None, read_only=True)

    class Meta:
        model = EmployeeAssignment
        fields = ["branch", "branch_name", "warehouse", "warehouse_name"]

    def validate(self, attrs):
        warehouse = attrs.get("warehouse")
        if warehouse and warehouse.branch_id != attrs["branch"].pk:
            raise serializers.ValidationError(
                {"warehouse": ["Ombor tanlangan filialga tegishli emas."]}
            )
        return attrs


class MeSerializer(serializers.ModelSerializer):
    permissions = serializers.ListField(
        source="effective_permissions", child=serializers.CharField(), read_only=True
    )
    assignments = AssignmentSerializer(many=True, read_only=True)
    must_set_up_2fa = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "full_name",
            "display_name",
            "phone",
            "role",
            "permissions",
            "discount_limit",
            "assignments",
            "must_set_up_2fa",
        ]

    def get_must_set_up_2fa(self, user) -> bool:
        return two_factor.must_set_up(user)


class UserSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, required=False, trim_whitespace=False)
    granted_permissions = serializers.ListField(
        child=serializers.ChoiceField(choices=Perm.choices), required=False
    )
    assignments = AssignmentSerializer(many=True, required=False)
    has_2fa = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "full_name",
            "display_name",
            "phone",
            "role",
            "is_active",
            "granted_permissions",
            "discount_limit",
            "assignments",
            "password",
            "has_2fa",
            "last_login",
            "created_at",
        ]
        read_only_fields = ["last_login", "created_at"]
        extra_kwargs = {"full_name": {"required": True, "allow_blank": False}}

    def get_has_2fa(self, user) -> bool:
        factor = getattr(user, "second_factor", None)
        return bool(factor and factor.confirmed_at)

    def validate_username(self, value):
        same = User.objects.filter(username__iexact=value)
        if self.instance:
            same = same.exclude(pk=self.instance.pk)
        if same.exists():
            raise serializers.ValidationError("Bu login band.")
        return value

    def validate_granted_permissions(self, value):
        return sorted(set(value))

    def validate_assignments(self, value):
        whole = {item["branch"].pk for item in value if not item.get("warehouse")}
        pairs = [(item["branch"].pk, getattr(item.get("warehouse"), "pk", None)) for item in value]
        if len(pairs) != len(set(pairs)) or any(b in whole and w for b, w in pairs):
            raise serializers.ValidationError("Bir xil ish joyi ikki marta ko'rsatilgan.")
        return value

    def validate(self, attrs):
        if not self.instance and not attrs.get("password"):
            raise serializers.ValidationError({"password": ["Parol kiriting."]})
        if attrs.get("password"):
            candidate = User(
                username=attrs.get("username", getattr(self.instance, "username", "")),
                full_name=attrs.get("full_name", getattr(self.instance, "full_name", "")),
            )
            check_password_strength(attrs["password"], candidate)
        return attrs

    def _save_assignments(self, user, assignments):
        user.assignments.all().delete()
        EmployeeAssignment.objects.bulk_create(
            EmployeeAssignment(user=user, **item) for item in assignments
        )

    def create(self, validated_data):
        assignments = validated_data.pop("assignments", [])
        user = User.objects.create_user(**validated_data)
        self._save_assignments(user, assignments)
        return user

    def update(self, user, validated_data):
        assignments = validated_data.pop("assignments", None)
        password = validated_data.pop("password", None)
        loses_admin = validated_data.get("role", user.role) != User.Role.SUPER_ADMIN
        gets_blocked = not validated_data.get("is_active", user.is_active)
        if user.is_super_admin and user.is_active and (loses_admin or gets_blocked):
            services.ensure_other_super_admin(user)
        if password:
            user.set_password(password)
        user = super().update(user, validated_data)
        if assignments is not None:
            self._save_assignments(user, assignments)
        if password or gets_blocked:
            services.revoke_sessions(user)
        return user


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField()
    password = serializers.CharField(trim_whitespace=False)
    code = serializers.CharField(required=False, allow_blank=True, max_length=20)


class AccessSerializer(serializers.Serializer):
    access = serializers.CharField()


class SessionSerializer(AccessSerializer):
    user = MeSerializer()


class TwoFactorStatusSerializer(serializers.Serializer):
    enabled = serializers.BooleanField()
    required = serializers.BooleanField(help_text="Bu hisobda o'chirib bo'lmaydi")
    recovery_left = serializers.IntegerField()


class TwoFactorProofSerializer(serializers.Serializer):
    """Ochiq qolgan seansning o'zi yetarli emas: parol, yoqilgan bo'lsa joriy kod ham kerak."""

    password = serializers.CharField(trim_whitespace=False)
    code = serializers.CharField(required=False, allow_blank=True, max_length=20)

    def validate(self, attrs):
        user = self.context["request"].user
        if not user.check_password(attrs["password"]):
            raise serializers.ValidationError({"password": ["Parol noto'g'ri."]})
        if two_factor.enabled(user) and not two_factor.verify(user, attrs.get("code", "")):
            raise serializers.ValidationError({"code": ["Kod noto'g'ri yoki ishlatilgan."]})
        return attrs


class QrSerializer(serializers.Serializer):
    size = serializers.IntegerField()
    path = serializers.CharField()


class TwoFactorSetupSerializer(serializers.Serializer):
    secret = serializers.CharField()
    uri = serializers.CharField()
    qr = QrSerializer()


class TwoFactorCodeSerializer(serializers.Serializer):
    code = serializers.CharField(max_length=20)


class TwoFactorConfirmedSerializer(SessionSerializer):
    recovery_codes = serializers.ListField(child=serializers.CharField())


class ChangePasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField(trim_whitespace=False)
    password = serializers.CharField(trim_whitespace=False)

    def validate_current_password(self, value):
        if not self.context["request"].user.check_password(value):
            raise serializers.ValidationError("Joriy parol noto'g'ri.")
        return value

    def validate(self, attrs):
        check_password_strength(attrs["password"], self.context["request"].user)
        return attrs


class PermissionOptionSerializer(serializers.Serializer):
    code = serializers.CharField()
    label = serializers.CharField()
    is_default = serializers.BooleanField()
