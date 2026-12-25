import django_filters
from django.db import transaction
from django.db.models import DecimalField, F, OuterRef, Q, Subquery, Sum, Value
from django.db.models.functions import Coalesce
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import mixins, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from apps.accounts.catalog import Perm
from apps.accounts.permissions import IsSuperAdmin, requires
from apps.audit import services as audit
from apps.audit.mixins import AuditedWriteMixin
from apps.catalog.models import BranchPrice, ProductVariant
from apps.catalog.search import search_variants
from apps.common.idempotency import idempotent
from apps.inventory.models import MONEY, StockBalance
from apps.inventory.serializers import ReverseSerializer
from apps.locations.models import Warehouse

from . import services
from .models import Customer, Sale
from .serializers import (
    CheckoutSerializer,
    CustomerSerializer,
    DebtSummarySerializer,
    DecisionSerializer,
    PaymentLineSerializer,
    ReturnCreateSerializer,
    SaleCreateSerializer,
    SaleDetailSerializer,
    SaleProductSerializer,
    SaleSerializer,
    SaleTodoSerializer,
)

SELLS = requires(Perm.SALE_CREATE)
OWED = F("total") - F("returned_total") - F("paid")


class CustomerFilter(django_filters.FilterSet):
    has_debt = django_filters.BooleanFilter(method="by_debt")

    def by_debt(self, queryset, name, value):
        return queryset.filter(debt__gt=0) if value else queryset


class CustomerViewSet(
    AuditedWriteMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet,
):
    http_method_names = ["get", "post", "patch", "head", "options"]
    audit_name = "customer"
    queryset = Customer.objects.all()
    serializer_class = CustomerSerializer
    permission_classes = [SELLS]
    filterset_class = CustomerFilter
    search_fields = ["name", "phone"]

    def get_queryset(self):
        owed = (
            Sale.objects.with_debt()
            .filter(
                customer=OuterRef("pk"), warehouse__in=self.request.user.accessible_warehouses()
            )
            .order_by()
            .values("customer")
            .annotate(owed=Sum(OWED))
            .values("owed")
        )
        zero = Value(0)
        return (
            super()
            .get_queryset()
            .annotate(debt=Coalesce(Subquery(owed), zero, output_field=DecimalField(**MONEY)))
        )


class SaleFilter(django_filters.FilterSet):
    date_from = django_filters.DateFilter("created_at", lookup_expr="date__gte")
    date_to = django_filters.DateFilter("created_at", lookup_expr="date__lte")
    number = django_filters.CharFilter(method="by_number")
    debt = django_filters.ChoiceFilter(
        choices=[("any", "Qarzi bor"), ("overdue", "Muddati o'tgan")], method="by_debt"
    )

    class Meta:
        model = Sale
        fields = ["status", "warehouse", "customer", "created_by"]

    def by_number(self, queryset, name, value):
        digits = "".join(filter(str.isdigit, value))[:18]
        return queryset.filter(pk=int(digits)) if digits else queryset.none()

    def by_debt(self, queryset, name, value):
        return queryset.overdue() if value == "overdue" else queryset.with_debt()


class SaleViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    queryset = Sale.objects.select_related(
        "warehouse__branch", "customer", "created_by", "decided_by"
    ).prefetch_related("items__variant__product")
    serializer_class = SaleSerializer
    permission_classes = [SELLS]
    filterset_class = SaleFilter
    search_fields = ["customer__name", "customer__phone"]

    def get_queryset(self):
        sales = super().get_queryset()
        if self.action != "list":
            sales = sales.prefetch_related(
                "payments__created_by",
                "returns__created_by",
                "returns__items__sale_item__variant__product",
            )
        return sales.filter(warehouse__in=self.request.user.accessible_warehouses())

    def get_serializer_class(self):
        return SaleSerializer if self.action == "list" else SaleDetailSerializer

    def _form(self, form_class):
        form = form_class(data=self.request.data, context=self.get_serializer_context())
        form.is_valid(raise_exception=True)
        return form

    def _respond(self, sale, event: str, changes=None, status=200) -> Response:
        audit.record(self.request, f"sale.{event}", sale, changes)
        fresh = self.get_queryset().get(pk=sale.pk)
        return Response(self.get_serializer(fresh).data, status=status)

    @extend_schema(request=SaleCreateSerializer, responses={201: SaleDetailSerializer})
    @idempotent
    def create(self, request):
        form = self._form(SaleCreateSerializer)
        data = form.validated_data
        sale = services.create_sale(
            warehouse=data["warehouse"],
            lines=[
                (item["variant"], item["quantity"], item.get("unit_price"))
                for item in data["items"]
            ],
            expected_total=data["expected_total"],
            checkout=form.checkout(),
            actor=request.user,
            customer=data["customer"],
            discount=data["discount"],
            note=data["note"],
        )
        changes = {"total": str(sale.total), "discount": str(sale.discount)}
        return self._respond(sale, "create", changes, status=201)

    @extend_schema(request=CheckoutSerializer)
    @action(detail=True, methods=["post"])
    @idempotent
    def complete(self, request, pk=None):
        form = self._form(CheckoutSerializer)
        customer = form.validated_data["customer"]
        sale = services.complete(self.get_object(), form.checkout(), request.user, customer)
        return self._respond(sale, "complete")

    @extend_schema(request=DecisionSerializer)
    @action(detail=True, methods=["post"], permission_classes=[IsSuperAdmin])
    @transaction.atomic
    def decide(self, request, pk=None):
        data = self._form(DecisionSerializer).validated_data
        sale = services.decide(self.get_object(), data["approved"], data["note"], request.user)
        changes = {"reason": data["note"]} if data["note"] else {}
        return self._respond(sale, "approve" if data["approved"] else "reject", changes)

    @extend_schema(request=None)
    @action(detail=True, methods=["post"])
    @transaction.atomic
    def cancel(self, request, pk=None):
        return self._respond(services.cancel(self.get_object(), request.user), "cancel")

    @extend_schema(request=PaymentLineSerializer)
    @action(detail=True, methods=["post"])
    @idempotent
    def pay(self, request, pk=None):
        data = self._form(PaymentLineSerializer).validated_data
        sale = self.get_object()
        services.pay_debt(sale, data["method"], data["amount"], request.user)
        return self._respond(sale, "pay", {"amount": str(data["amount"])})

    @extend_schema(
        request=ReverseSerializer,
        parameters=[OpenApiParameter("payment_id", int, OpenApiParameter.PATH)],
    )
    @action(
        detail=True, methods=["post"], url_path=r"payments/(?P<payment_id>\d+)/reverse",
        permission_classes=[IsSuperAdmin],
    )  # fmt: skip
    @transaction.atomic
    def reverse_payment(self, request, pk=None, payment_id=None):
        reason = self._form(ReverseSerializer).validated_data["reason"]
        sale = self.get_object()
        payment = get_object_or_404(sale.payments.select_related("sale"), pk=payment_id)
        services.reverse_payment(payment, reason, request.user)
        return self._respond(sale, "payment_reverse", {"reason": reason})

    @extend_schema(request=ReturnCreateSerializer)
    @action(detail=True, methods=["post"], permission_classes=[requires(Perm.SALE_REFUND)])
    @idempotent
    def returns(self, request, pk=None):
        data = self._form(ReturnCreateSerializer).validated_data
        sale = self.get_object()
        quantities = {item["id"]: item["quantity"] for item in data["items"]}
        document = services.return_items(
            sale, quantities, data["method"], data["reason"], request.user
        )
        changes = {"reason": data["reason"], "total": str(document.total)}
        return self._respond(sale, "return", changes)

    @extend_schema(responses=SaleTodoSerializer, filters=False)
    @action(detail=False, pagination_class=None, filterset_class=None)
    def todo(self, request):
        sales = self.get_queryset().order_by()
        waiting = Q(status=Sale.Status.APPROVED, created_by=request.user)
        data = {
            "approve": sales.filter(status=Sale.Status.PENDING).count()
            if request.user.is_super_admin
            else 0,
            "complete": sales.filter(waiting).count(),
        }
        return Response(SaleTodoSerializer(data).data)

    @extend_schema(responses=DebtSummarySerializer, filters=False)
    @action(detail=False, pagination_class=None, filterset_class=None)
    def debts(self, request):
        sales = self.get_queryset().order_by()
        data = {
            "total": sales.with_debt().aggregate(s=Sum(OWED, default=0))["s"],
            "overdue": sales.overdue().aggregate(s=Sum(OWED, default=0))["s"],
        }
        return Response(DebtSummarySerializer(data).data)

    @extend_schema(
        responses=SaleProductSerializer(many=True),
        filters=False,
        parameters=[
            OpenApiParameter("warehouse", int, required=True),
            OpenApiParameter("search", str, required=False),
        ],
    )
    @action(detail=False, filterset_class=None)
    def products(self, request):
        """Sotuv oynasi uchun qidiruv: shu filial narxi, shu ombor va boshqa do'konlar qoldig'i bilan."""
        warehouse = Warehouse.objects.filter(
            pk__in=request.user.accessible_warehouses(),
            pk=self._number(request.query_params.get("warehouse")),
        )
        place = get_object_or_404(warehouse)
        own = {"variant": OuterRef("pk")}
        price = BranchPrice.objects.filter(**own, branch=place.branch_id).values("price")
        free = StockBalance.objects.filter(**own, warehouse=place)
        variants = (
            ProductVariant.objects.filter(is_active=True, product__is_active=True)
            .select_related("product")
            .prefetch_related("product__images")
            .annotate(
                branch_price=Coalesce(Subquery(price), F("price")),
                available=Coalesce(
                    Subquery(free.values(left=F("on_hand") - F("reserved"))), Value(0)
                ),
            )
        )
        found = search_variants(variants, request.query_params.get("search", "")).order_by(
            "-available", "pk"
        )
        page = list(self.paginate_queryset(found))
        others: dict[int, list[dict]] = {}
        if page and request.user.has_grant(Perm.STOCK_VIEW_ALL):
            balances = (
                StockBalance.objects.filter(
                    variant_id__in=[item.pk for item in page],
                    warehouse__is_active=True,
                )
                .exclude(warehouse=place)
                .annotate(free=F("on_hand") - F("reserved"))
                .filter(free__gt=0)
                .select_related("warehouse__branch")
                .order_by("-free", "warehouse__branch__name", "warehouse__name")
            )
            for row in balances:
                others.setdefault(row.variant_id, []).append(
                    {
                        "warehouse": row.warehouse_id,
                        "warehouse_name": str(row.warehouse),
                        "available": row.free,
                    }
                )
        for item in page:
            item.other_warehouses = others.get(item.pk, [])
        return self.get_paginated_response(SaleProductSerializer(page, many=True).data)

    @staticmethod
    def _number(value) -> int:
        if not (value or "").isdecimal():
            raise ValidationError({"warehouse": ["Omborni tanlang."]})
        return int(value)
