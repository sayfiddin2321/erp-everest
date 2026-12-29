from django.contrib import admin

from .models import Customer, Payment, Sale, SaleItem, SaleReturn, SaleReturnItem


@admin.register(Customer)
class CustomerAdmin(admin.ModelAdmin):
    list_display = ["name", "phone", "address", "created_at"]
    search_fields = ["name", "phone", "address", "note"]


class SaleItemInline(admin.TabularInline):
    model = SaleItem
    extra = 0


class PaymentInline(admin.TabularInline):
    model = Payment
    extra = 0


@admin.register(Sale)
class SaleAdmin(admin.ModelAdmin):
    list_display = ["id", "warehouse", "customer", "status", "total", "paid", "discount", "created_by", "created_at"]
    list_filter = ["status", "warehouse"]
    search_fields = ["id", "customer__name", "customer__phone", "note"]
    date_hierarchy = "created_at"
    inlines = [SaleItemInline, PaymentInline]


@admin.register(Payment)
class PaymentAdmin(admin.ModelAdmin):
    list_display = ["id", "sale", "branch", "method", "amount", "created_by", "created_at", "reversed_at"]
    list_filter = ["branch", "method"]
    search_fields = ["sale__id", "sale__customer__name"]
    date_hierarchy = "created_at"


class SaleReturnItemInline(admin.TabularInline):
    model = SaleReturnItem
    extra = 0
    can_delete = False

    def has_add_permission(self, request, obj=None):
        return False


@admin.register(SaleReturn)
class SaleReturnAdmin(admin.ModelAdmin):
    list_display = ["id", "sale", "total", "refunded", "method", "reason", "created_by", "created_at"]
    list_filter = ["method"]
    search_fields = ["sale__id", "reason"]
    date_hierarchy = "created_at"
    inlines = [SaleReturnItemInline]

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
