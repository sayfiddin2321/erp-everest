from django.contrib import admin

from .models import Brand, BranchPrice, Category, PriceHistory, Product, ProductImage, ProductVariant


class ProductVariantInline(admin.TabularInline):
    model = ProductVariant
    extra = 0
    fields = ["sku", "barcode", "color", "material", "price", "online_price", "min_stock", "is_active"]


class ProductImageInline(admin.TabularInline):
    model = ProductImage
    extra = 0
    fields = ["file", "position"]


class BranchPriceInline(admin.TabularInline):
    model = BranchPrice
    extra = 0


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = ["name", "parent", "position"]
    list_filter = ["parent"]
    search_fields = ["name"]


@admin.register(Brand)
class BrandAdmin(admin.ModelAdmin):
    list_display = ["name"]
    search_fields = ["name"]


@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = ["name", "category", "brand", "model", "is_active", "is_online", "created_at"]
    list_filter = ["is_active", "is_online", "category", "brand"]
    search_fields = ["name", "model", "description"]
    inlines = [ProductVariantInline, ProductImageInline]


@admin.register(ProductVariant)
class ProductVariantAdmin(admin.ModelAdmin):
    list_display = ["sku", "product", "color", "material", "price", "online_price", "min_stock", "is_active"]
    list_filter = ["is_active", "product__category"]
    search_fields = ["sku", "barcode", "product__name", "color", "material"]
    inlines = [BranchPriceInline]


@admin.register(BranchPrice)
class BranchPriceAdmin(admin.ModelAdmin):
    list_display = ["variant", "branch", "price"]
    list_filter = ["branch"]
    search_fields = ["variant__sku", "variant__product__name", "branch__name"]


@admin.register(ProductImage)
class ProductImageAdmin(admin.ModelAdmin):
    list_display = ["id", "product", "position", "file"]
    search_fields = ["product__name"]


@admin.register(PriceHistory)
class PriceHistoryAdmin(admin.ModelAdmin):
    list_display = ["created_at", "variant", "branch", "is_online", "old_price", "new_price", "actor"]
    list_filter = ["is_online", "branch"]
    search_fields = ["variant__sku", "variant__product__name", "actor__username"]
    date_hierarchy = "created_at"

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
