import django_filters
from django.db import transaction
from drf_spectacular.utils import extend_schema
from rest_framework import mixins, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.catalog import Perm
from apps.accounts.permissions import IsSuperAdmin, requires
from apps.audit import services as audit
from apps.common.idempotency import idempotent
from apps.sales.services import Checkout

from . import services
from .models import Order, StoreSettings
from .selectors import visible
from .serializers import (
    AdvanceSerializer,
    CloseSerializer,
    ConfirmSerializer,
    OrderCheckoutSerializer,
    OrderDetailSerializer,
    OrderSerializer,
    OrderTodoSerializer,
    OrderUpdateSerializer,
    StoreSettingsSerializer,
)

TRACKED = ("name", "address", "service_fee", "delivery_method", "subtotal")


class OrderFilter(django_filters.FilterSet):
    status = django_filters.MultipleChoiceFilter(choices=Order.Status.choices)
    date_from = django_filters.DateFilter("created_at", lookup_expr="date__gte")
    date_to = django_filters.DateFilter("created_at", lookup_expr="date__lte")
    number = django_filters.CharFilter(method="by_number")

    class Meta:
        model = Order
        fields = ["warehouse", "customer", "delivery_method", "source"]

    def by_number(self, queryset, name, value):
        digits = "".join(filter(str.isdigit, value))[:18]
        return queryset.filter(pk=int(digits)) if digits else queryset.none()


class OrderViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    queryset = Order.objects.none()
    serializer_class = OrderSerializer
    permission_classes = [requires(Perm.ORDER_VIEW, Perm.ORDER_MANAGE)]
    filterset_class = OrderFilter
    search_fields = ["name", "phone"]

    def get_permissions(self):
        manages = self.action not in ("list", "retrieve", "todo", "metadata")
        return [requires(Perm.ORDER_MANAGE)()] if manages else super().get_permissions()

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return super().get_queryset()
        orders = (
            visible(self.request.user)
            .select_related("pickup_branch", "warehouse__branch")
            .prefetch_related("items__variant__product")
        )
        return orders if self.action == "list" else orders.prefetch_related("events__actor")

    def get_serializer_class(self):
        return OrderSerializer if self.action == "list" else OrderDetailSerializer

    def _data(self, form_class) -> dict:
        form = form_class(data=self.request.data, context=self.get_serializer_context())
        form.is_valid(raise_exception=True)
        return form.validated_data

    def _respond(self, order, event: str, changes=None) -> Response:
        audit.record(self.request, f"order.{event}", order, changes)
        # Boshqa filialga biriktirilgan bo'lsa ham amalni bajargan xodim natijani ko'radi.
        fresh = Order.objects.prefetch_related("items__variant__product", "events__actor")
        return Response(self.get_serializer(fresh.get(pk=order.pk)).data)

    @extend_schema(request=OrderUpdateSerializer, responses=OrderDetailSerializer)
    @transaction.atomic
    def partial_update(self, request, pk=None):
        form = OrderUpdateSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        order = self.get_object()
        before = {field: str(getattr(order, field)) for field in TRACKED}
        order = services.update(order, form.changes())
        order.refresh_from_db()
        after = {field: str(getattr(order, field)) for field in TRACKED}
        return self._respond(order, "update", audit.diff(before, after))

    @extend_schema(request=ConfirmSerializer)
    @action(detail=True, methods=["post"])
    @transaction.atomic
    def confirm(self, request, pk=None):
        warehouse = self._data(ConfirmSerializer)["warehouse"]
        return self._respond(
            services.confirm(self.get_object(), warehouse, request.user), "confirm"
        )

    @extend_schema(request=AdvanceSerializer)
    @action(detail=True, methods=["post"])
    @transaction.atomic
    def advance(self, request, pk=None):
        status = self._data(AdvanceSerializer)["status"]
        order = services.advance(self.get_object(), status, request.user)
        return self._respond(order, "advance", {"reason": order.get_status_display()})

    @extend_schema(request=OrderCheckoutSerializer)
    @action(detail=True, methods=["post"])
    @idempotent
    def complete(self, request, pk=None):
        data = self._data(OrderCheckoutSerializer)
        payments = [(line["method"], line["amount"]) for line in data["payments"]]
        order = services.complete(
            self.get_object(), Checkout(payments, data["due_date"]), request.user
        )
        return self._respond(order, "complete", {"amount": str(order.total)})

    @extend_schema(request=CloseSerializer)
    @action(detail=True, methods=["post"])
    @transaction.atomic
    def close(self, request, pk=None):
        reason = self._data(CloseSerializer)["reason"]
        order = services.close(self.get_object(), reason, request.user)
        return self._respond(order, order.status, {"reason": reason})

    @extend_schema(responses=OrderTodoSerializer, filters=False)
    @action(detail=False, pagination_class=None, filterset_class=None)
    def todo(self, request):
        new = visible(request.user).filter(status=Order.Status.NEW).count()
        return Response(OrderTodoSerializer({"new": new}).data)


class StoreSettingsView(APIView):
    permission_classes = [IsSuperAdmin]

    @extend_schema(responses=StoreSettingsSerializer)
    def get(self, request):
        return Response(StoreSettingsSerializer(StoreSettings.load()).data)

    @extend_schema(request=StoreSettingsSerializer, responses=StoreSettingsSerializer)
    @transaction.atomic
    def patch(self, request):
        current = StoreSettings.load()
        before = StoreSettingsSerializer(current).data
        form = StoreSettingsSerializer(current, data=request.data, partial=True)
        form.is_valid(raise_exception=True)
        form.save()
        changes = audit.diff(before, form.data)
        if changes:
            audit.record(request, "store.update", current, changes)
        return Response(form.data)
