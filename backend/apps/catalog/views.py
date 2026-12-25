import django_filters
from django.db import transaction
from django.db.models import Exists, OuterRef, ProtectedError, Q
from django.http import HttpResponse
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import mixins, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import SAFE_METHODS, BasePermission
from rest_framework.response import Response

from apps.accounts.catalog import Perm
from apps.accounts.permissions import IsSuperAdmin, requires
from apps.audit import services as audit
from apps.audit.mixins import AuditedWriteMixin
from apps.common.exceptions import Conflict

from . import excel, services
from .models import Brand, Category, PriceHistory, Product, ProductVariant
from .search import search_variants
from .serializers import (
    BrandSerializer,
    CategorySerializer,
    ImageUploadSerializer,
    PriceHistorySerializer,
    ProductImageSerializer,
    ProductSerializer,
    VariantOptionSerializer,
)

ANY_STOCK_WORK = (
    Perm.PRODUCT_VIEW,
    Perm.STOCK_RECEIVE,
    Perm.STOCK_WRITEOFF,
    Perm.STOCK_COUNT,
    Perm.TRANSFER_REQUEST,
)


class ProductAccess(BasePermission):
    """Ko'rish: product.view. O'zgartirish: faqat Super Admin."""

    def has_permission(self, request, view):
        user = request.user
        if not user.is_authenticated:
            return False
        if request.method in SAFE_METHODS:
            return user.has_grant(Perm.PRODUCT_VIEW)
        return user.is_super_admin


class ReferenceAccess(ProductAccess):
    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return requires(*ANY_STOCK_WORK, Perm.STOCK_VIEW)().has_permission(request, view)
        return super().has_permission(request, view)


class ReferenceViewSet(AuditedWriteMixin, viewsets.ModelViewSet):
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]
    permission_classes = [ReferenceAccess]
    search_fields = ["name"]

    @transaction.atomic
    def perform_destroy(self, instance):
        audit.record(self.request, f"{self.audit_name}.delete", instance)
        try:
            instance.delete()
        except ProtectedError as error:
            raise Conflict("Ichida mahsulot yoki bo'lim bor, avval ularni ko'chiring.") from error


class CategoryViewSet(ReferenceViewSet):
    audit_name = "category"
    queryset = Category.objects.all()
    serializer_class = CategorySerializer
    filterset_fields = ["parent"]

    @transaction.atomic
    def perform_update(self, serializer):
        super().perform_update(serializer)
        category = serializer.instance
        services.refresh_search_text(
            ProductVariant.objects.filter(
                Q(product__category=category) | Q(product__category__parent=category)
            )
        )


class BrandViewSet(ReferenceViewSet):
    audit_name = "brand"
    queryset = Brand.objects.all()
    serializer_class = BrandSerializer

    @transaction.atomic
    def perform_update(self, serializer):
        super().perform_update(serializer)
        services.refresh_search_text(
            ProductVariant.objects.filter(product__brand=serializer.instance)
        )


class ProductFilter(django_filters.FilterSet):
    category = django_filters.ModelChoiceFilter(
        queryset=Category.objects.all(), method="by_category"
    )
    search = django_filters.CharFilter(method="by_search")

    class Meta:
        model = Product
        fields = ["brand", "is_active"]

    def by_category(self, queryset, name, category):
        return queryset.filter(category__in=category.subtree_ids())

    def by_search(self, queryset, name, term):
        found = search_variants(ProductVariant.objects.filter(product=OuterRef("pk")), term)
        return queryset.filter(Exists(found))


class ProductViewSet(
    AuditedWriteMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet,
):
    """O'chirish yo'q: mahsulot arxivlanadi, tarixi saqlanadi."""

    http_method_names = ["get", "post", "patch", "delete", "head", "options"]
    audit_name = "product"
    queryset = Product.objects.select_related("category", "brand").prefetch_related(
        "images", "variants__branch_prices__branch"
    )
    serializer_class = ProductSerializer
    permission_classes = [ProductAccess]
    filterset_class = ProductFilter
    search_fields = []
    ordering_fields = ["name", "created_at"]

    @extend_schema(request=ImageUploadSerializer, responses={201: ProductImageSerializer})
    @action(detail=True, methods=["post"], filterset_class=None)
    def images(self, request, pk=None):
        serializer = ImageUploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            product = self.get_object()
            Product.objects.select_for_update().get(pk=product.pk)
            if product.images.count() >= services.MAX_IMAGES:
                raise Conflict(f"Bitta mahsulotga ko'pi bilan {services.MAX_IMAGES} ta rasm.")
            image = services.add_image(product, serializer.validated_data["file"])
            audit.record(request, "product.image_add", product)
        return Response(ProductImageSerializer(image).data, status=201)

    @extend_schema(
        request=None,
        responses={204: None},
        parameters=[OpenApiParameter("image_id", int, OpenApiParameter.PATH)],
    )
    @action(detail=True, methods=["delete"], url_path=r"images/(?P<image_id>\d+)")
    def image(self, request, pk=None, image_id=None):
        product = self.get_object()
        image = product.images.filter(pk=image_id).first()
        if image:
            storage = image.file.storage
            names = [file.name for file in (image.file, image.thumbnail) if file]
            with transaction.atomic():
                image.delete()
                audit.record(request, "product.image_delete", product)
                transaction.on_commit(lambda: [storage.delete(name) for name in names])
        return Response(status=204)

    @extend_schema(
        request=None,
        responses={204: None},
        parameters=[OpenApiParameter("image_id", int, OpenApiParameter.PATH)],
    )
    @action(detail=True, methods=["post"], url_path=r"images/(?P<image_id>\d+)/primary")
    def primary_image(self, request, pk=None, image_id=None):
        image = self.get_object().images.filter(pk=image_id).first()
        if image is None:
            raise Conflict("Bu rasm allaqachon o'chirilgan.")
        services.make_primary(image)
        return Response(status=204)

    @extend_schema(responses=PriceHistorySerializer(many=True))
    @action(
        detail=True,
        url_path="price-history",
        permission_classes=[IsSuperAdmin],
        filterset_class=None,
    )
    def price_history(self, request, pk=None):
        rows = PriceHistory.objects.filter(variant__product=self.get_object()).select_related(
            "variant__product", "branch", "actor"
        )
        page = self.paginate_queryset(rows)
        return self.get_paginated_response(PriceHistorySerializer(page, many=True).data)

    @extend_schema(responses={(200, excel.XLSX_MIME): OpenApiTypes.BINARY})
    @action(detail=False, url_path="export", pagination_class=None)
    def export_xlsx(self, request):
        queryset = self.filter_queryset(self.get_queryset())
        payload = excel.export_products_xlsx(queryset)
        response = HttpResponse(payload, content_type=excel.XLSX_MIME)
        response["Content-Disposition"] = 'attachment; filename="everest_mahsulotlar.xlsx"'
        return response

    @extend_schema(responses={(200, excel.XLSX_MIME): OpenApiTypes.BINARY}, filters=False)
    @action(
        detail=False,
        url_path="import-template",
        permission_classes=[IsSuperAdmin],
        pagination_class=None,
        filterset_class=None,
    )
    def import_template(self, request):
        payload = excel.build_products_template()
        response = HttpResponse(payload, content_type=excel.XLSX_MIME)
        response["Content-Disposition"] = 'attachment; filename="mahsulotlar_namuna.xlsx"'
        return response

    @extend_schema(request=None, responses={200: OpenApiTypes.OBJECT}, filters=False)
    @action(
        detail=False,
        methods=["post"],
        url_path="import",
        permission_classes=[IsSuperAdmin],
        filterset_class=None,
    )
    def import_xlsx(self, request):
        result = excel.import_products(request.FILES.get("file"), request.user)
        audit.record(request, "product.import", changes=result)
        return Response(result)


class VariantFilter(django_filters.FilterSet):
    search = django_filters.CharFilter(method="by_search")

    def by_search(self, queryset, name, term):
        return search_variants(queryset, term)


class VariantViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    """Hujjatlarda mahsulot tanlash uchun yengil ro'yxat."""

    queryset = (
        ProductVariant.objects.filter(is_active=True, product__is_active=True)
        .select_related("product")
        .prefetch_related("product__images")
    )
    serializer_class = VariantOptionSerializer
    permission_classes = [requires(*ANY_STOCK_WORK)]
    filterset_class = VariantFilter
    search_fields = []
