import hashlib
import hmac

from django.conf import settings
from django.contrib.auth.models import update_last_login
from django.db import transaction
from drf_spectacular.utils import extend_schema
from rest_framework import mixins, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from rest_framework.views import APIView

from apps.accounts import two_factor
from apps.accounts.permissions import IsSuperAdmin
from apps.accounts.serializers import SessionSerializer
from apps.accounts.services import revoke_sessions
from apps.accounts.views import PublicAuthView, session_response
from apps.audit import services as audit
from apps.common.idempotency import idempotent
from apps.orders.models import Order
from apps.orders.store import PublicView, TrackedOrderSerializer

from . import bot, client, runtime, services
from .initdata import LOGIN_MAX_AGE, InvalidInitData, verify
from .models import ChannelPost, Kind, TelegramAccount, TelegramSettings
from .notify import ELIGIBLE
from .serializers import (
    BotStatusSerializer,
    ChannelPostSerializer,
    InitDataSerializer,
    LinkStatusSerializer,
    LinkUrlSerializer,
    MuteSerializer,
    StorePostedSerializer,
    StorePostSerializer,
    TelegramSessionSerializer,
    TelegramSettingsSerializer,
)


class TelegramLoginThrottle(AnonRateThrottle):
    scope = "telegram_login"


class TelegramLoginView(PublicAuthView):
    """Mini App ochilganda rejimni server aniqlaydi: faol xodimga ERP seansi, boshqaga do'kon."""

    throttle_classes = [TelegramLoginThrottle]

    @extend_schema(request=InitDataSerializer, responses=TelegramSessionSerializer)
    def post(self, request):
        form = InitDataSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        user = services.staff(verify(form.validated_data["init_data"], LOGIN_MAX_AGE))
        if user is None:
            return Response({"mode": "store"})
        if two_factor.enabled(user):
            raise two_factor.OtpRequired()  # Telegram'ning o'zi kodning o'rnini bosmaydi
        update_last_login(None, user)
        audit.record(request, "auth.login", user, {"via": "telegram"}, actor=user)
        response = session_response(user)
        response.data["mode"] = "erp"
        return response


def webhook_secret() -> str:
    """Tokendan hosil qilinadi, alohida sozlama kerak emas."""
    return services.webhook_secret()


class WebhookView(PublicView):
    throttle_classes = []

    @extend_schema(exclude=True)
    def post(self, request):
        given = request.headers.get("X-Telegram-Bot-Api-Secret-Token", "")
        if not client.enabled() or not hmac.compare_digest(
            given.encode(), webhook_secret().encode()
        ):
            raise PermissionDenied()
        if isinstance(request.data, dict):
            bot.handle(request.data)
        return Response({})


# ---------- Xodim: hisobni ulash


class LinkView(APIView):
    def _account(self) -> TelegramAccount | None:
        return TelegramAccount.objects.filter(user=self.request.user).first()

    def _status(self) -> Response:
        account = self._account()
        data = {
            "configured": client.enabled(),
            "linked": account is not None,
            "account": account and str(account),
            "can_message": bool(account and account.can_message),
            "kinds": [
                {
                    "code": kind.value,
                    "label": kind.label,
                    "enabled": not account or kind not in account.muted,
                }
                for kind in Kind
                if ELIGIBLE[kind](self.request.user)
            ],
        }
        return Response(LinkStatusSerializer(data).data)

    @extend_schema(responses=LinkStatusSerializer)
    def get(self, request):
        return self._status()

    @extend_schema(request=None, responses=LinkUrlSerializer)
    def post(self, request):
        return Response({"url": services.create_link(request.user)})

    @extend_schema(request=MuteSerializer, responses=LinkStatusSerializer)
    def patch(self, request):
        form = MuteSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        muted = sorted(set(form.validated_data["muted"]))
        TelegramAccount.objects.filter(user=request.user).update(muted=muted)
        return self._status()

    @extend_schema(responses=SessionSerializer)
    @transaction.atomic
    def delete(self, request):
        """Telefon yo'qolgan bo'lishi mumkin: barcha seanslar yopiladi, shu qurilma qoladi."""
        account = self._account()
        if account:
            audit.record(request, "auth.telegram_unlink", request.user, {"telegram": str(account)})
            revoke_sessions(request.user)
        return session_response(request.user)


# ---------- Super Admin: bot va kanal


class ChannelViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    queryset = ChannelPost.objects.select_related("product", "actor")
    serializer_class = ChannelPostSerializer
    permission_classes = [IsSuperAdmin]
    filterset_fields = ["product"]

    @extend_schema(responses=BotStatusSerializer, filters=False)
    @action(detail=False, pagination_class=None, filterset_fields=None)
    def status(self, request):
        return Response(BotStatusSerializer(services.status()).data)

    @extend_schema(request=StorePostSerializer, responses=StorePostedSerializer)
    @action(detail=False, methods=["post"])
    @idempotent
    def store(self, request):
        form = StorePostSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        post, pinned = services.post_store(form.validated_data["text"], request.user)
        audit.record(request, "telegram.store_post", post)
        return Response({"pinned": pinned})

    @extend_schema(request=None, responses=ChannelPostSerializer)
    @action(detail=False, methods=["post"], url_path=r"products/(?P<product_id>\d{1,15})")
    @idempotent
    def product(self, request, product_id=None):
        post = services.post_product(int(product_id), request.user)
        audit.record(request, "telegram.product_post", post.product)
        return Response(ChannelPostSerializer(post).data)


class TelegramSettingsView(APIView):
    """Super Admin Telegram bot token, username, kanal va sayt manzilini istalgan payt o'zgartiradi."""

    permission_classes = [IsSuperAdmin]

    def _serialize(self, row: TelegramSettings) -> dict:
        token = runtime.bot_token()
        return {
            "has_token": bool(token),
            "token_preview": runtime.mask_token(token),
            "bot_username": row.bot_username or runtime.bot_username(),
            "app_name": row.app_name or runtime.app_name(),
            "channel": row.channel or runtime.channel(),
            "site_url": row.site_url,
            "effective_site_url": runtime.site_url(),
        }

    @extend_schema(responses=TelegramSettingsSerializer)
    def get(self, request):
        return Response(self._serialize(TelegramSettings.load()))

    @extend_schema(request=TelegramSettingsSerializer, responses=TelegramSettingsSerializer)
    @transaction.atomic
    def patch(self, request):
        form = TelegramSettingsSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        row = TelegramSettings.load()
        changed: dict[str, object] = {}
        if data.get("clear_token"):
            row.bot_token = ""
            changed["bot_token"] = "cleared"
        elif data.get("bot_token"):
            row.bot_token = data["bot_token"].strip()
            changed["bot_token"] = "updated"
        for field in ("bot_username", "app_name", "channel", "site_url"):
            if field in data:
                value = data[field].strip()
                if field == "bot_username":
                    value = value.lstrip("@")
                if field == "site_url":
                    value = value.rstrip("/")
                setattr(row, field, value)
                changed[field] = value
        row.save()
        audit.record(request, "telegram.settings_update", row, changed)
        return Response(self._serialize(row))


class TelegramSetupView(APIView):
    """Super Admin 1 bosishda webhook, Do'kon menyu tugmasi va buyruqlarni ulaydi."""

    permission_classes = [IsSuperAdmin]

    @extend_schema(request=None, responses=BotStatusSerializer)
    def post(self, request):
        result = services.setup_bot()
        audit.record(request, "telegram.setup", TelegramSettings.load(), {"bot": result["bot"]})
        return Response(BotStatusSerializer(result).data)


# ---------- Mijoz (Mini App do'kon rejimi)


class CustomerView(PublicView):
    def get_authenticate_header(self, request):
        return 'Telegram realm="miniapp"'

    def account(self) -> TelegramAccount:
        account = services.customer(self.request)
        if account is None:
            raise InvalidInitData()
        return account


class MyOrdersView(CustomerView):
    @extend_schema(responses=TrackedOrderSerializer(many=True))
    def get(self, request):
        orders = (
            Order.objects.filter(telegram=self.account())
            .select_related("pickup_branch")
            .prefetch_related("items__variant__product", "events")
        )
        return Response(TrackedOrderSerializer(orders[:30], many=True).data)


class AllowMessagesView(CustomerView):
    @extend_schema(request=None, responses={204: None})
    def post(self, request):
        TelegramAccount.objects.filter(pk=self.account().pk).update(can_message=True)
        return Response(status=204)
