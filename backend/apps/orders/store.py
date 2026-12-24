"""Ochiq do'kon API'si: kirish talab qilinmaydi.

Bu yerdan faqat mijoz ko'rishi mumkin bo'lgan ma'lumot chiqadi: aniq qoldiq, tannarx, filial
narxlari va xodimlar ismi hech qachon qo'shilmaydi.
"""

import django_filters
from django.db.models import F, IntegerField, Max, Min, OuterRef, Prefetch, Subquery, Sum, Value
from django.db.models.functions import Coalesce
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils.text import slugify
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema, extend_schema_field
from rest_framework import mixins, serializers, viewsets
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from rest_framework.views import APIView

from apps.catalog.models import Category, Product, ProductImage, ProductVariant
from apps.catalog.search import search_variants
from apps.common.idempotency import idempotent
from apps.finance.serializers import AMOUNT
from apps.locations.models import Branch
from apps.sales.models import Sale, SaleItem
from apps.sales.serializers import normalize_phone
from apps.telegram.services import customer as telegram_customer

from . import services
from .models import Order, OrderEvent, OrderItem, StoreSettings
from .payments import PROVIDERS
from .selectors import Availability, availability, listed_products, listed_variants
from .serializers import StoreSettingsSerializer


def slug(item) -> str:
    """Manzilda id birinchi turadi: nom o'zgarsa ham eski havola ishlaydi."""
    return "-".join(filter(None, [str(item.pk), slugify(item.name)]))


def pickup_branches():
    return Branch.objects.filter(is_active=True, kind=Branch.Kind.STORE)


class PublicView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]


class ReadOnlyPublic(PublicView):
    """O'qish so'rovlari asosan Next.js serveridan bitta IP bilan keladi, shuning uchun
    cheklov bu yerda emas, Nginx'da."""

    throttle_classes = []


# ---------- Ma'lumot


class PickupSerializer(serializers.ModelSerializer):
    class Meta:
        model = Branch
        fields = ["id", "name", "address", "phone"]


class PaymentOptionSerializer(serializers.Serializer):
    code = serializers.CharField()
    label = serializers.CharField()


class StoreInfoSerializer(StoreSettingsSerializer):
    branches = serializers.SerializerMethodField()
    payment_options = serializers.SerializerMethodField()

    class Meta(StoreSettingsSerializer.Meta):
        fields = [*StoreSettingsSerializer.Meta.fields, "branches", "payment_options"]

    @extend_schema_field(PickupSerializer(many=True))
    def get_branches(self, _):
        return PickupSerializer(pickup_branches(), many=True).data

    @extend_schema_field(PaymentOptionSerializer(many=True))
    def get_payment_options(self, _):
        return PaymentOptionSerializer(PROVIDERS.values(), many=True).data


class InfoView(ReadOnlyPublic):
    @extend_schema(responses=StoreInfoSerializer)
    def get(self, request):
        return Response(StoreInfoSerializer(StoreSettings.load()).data)


class StoreCategorySerializer(serializers.Serializer):
    id = serializers.IntegerField()
    slug = serializers.CharField()
    name = serializers.CharField()
    parent = serializers.IntegerField(allow_null=True)
    products = serializers.IntegerField(help_text="Ichki bo'limlar bilan")
    image = serializers.CharField(allow_null=True, help_text="Eng yangi rasmli mahsulotniki")


class CategoriesView(ReadOnlyPublic):
    @extend_schema(responses=StoreCategorySerializer(many=True))
    def get(self, request):
        categories = {category.pk: category for category in Category.objects.all()}
        totals = dict.fromkeys(categories, 0)
        shown = listed_products(listed_variants()).order_by("pk")
        images: dict[int, str] = {}
        pictured = ProductImage.objects.filter(product__in=shown, position=0)
        first = {image.product_id: image.small_url for image in pictured}
        for product_id, category_id in shown.values_list("pk", "category"):
            while category_id:
                totals[category_id] += 1
                if product_id in first:
                    images[category_id] = first[product_id]
                category_id = categories[category_id].parent_id
        rows = [
            {
                "id": category.pk,
                "slug": slug(category),
                "name": category.name,
                "parent": category.parent_id,
                "products": totals[category.pk],
                "image": images.get(category.pk),
            }
            for category in categories.values()
            if totals[category.pk]
        ]
        return Response(StoreCategorySerializer(rows, many=True).data)


# ---------- Katalog


def old_price(variant) -> str | None:
    """Do'kondagi oddiy narx, onlayn narx undan arzon bo'lsa. Sun'iy "eski narx" yo'q."""
    return str(variant.price) if variant.amount < variant.price else None


class StoreVariantSerializer(serializers.ModelSerializer):
    price = serializers.DecimalField(**AMOUNT, source="amount")
    old_price = serializers.SerializerMethodField(help_text="Chegirma bo'lsa, oddiy narx")
    availability = serializers.SerializerMethodField()

    class Meta:
        model = ProductVariant
        fields = [
            "id", "sku", "color", "material", "length_mm", "width_mm", "height_mm",
            "price", "old_price", "availability",
        ]  # fmt: skip

    def get_old_price(self, variant) -> str | None:
        return old_price(variant)

    def get_availability(self, variant) -> Availability:
        return availability(variant.free)


class StoreProductSerializer(serializers.ModelSerializer):
    slug = serializers.SerializerMethodField()
    category_name = serializers.CharField(source="category.name")
    brand_name = serializers.CharField(source="brand.name", default=None)
    price = serializers.DecimalField(**AMOUNT, source="amount", help_text="Eng arzon varianti")
    old_price = serializers.SerializerMethodField(help_text="Shu variantning chegirmasiz narxi")
    has_more_prices = serializers.SerializerMethodField()
    image = serializers.SerializerMethodField()
    colors = serializers.SerializerMethodField()
    availability = serializers.SerializerMethodField(help_text="Eng yaxshi varianti bo'yicha")

    class Meta:
        model = Product
        fields = [
            "id", "slug", "name", "category_name", "brand_name", "price", "old_price",
            "has_more_prices", "image", "colors", "availability",
        ]  # fmt: skip

    def get_slug(self, product) -> str:
        return slug(product)

    def get_old_price(self, product) -> str | None:
        return old_price(min(product.listed, key=lambda variant: (variant.amount, variant.pk)))

    def get_has_more_prices(self, product) -> bool:
        return len({variant.amount for variant in product.listed}) > 1

    def get_image(self, product) -> str | None:
        images = product.images.all()
        return images[0].small_url if images else None

    def get_colors(self, product) -> list[str]:
        return list(dict.fromkeys(v.color for v in product.listed if v.color))

    def get_availability(self, product) -> Availability:
        return availability(max(variant.free for variant in product.listed))


class StoreProductDetailSerializer(StoreProductSerializer):
    category = serializers.SerializerMethodField(help_text="Kategoriya slug'i")
    images = serializers.SerializerMethodField()
    variants = StoreVariantSerializer(source="listed", many=True)

    class Meta(StoreProductSerializer.Meta):
        fields = [
            *StoreProductSerializer.Meta.fields,
            "category", "model", "description", "images", "variants",
        ]  # fmt: skip

    def get_category(self, product) -> str:
        return slug(product.category)

    def get_images(self, product) -> list[str]:
        return [image.file.url for image in product.images.all()]


class StoreVariantFilter(django_filters.FilterSet):
    """Barcha shartlar bitta variantga qo'yiladi: "oq va 1 mln gacha" ikki xil variantdan
    yig'ilmaydi."""

    category = django_filters.ModelChoiceFilter(
        queryset=Category.objects.all(), method="by_category"
    )
    search = django_filters.CharFilter(method="by_search")
    brand = django_filters.CharFilter("product__brand__name")
    color = django_filters.CharFilter("color", lookup_expr="iexact")
    material = django_filters.CharFilter("material", lookup_expr="iexact")
    price_min = django_filters.NumberFilter("amount", lookup_expr="gte")
    price_max = django_filters.NumberFilter("amount", lookup_expr="lte")
    in_stock = django_filters.BooleanFilter(method="by_stock")
    on_sale = django_filters.BooleanFilter(method="by_sale")
    ids = django_filters.CharFilter(method="by_ids", help_text="Mahsulot raqamlari: 3,8,12")

    class Meta:
        model = ProductVariant
        fields = []

    @extend_schema_field(OpenApiTypes.INT)
    def by_category(self, queryset, name, category):
        return queryset.filter(product__category__in=category.subtree_ids())

    def by_search(self, queryset, name, term):
        return search_variants(queryset, term[:100])

    def by_stock(self, queryset, name, value):
        return queryset.filter(free__gt=0) if value else queryset

    def by_sale(self, queryset, name, value):
        return queryset.filter(amount__lt=F("price")) if value else queryset

    def by_ids(self, queryset, name, text):
        ids = [int(part) for part in text.split(",")[:100] if part.isdecimal() and len(part) < 16]
        return queryset.filter(product__in=ids)


ORDERING = {
    "popular": ("-sold", "-created_at", "-pk"),
    "new": ("-created_at", "-pk"),
    "price": ("amount", "pk"),
    "-price": ("-amount", "pk"),
    "name": ("name", "pk"),
}


def with_sold(products):
    """`sold`: sotilgani, qaytarilganlarini ayirib."""
    sold = (
        SaleItem.objects.filter(variant__product=OuterRef("pk"), sale__status=Sale.Status.COMPLETED)
        .order_by()
        .values("variant__product")
        .annotate(total=Sum(F("quantity") - F("returned_quantity")))
        .values("total")
    )
    return products.annotate(sold=Coalesce(Subquery(sold, output_field=IntegerField()), Value(0)))


class StoreProductFilter(StoreVariantFilter):
    ordering = django_filters.ChoiceFilter(
        choices=[(key, key) for key in ORDERING], method="ignore"
    )

    def ignore(self, queryset, name, value):
        return queryset


class StoreProductViewSet(
    mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet
):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = []
    queryset = ProductVariant.objects.none()
    filterset_class = StoreProductFilter
    search_fields = ordering_fields = []
    lookup_value_regex = r"\d+"

    def get_serializer_class(self):
        listing = self.action == "list"
        return StoreProductSerializer if listing else StoreProductDetailSerializer

    def _loaded(self, products):
        return products.select_related("category", "brand").prefetch_related(
            "images", Prefetch("variants", listed_variants().order_by("pk"), to_attr="listed")
        )

    def list(self, request):
        variants = self.filter_queryset(listed_variants())
        key = request.query_params.get("ordering") or "new"
        products = self._loaded(listed_products(variants))
        if key == "popular":
            products = with_sold(products)
        page = self.paginate_queryset(products.order_by(*ORDERING[key]))
        return self.get_paginated_response(self.get_serializer(page, many=True).data)

    def retrieve(self, request, pk=None):
        product = get_object_or_404(self._loaded(listed_products(listed_variants())), pk=pk)
        return Response(self.get_serializer(product).data)


class FacetsSerializer(serializers.Serializer):
    brands = serializers.ListField(child=serializers.CharField())
    colors = serializers.ListField(child=serializers.CharField())
    materials = serializers.ListField(child=serializers.CharField())
    price_min = serializers.DecimalField(**AMOUNT, allow_null=True)
    price_max = serializers.DecimalField(**AMOUNT, allow_null=True)


class FacetsView(ReadOnlyPublic):
    """Kategoriya yoki qidiruv ichida qanday filtrlar borligi."""

    @extend_schema(responses=FacetsSerializer)
    def get(self, request):
        scope = {k: v for k, v in request.query_params.items() if k in ("category", "search")}
        form = StoreVariantFilter(scope, queryset=listed_variants())
        if not form.is_valid():
            raise Http404
        variants = form.qs.order_by()

        def values(field: str) -> list[str]:
            found = variants.values_list(field, flat=True).distinct()
            return sorted({value for value in found if value}, key=str.lower)

        prices = variants.aggregate(price_min=Min("amount"), price_max=Max("amount"))
        data = {
            "brands": values("product__brand__name"),
            "colors": values("color"),
            "materials": values("material"),
            **prices,
        }
        return Response(FacetsSerializer(data).data)


# ---------- Savat va buyurtma


class CartLineSerializer(serializers.Serializer):
    variant = serializers.IntegerField(min_value=1)
    quantity = serializers.IntegerField(min_value=1, max_value=100)


class CartSerializer(serializers.Serializer):
    items = CartLineSerializer(many=True, allow_empty=False, max_length=50)

    def validate_items(self, items):
        if len({item["variant"] for item in items}) != len(items):
            raise serializers.ValidationError("Bitta mahsulot ikki marta kiritilgan.")
        return items

    def lines(self) -> dict[int, int]:
        return {item["variant"]: item["quantity"] for item in self.validated_data["items"]}


class CartItemSerializer(StoreVariantSerializer):
    variant = serializers.IntegerField(source="pk")
    name = serializers.CharField(source="product.name")
    slug = serializers.SerializerMethodField()
    image = serializers.SerializerMethodField()

    class Meta:
        model = ProductVariant
        fields = [
            "variant", "name", "slug", "color", "material", "image", "price", "old_price",
            "availability",
        ]  # fmt: skip

    def get_slug(self, variant) -> str:
        return slug(variant.product)

    def get_image(self, variant) -> str | None:
        images = variant.product.images.all()
        return images[0].small_url if images else None


class CartView(PublicView):
    """Savat brauzerda turadi, narx va mavjudlik esa har safar shu yerdan olinadi.
    Sotuvdan chiqqan mahsulot javobga kirmaydi."""

    @extend_schema(request=CartSerializer, responses=CartItemSerializer(many=True))
    def post(self, request):
        form = CartSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        found = listed_variants().prefetch_related("product__images").filter(pk__in=form.lines())
        return Response(CartItemSerializer(found, many=True).data)


class OrderCreateSerializer(CartSerializer):
    name = serializers.CharField(max_length=150)
    phone = serializers.CharField(max_length=30)
    delivery_method = serializers.ChoiceField(choices=Order.Delivery.choices)
    address = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")
    pickup_branch = serializers.PrimaryKeyRelatedField(
        queryset=pickup_branches(), required=False, allow_null=True, default=None
    )
    comment = serializers.CharField(max_length=1000, required=False, allow_blank=True, default="")
    payment_provider = serializers.ChoiceField(
        choices=[(code, provider.label) for code, provider in PROVIDERS.items()]
    )
    expected_total = serializers.DecimalField(
        **AMOUNT, min_value=0, help_text="Mijoz ko'rgan summa"
    )

    def validate_phone(self, value):
        return normalize_phone(value)

    def validate(self, attrs):
        if attrs["delivery_method"] == Order.Delivery.PICKUP:
            if attrs["pickup_branch"] is None:
                raise serializers.ValidationError({"pickup_branch": ["Do'konni tanlang."]})
            attrs["address"] = ""
        else:
            if not attrs["address"]:
                raise serializers.ValidationError({"address": ["Manzilni kiriting."]})
            attrs["pickup_branch"] = None
        return attrs


class OrderCreatedSerializer(serializers.Serializer):
    number = serializers.CharField()
    total = serializers.DecimalField(**AMOUNT)
    payment_url = serializers.CharField(allow_null=True)


class OrderThrottle(AnonRateThrottle):
    scope = "store_order"


class TrackThrottle(AnonRateThrottle):
    scope = "store_track"


class OrderCreateView(PublicView):
    """Mini App'dan kelganda imzolangan `X-Telegram-Init-Data` sarlavhasi ham bo'ladi."""

    throttle_classes = [OrderThrottle]

    def get_authenticate_header(self, request):
        return 'Telegram realm="miniapp"'

    @extend_schema(request=OrderCreateSerializer, responses={201: OrderCreatedSerializer})
    @idempotent
    def post(self, request):
        form = OrderCreateSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        details = {key: value for key, value in form.validated_data.items() if key != "items"}
        account = telegram_customer(request)
        if account:
            details |= {"telegram": account, "source": Order.Source.TELEGRAM}
        order = services.place(lines=form.lines(), **details)
        result = {
            "number": order.number,
            "total": order.total,
            "payment_url": PROVIDERS[order.payment_provider].start(order),
        }
        return Response(OrderCreatedSerializer(result).data, status=201)


class TrackSerializer(serializers.Serializer):
    number = serializers.CharField(max_length=20)
    phone = serializers.CharField(max_length=30)

    def validate_phone(self, value):
        return normalize_phone(value)


class TrackedItemSerializer(serializers.ModelSerializer):
    name = serializers.CharField(source="variant.display_name")
    total = serializers.DecimalField(**AMOUNT)

    class Meta:
        model = OrderItem
        fields = ["name", "quantity", "total"]


class TrackedEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = OrderEvent
        fields = ["status", "created_at"]


class TrackedOrderSerializer(serializers.ModelSerializer):
    number = serializers.CharField()
    items = TrackedItemSerializer(many=True)
    events = TrackedEventSerializer(many=True)
    pickup = PickupSerializer(source="pickup_branch", allow_null=True)

    class Meta:
        model = Order
        fields = [
            "number", "status", "created_at", "delivery_method", "pickup", "items", "events",
            "subtotal", "service_fee", "total",
        ]  # fmt: skip


class TrackView(PublicView):
    """Raqam va telefon birga to'g'ri kelsa ko'rsatadi. Telefon manzil satriga tushmasligi
    uchun POST."""

    throttle_classes = [TrackThrottle]

    @extend_schema(request=TrackSerializer, responses=TrackedOrderSerializer)
    def post(self, request):
        form = TrackSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        digits = "".join(filter(str.isdecimal, form.validated_data["number"]))[:18]
        orders = Order.objects.select_related("pickup_branch").prefetch_related(
            "items__variant__product", "events"
        )
        order = get_object_or_404(orders, pk=int(digits or 0), phone=form.validated_data["phone"])
        return Response(TrackedOrderSerializer(order).data)
