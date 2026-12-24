from django.conf import settings
from django.contrib.auth import authenticate
from django.contrib.auth.models import update_last_login
from django.db import transaction
from drf_spectacular.utils import extend_schema
from rest_framework import exceptions, mixins, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import SimpleRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
from rest_framework_simplejwt.serializers import TokenRefreshSerializer
from rest_framework_simplejwt.tokens import RefreshToken

from apps.audit import services as audit
from apps.audit.mixins import AuditedWriteMixin
from apps.common.exceptions import Conflict

from . import services, two_factor
from .catalog import DEFAULT_EMPLOYEE_PERMISSIONS, Perm
from .models import User
from .permissions import IsSuperAdmin
from .serializers import (
    AccessSerializer,
    ChangePasswordSerializer,
    LoginSerializer,
    MeSerializer,
    PermissionOptionSerializer,
    SessionSerializer,
    TwoFactorCodeSerializer,
    TwoFactorConfirmedSerializer,
    TwoFactorProofSerializer,
    TwoFactorSetupSerializer,
    TwoFactorStatusSerializer,
    UserSerializer,
)


def set_refresh_cookie(response, token: str) -> None:
    response.set_cookie(
        settings.REFRESH_COOKIE_NAME,
        token,
        max_age=int(settings.SIMPLE_JWT["REFRESH_TOKEN_LIFETIME"].total_seconds()),
        path=settings.REFRESH_COOKIE_PATH,
        httponly=True,
        secure=not settings.DEBUG,
        samesite="Strict",
    )


def clear_refresh_cookie(response) -> None:
    response.delete_cookie(
        settings.REFRESH_COOKIE_NAME, path=settings.REFRESH_COOKIE_PATH, samesite="Strict"
    )


def session_response(user: User) -> Response:
    refresh = RefreshToken.for_user(user)
    response = Response({"access": str(refresh.access_token), "user": MeSerializer(user).data})
    set_refresh_cookie(response, str(refresh))
    return response


class InvalidCredentials(exceptions.AuthenticationFailed):
    default_code = "invalid_credentials"


class PublicAuthView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def get_authenticate_header(self, request):
        # Busiz DRF 401 javobni 403 ga aylantiradi.
        return 'Bearer realm="api"'


class LoginIPThrottle(SimpleRateThrottle):
    scope = "login_ip"

    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}


class LoginUsernameThrottle(SimpleRateThrottle):
    """IP almashtirib bitta hisob parolini tanlashga qarshi."""

    scope = "login_username"

    def get_cache_key(self, request, view):
        username = request.data.get("username") if isinstance(request.data, dict) else None
        if not isinstance(username, str):
            return None
        ident = username.strip().lower().encode().hex()[:120]
        return self.cache_format % {"scope": self.scope, "ident": ident}


class LoginView(PublicAuthView):
    throttle_classes = [LoginIPThrottle, LoginUsernameThrottle]

    @extend_schema(request=LoginSerializer, responses=SessionSerializer)
    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        code = serializer.validated_data.pop("code", "")
        username = serializer.validated_data["username"]
        user = authenticate(request, **serializer.validated_data)
        if user is None:
            audit.record(request, "auth.login_failed", changes={"username": username[:50]})
            raise InvalidCredentials()
        if two_factor.enabled(user):
            if not code:
                raise two_factor.OtpRequired()
            if not two_factor.verify(user, code):
                audit.record(
                    request, "auth.login_failed", changes={"username": username[:50], "code": True}
                )
                raise two_factor.OtpInvalid()
        update_last_login(None, user)
        audit.record(request, "auth.login", user, actor=user)
        return session_response(user)


class RefreshView(PublicAuthView):
    @extend_schema(request=None, responses=AccessSerializer)
    def post(self, request):
        serializer = TokenRefreshSerializer(
            data={"refresh": request.COOKIES.get(settings.REFRESH_COOKIE_NAME, "")}
        )
        try:
            if not serializer.initial_data["refresh"]:
                raise TokenError("Refresh token yo'q")
            serializer.is_valid(raise_exception=True)
        except (TokenError, User.DoesNotExist) as error:
            raise InvalidToken() from error
        response = Response({"access": serializer.validated_data["access"]})
        set_refresh_cookie(response, serializer.validated_data["refresh"])
        return response


class LogoutView(PublicAuthView):
    @extend_schema(request=None, responses={204: None})
    def post(self, request):
        try:
            RefreshToken(request.COOKIES.get(settings.REFRESH_COOKIE_NAME, "")).blacklist()
        except TokenError:
            pass  # Token allaqachon yaroqsiz, cookie baribir tozalanadi.
        response = Response(status=204)
        clear_refresh_cookie(response)
        return response


class MeView(APIView):
    open_before_2fa = True

    @extend_schema(responses=MeSerializer)
    def get(self, request):
        return Response(MeSerializer(request.user).data)


class ChangePasswordView(APIView):
    throttle_classes = [LoginIPThrottle]

    @extend_schema(request=ChangePasswordSerializer, responses=SessionSerializer)
    @transaction.atomic
    def post(self, request):
        serializer = ChangePasswordSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        user = request.user
        user.set_password(serializer.validated_data["password"])
        user.save(update_fields=["password"])
        services.revoke_sessions(user)
        audit.record(request, "auth.password_change", user)
        return session_response(user)


class TwoFactorView(APIView):
    open_before_2fa = True
    throttle_classes = [LoginIPThrottle]

    @extend_schema(responses=TwoFactorStatusSerializer)
    def get(self, request):
        factor = two_factor.enabled(request.user)
        data = {
            "enabled": factor is not None,
            "required": settings.REQUIRE_2FA and request.user.is_super_admin,
            "recovery_left": len(factor.recovery_codes) if factor else 0,
        }
        return Response(TwoFactorStatusSerializer(data).data)

    def prove(self):
        form = TwoFactorProofSerializer(data=self.request.data, context={"request": self.request})
        form.is_valid(raise_exception=True)

    @extend_schema(request=TwoFactorProofSerializer, responses=TwoFactorSetupSerializer)
    def post(self, request):
        """Yangi kalit. Yoqilgan bo'lsa, boshqa telefonga ko'chirish shu orqali bo'ladi."""
        self.prove()
        return Response(TwoFactorSetupSerializer(two_factor.start(request.user)).data)


class TwoFactorConfirmView(APIView):
    open_before_2fa = True
    throttle_classes = [LoginIPThrottle]

    @extend_schema(request=TwoFactorCodeSerializer, responses=TwoFactorConfirmedSerializer)
    def post(self, request):
        form = TwoFactorCodeSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        with transaction.atomic():
            codes = two_factor.confirm(request.user, form.validated_data["code"])
            if codes is None:
                raise exceptions.ValidationError(
                    {"code": ["Kod noto'g'ri. Telefon soati to'g'riligini tekshiring."]}
                )
            services.close_sessions(request.user)
            audit.record(request, "auth.2fa_enable", request.user)
        response = session_response(request.user)
        response.data["recovery_codes"] = codes
        return response


class TwoFactorDisableView(TwoFactorView):
    http_method_names = ["post", "options"]

    @extend_schema(request=TwoFactorProofSerializer, responses={204: None})
    def post(self, request):
        if settings.REQUIRE_2FA and request.user.is_super_admin:
            raise Conflict("Super Admin uchun ikki bosqichli kirish majburiy.")
        self.prove()
        if two_factor.remove(request.user):
            audit.record(request, "auth.2fa_disable", request.user)
        return Response(status=204)


class PermissionCatalogView(APIView):
    permission_classes = [IsSuperAdmin]

    @extend_schema(responses=PermissionOptionSerializer(many=True))
    def get(self, request):
        return Response(
            [
                {
                    "code": perm.value,
                    "label": perm.label,
                    "is_default": perm.value in DEFAULT_EMPLOYEE_PERMISSIONS,
                }
                for perm in Perm
            ]
        )


class UserViewSet(
    AuditedWriteMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet,
):
    audit_name = "user"
    queryset = User.objects.select_related("second_factor").prefetch_related(
        "assignments__branch", "assignments__warehouse"
    )
    serializer_class = UserSerializer
    permission_classes = [IsSuperAdmin]
    filterset_fields = ["role", "is_active", "assignments__branch"]
    search_fields = ["username", "full_name", "phone"]
    ordering_fields = ["full_name", "username", "last_login", "created_at"]

    def perform_update(self, serializer):
        with transaction.atomic():
            password_changed = "password" in serializer.validated_data
            super().perform_update(serializer)
            if password_changed:
                audit.record(self.request, "user.password_reset", serializer.instance)

    @extend_schema(request=None, responses={204: None})
    @action(detail=True, methods=["post"], url_path="reset-2fa")
    def reset_2fa(self, request, pk=None):
        """Xodim telefonini yo'qotganda. O'zi uchun emas: unga joriy kod kerak."""
        user = self.get_object()
        if user == request.user:
            raise Conflict("O'z hisobingizda buni Profil sahifasidan qiling.")
        if services.reset_two_factor(user):
            audit.record(request, "user.2fa_reset", user)
        return Response(status=204)
