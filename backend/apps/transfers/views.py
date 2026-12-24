import django_filters
from django.db import transaction
from django.db.models import F, OuterRef, Prefetch, Subquery
from django.db.models.functions import Coalesce
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema, extend_schema_field
from rest_framework import mixins, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response

from apps.accounts.catalog import Perm
from apps.accounts.permissions import requires
from apps.audit import services as audit
from apps.audit.mixins import AuditedWriteMixin
from apps.inventory.models import StockBalance
from apps.locations.models import Branch, Warehouse

from . import access, services
from .models import StockTransfer, TransferItem
from .serializers import (
    CommentSerializer,
    QuantitiesSerializer,
    RejectSerializer,
    ResolveSerializer,
    TodoSerializer,
    TransferPlaceSerializer,
    TransferSerializer,
    own_warehouses,
)

ITEMS = Prefetch(
    "items",
    TransferItem.objects.select_related("variant__product").annotate(
        available=Coalesce(
            Subquery(
                StockBalance.objects.filter(
                    warehouse=OuterRef("transfer__source"), variant=OuterRef("variant")
                ).values(free=F("on_hand") - F("reserved"))
            ),
            0,
        )
    ),
)


class TransferFilter(django_filters.FilterSet):
    todo = django_filters.ChoiceFilter(
        choices=[(kind, kind) for kind in access.TODO_KINDS], method="by_todo"
    )
    branch = django_filters.ModelChoiceFilter(queryset=Branch.objects.all(), method="by_branch")
    number = django_filters.CharFilter(method="by_number")

    class Meta:
        model = StockTransfer
        fields = ["status", "source", "destination"]

    def by_todo(self, queryset, name, kind):
        return queryset.filter(pk__in=access.todo(self.request.user, kind))

    @extend_schema_field(OpenApiTypes.INT)
    def by_branch(self, queryset, name, branch):
        return queryset.touching(branch.warehouses.all())

    def by_number(self, queryset, name, value):
        digits = "".join(filter(str.isdigit, value))[:18]
        return queryset.filter(pk=int(digits)) if digits else queryset.none()


class TransferViewSet(
    AuditedWriteMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet,
):
    http_method_names = ["get", "post", "patch", "head", "options"]
    audit_name = "transfer"
    queryset = StockTransfer.objects.select_related(
        "source__branch", "destination__branch", "created_by"
    ).prefetch_related(ITEMS, "events__actor")
    serializer_class = TransferSerializer
    permission_classes = [requires(Perm.TRANSFER_REQUEST, Perm.TRANSFER_APPROVE)]
    filterset_class = TransferFilter
    search_fields = []

    def get_queryset(self):
        return super().get_queryset().filter(pk__in=access.visible(self.request.user))

    def _authorize(self, transfer, name: str) -> None:
        own = own_warehouses(self.get_serializer_context())
        if name not in access.permitted(self.request.user, transfer, own):
            raise PermissionDenied()

    def perform_create(self, serializer):
        if not self.request.user.has_grant(Perm.TRANSFER_REQUEST):
            raise PermissionDenied()
        serializer.validated_data["created_by"] = self.request.user
        super().perform_create(serializer)

    @transaction.atomic
    def perform_update(self, serializer):
        self._authorize(serializer.instance, "edit")
        services.lock(serializer.instance, "edit")
        super().perform_update(serializer)

    def _run(self, name: str, form_class, call) -> Response:
        form = form_class(data=self.request.data)
        form.is_valid(raise_exception=True)
        with transaction.atomic():
            transfer = self.get_object()
            self._authorize(transfer, name)
            call(transfer, form)
            changes = {"reason": form.validated_data["comment"]} if form.data.get("comment") else {}
            audit.record(self.request, f"transfer.{name}", transfer, changes)
        return Response(self.get_serializer(self.get_queryset().get(pk=transfer.pk)).data)

    @extend_schema(request=CommentSerializer)
    @action(detail=True, methods=["post"])
    def submit(self, request, pk=None):
        return self._run(
            "submit", CommentSerializer, lambda t, form: services.submit(t, request.user)
        )

    @extend_schema(request=QuantitiesSerializer)
    @action(detail=True, methods=["post"])
    def approve(self, request, pk=None):
        return self._run(
            "approve",
            QuantitiesSerializer,
            lambda t, form: services.approve(
                t, form.quantities(), request.user, form.validated_data["comment"]
            ),
        )

    @extend_schema(request=RejectSerializer)
    @action(detail=True, methods=["post"])
    def reject(self, request, pk=None):
        return self._run(
            "reject",
            RejectSerializer,
            lambda t, form: services.reject(t, request.user, form.validated_data["comment"]),
        )

    @extend_schema(request=CommentSerializer)
    @action(detail=True, methods=["post"])
    def prepare(self, request, pk=None):
        return self._run(
            "prepare", CommentSerializer, lambda t, form: services.prepare(t, request.user)
        )

    @extend_schema(request=CommentSerializer)
    @action(detail=True, methods=["post"])
    def send(self, request, pk=None):
        return self._run("send", CommentSerializer, lambda t, form: services.send(t, request.user))

    @extend_schema(request=QuantitiesSerializer)
    @action(detail=True, methods=["post"])
    def receive(self, request, pk=None):
        return self._run(
            "receive",
            QuantitiesSerializer,
            lambda t, form: services.receive(
                t, form.quantities(), request.user, form.validated_data["comment"]
            ),
        )

    @extend_schema(request=CommentSerializer)
    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        return self._run(
            "cancel",
            CommentSerializer,
            lambda t, form: services.cancel(t, request.user, form.validated_data["comment"]),
        )

    @extend_schema(request=ResolveSerializer)
    @action(detail=True, methods=["post"])
    def resolve(self, request, pk=None):
        return self._run(
            "resolve",
            ResolveSerializer,
            lambda t, form: services.resolve(
                t,
                actor=request.user,
                **{
                    "item_id": form.validated_data["item"],
                    "resolution": form.validated_data["resolution"],
                    "comment": form.validated_data["comment"],
                },
            ),
        )

    @extend_schema(responses=TodoSerializer, filters=False)
    @action(detail=False, pagination_class=None, filterset_class=None)
    def todo(self, request):
        counts = {kind: access.todo(request.user, kind).count() for kind in access.TODO_KINDS}
        return Response(TodoSerializer(counts).data)

    @extend_schema(responses=TransferPlaceSerializer(many=True), filters=False)
    @action(detail=False, pagination_class=None, filterset_class=None)
    def places(self, request):
        """Ko'chirish uchun barcha faol omborlar, faqat nomi bilan."""
        places = Warehouse.objects.filter(is_active=True).select_related("branch")
        context = self.get_serializer_context()
        return Response(TransferPlaceSerializer(places, many=True, context=context).data)
