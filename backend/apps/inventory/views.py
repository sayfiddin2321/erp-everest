import django_filters
from django.db import transaction
from django.db.models import Count, Q, Sum
from django.http import FileResponse, HttpResponse
from django.shortcuts import get_object_or_404
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_field
from rest_framework import mixins, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.catalog import Perm
from apps.accounts.permissions import IsSuperAdmin, requires
from apps.audit import services as audit
from apps.audit.mixins import AuditedWriteMixin
from apps.catalog import excel
from apps.catalog.models import Category
from apps.catalog.search import search_variants
from apps.common.exceptions import Conflict
from apps.finance.selectors import with_supplier_debt
from apps.locations.models import Branch, Warehouse

from . import selectors, services
from .models import Document, PurchaseReceipt, StockCount, StockMovement, Supplier, WriteOff
from .serializers import (
    AttachmentSerializer,
    AttachmentUploadSerializer,
    MovementSerializer,
    PurchaseReceiptSerializer,
    RefreshResultSerializer,
    ReverseSerializer,
    StockCountSerializer,
    StockPlaceOptionSerializer,
    StockSerializer,
    StockSummarySerializer,
    SupplierSerializer,
    WriteOffSerializer,
)

FILE_PARAMETER = OpenApiParameter("file_id", int, OpenApiParameter.PATH)


class SupplierViewSet(
    AuditedWriteMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet,
):
    audit_name = "supplier"
    queryset = Supplier.objects.all()
    serializer_class = SupplierSerializer
    permission_classes = [requires(Perm.STOCK_RECEIVE, Perm.SUPPLIER_PAY)]
    filterset_fields = ["is_active"]
    search_fields = ["name", "phone", "address"]

    def get_queryset(self):
        return with_supplier_debt(super().get_queryset())


class DocumentFilter(django_filters.FilterSet):
    date_from = django_filters.DateFilter("created_at", lookup_expr="date__gte")
    date_to = django_filters.DateFilter("created_at", lookup_expr="date__lte")
    number = django_filters.CharFilter(method="by_number")

    def by_number(self, queryset, name, value):
        digits = "".join(filter(str.isdigit, value))[:18]
        return queryset.filter(pk=int(digits)) if digits else queryset.none()


class DocumentViewSet(
    AuditedWriteMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet,
):
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        return (
            super()
            .get_queryset()
            .select_related("warehouse__branch", "created_by", "confirmed_by", "reversed_by")
            .prefetch_related("items__variant__product")
            .filter(warehouse__in=self.request.user.accessible_warehouses())
        )

    def perform_create(self, serializer):
        serializer.validated_data["created_by"] = self.request.user
        super().perform_create(serializer)

    @transaction.atomic
    def perform_update(self, serializer):
        services.lock_document(serializer.instance, Document.Status.DRAFT)
        super().perform_update(serializer)

    def _respond(self, document, event: str, changes=None):
        audit.record(self.request, f"{self.audit_name}.{event}", document, changes)
        return Response(self.get_serializer(self.get_queryset().get(pk=document.pk)).data)

    def check_confirm(self, user):
        """Hujjat turiga qarab qo'shimcha tasdiqlash huquqi."""

    @extend_schema(request=None)
    @action(detail=True, methods=["post"])
    @transaction.atomic
    def confirm(self, request, pk=None):
        self.check_confirm(request.user)
        return self._respond(services.confirm(self.get_object(), request.user), "confirm")

    @extend_schema(request=None)
    @action(detail=True, methods=["post"])
    @transaction.atomic
    def cancel(self, request, pk=None):
        return self._respond(services.cancel(self.get_object()), "cancel")

    @extend_schema(request=ReverseSerializer)
    @action(detail=True, methods=["post"], permission_classes=[IsSuperAdmin])
    @transaction.atomic
    def reverse(self, request, pk=None):
        form = ReverseSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        reason = form.validated_data["reason"]
        document = services.reverse(self.get_object(), reason, request.user)
        return self._respond(document, "reverse", {"reason": reason})


class PurchaseFilter(DocumentFilter):
    class Meta:
        model = PurchaseReceipt
        fields = ["status", "warehouse", "supplier"]


class PurchaseViewSet(DocumentViewSet):
    audit_name = "purchase"
    queryset = PurchaseReceipt.objects.select_related("supplier").prefetch_related("attachments")
    serializer_class = PurchaseReceiptSerializer
    permission_classes = [requires(Perm.STOCK_RECEIVE)]
    filterset_class = PurchaseFilter

    def check_confirm(self, user):
        if not user.has_grant(Perm.COST_VIEW):
            raise PermissionDenied()  # narxni ko'rmagan odam uni tasdiqlay olmaydi

    @extend_schema(responses={(200, excel.XLSX_MIME): OpenApiTypes.BINARY}, filters=False)
    @action(detail=False, url_path="import-template", pagination_class=None, filterset_class=None)
    def import_template(self, request):
        payload = excel.build_purchase_template()
        response = HttpResponse(payload, content_type=excel.XLSX_MIME)
        response["Content-Disposition"] = 'attachment; filename="kirim_namuna.xlsx"'
        return response

    @extend_schema(request=None, responses=PurchaseReceiptSerializer, filters=False)
    @action(detail=True, methods=["post"], url_path="import-items", filterset_class=None)
    @transaction.atomic
    def import_items(self, request, pk=None):
        document = services.lock_document(self.get_object(), Document.Status.DRAFT)
        count = excel.import_purchase_items(
            document,
            request.FILES.get("file"),
            sees_cost=request.user.has_grant(Perm.COST_VIEW),
        )
        return self._respond(document, "import_items", {"imported": count})

    @extend_schema(request=AttachmentUploadSerializer, responses={201: AttachmentSerializer})
    @action(detail=True, methods=["post"], filterset_class=None)
    def attachments(self, request, pk=None):
        form = AttachmentUploadSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        upload = form.validated_data["file"]
        with transaction.atomic():
            document = self.get_object()
            if document.attachments.count() >= 10:
                raise Conflict("Bitta hujjatga ko'pi bilan 10 ta fayl.")
            attachment = document.attachments.create(file=upload, name=upload.name[-200:])
            audit.record(request, "purchase.file_add", document, {"file": attachment.name})
        return Response(AttachmentSerializer(attachment).data, status=201)

    @extend_schema(
        methods=["GET"], responses={(200, "*/*"): OpenApiTypes.BINARY}, parameters=[FILE_PARAMETER]
    )
    @extend_schema(methods=["DELETE"], responses={204: None}, parameters=[FILE_PARAMETER])
    @action(
        detail=True, methods=["get", "delete"], url_path=r"attachments/(?P<file_id>\d+)",
        filterset_class=None,
    )  # fmt: skip
    def attachment(self, request, pk=None, file_id=None):
        document = self.get_object()
        attachment = get_object_or_404(document.attachments, pk=file_id)
        if request.method == "GET":
            if not request.user.has_grant(Perm.COST_VIEW):
                raise PermissionDenied()  # hisob-fakturada narxlar bor
            return FileResponse(
                attachment.file.open("rb"), as_attachment=True, filename=attachment.name
            )
        if document.status != Document.Status.DRAFT:
            raise Conflict("Tasdiqlangan hujjat faylini o'chirib bo'lmaydi.")
        storage, name = attachment.file.storage, attachment.file.name
        with transaction.atomic():
            audit.record(request, "purchase.file_delete", document, {"file": attachment.name})
            attachment.delete()
            transaction.on_commit(lambda: storage.delete(name))
        return Response(status=204)


class WriteOffFilter(DocumentFilter):
    class Meta:
        model = WriteOff
        fields = ["status", "warehouse", "reason"]


class WriteOffViewSet(DocumentViewSet):
    audit_name = "writeoff"
    queryset = WriteOff.objects.all()
    serializer_class = WriteOffSerializer
    permission_classes = [requires(Perm.STOCK_WRITEOFF)]
    filterset_class = WriteOffFilter


class StockCountFilter(DocumentFilter):
    class Meta:
        model = StockCount
        fields = ["status", "warehouse"]


class StockCountViewSet(DocumentViewSet):
    audit_name = "stockcount"
    queryset = StockCount.objects.select_related("category")
    serializer_class = StockCountSerializer
    permission_classes = [requires(Perm.STOCK_COUNT)]
    filterset_class = StockCountFilter

    def check_confirm(self, user):
        if not user.is_super_admin:
            raise PermissionDenied()  # sanagan odam farqni o'zi tasdiqlamaydi

    @extend_schema(request=None, responses=RefreshResultSerializer)
    @action(detail=True, methods=["post"])
    def refresh(self, request, pk=None):
        return Response({"changed": services.refresh_count(self.get_object())})


class MovementFilter(django_filters.FilterSet):
    date_from = django_filters.DateFilter("created_at", lookup_expr="date__gte")
    date_to = django_filters.DateFilter("created_at", lookup_expr="date__lte")

    class Meta:
        model = StockMovement
        fields = ["warehouse", "variant", "kind", "document_id"]


class MovementViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    queryset = StockMovement.objects.select_related(
        "warehouse__branch", "variant__product", "actor"
    )
    serializer_class = MovementSerializer
    permission_classes = [requires(Perm.STOCK_VIEW)]
    filterset_class = MovementFilter

    def get_queryset(self):
        allowed = self.request.user.accessible_warehouses()
        return super().get_queryset().filter(warehouse__in=allowed)


class StockFilter(django_filters.FilterSet):
    search = django_filters.CharFilter(method="by_search")
    category = django_filters.ModelChoiceFilter(
        queryset=Category.objects.all(), method="by_category"
    )
    product = django_filters.NumberFilter("product_id")
    price_min = django_filters.NumberFilter("price", lookup_expr="gte")
    price_max = django_filters.NumberFilter("price", lookup_expr="lte")
    state = django_filters.ChoiceFilter(
        choices=[("in", "Bor"), ("low", "Kam qolgan"), ("out", "Tugagan")], method="by_state"
    )

    def by_search(self, queryset, name, term):
        return search_variants(queryset, term)

    @extend_schema_field(OpenApiTypes.INT)
    def by_category(self, queryset, name, category):
        return queryset.filter(product__category__in=category.subtree_ids())

    def by_state(self, queryset, name, state):
        rules = {"in": Q(available__gt=0), "low": Q(is_low=True), "out": Q(available=0)}
        return queryset.filter(rules[state])


class StockScopeFilter(django_filters.FilterSet):
    warehouse = django_filters.ModelChoiceFilter(
        field_name="pk", queryset=Warehouse.objects.all(), method="by_pk"
    )
    branch = django_filters.ModelChoiceFilter(queryset=Branch.objects.all())

    def by_pk(self, queryset, name, warehouse):
        return queryset.filter(pk=warehouse.pk)


class StockViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    """Barcha filiallar bo'yicha qoldiq qidiruvi."""

    queryset = selectors.ProductVariant.objects.none()
    serializer_class = StockSerializer
    permission_classes = [requires(Perm.STOCK_VIEW)]
    filterset_class = StockFilter
    search_fields = []

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return self.queryset
        user = self.request.user
        scope = StockScopeFilter(
            self.request.query_params, queryset=selectors.visible_warehouses(user)
        )
        return selectors.stock_overview(user, scope.qs)

    @extend_schema(parameters=[OpenApiParameter("warehouse", int), OpenApiParameter("branch", int)])
    def list(self, request, *args, **kwargs):
        return super().list(request, *args, **kwargs)

    @extend_schema(responses=StockPlaceOptionSerializer(many=True), filters=False)
    @action(detail=False, pagination_class=None, filterset_class=None)
    def places(self, request):
        """Qoldiq sahifasi filtri uchun xodim ko'ra oladigan barcha faol omborlar."""
        warehouses = (
            selectors.visible_warehouses(request.user)
            .filter(is_active=True)
            .select_related("branch")
            .order_by("branch__name", "name")
        )
        own = set(request.user.accessible_warehouses().values_list("pk", flat=True))
        rows = [{"id": w.pk, "label": str(w), "is_own": w.pk in own} for w in warehouses]
        return Response(StockPlaceOptionSerializer(rows, many=True).data)


class StockSummaryView(APIView):
    permission_classes = [requires(Perm.STOCK_VIEW)]

    @extend_schema(responses=StockSummarySerializer)
    def get(self, request):
        user = request.user
        overview = selectors.stock_overview(user, selectors.visible_warehouses(user))
        totals = overview.order_by().aggregate(
            products=Count("pk"),
            units=Sum("on_hand", default=0),
            low=Count("pk", filter=Q(is_low=True)),
            incoming_units=Sum("incoming", default=0),
            total_value=Sum("value", default=0),
        )
        totals["value"] = totals.pop("total_value")
        totals["incoming"] = totals.pop("incoming_units")
        return Response(StockSummarySerializer(totals, context={"request": request}).data)
