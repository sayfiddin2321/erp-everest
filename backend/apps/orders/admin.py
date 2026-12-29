from django.contrib import admin

from .models import Order, OrderEvent, OrderItem, StoreSettings


@admin.register(StoreSettings)
class StoreSettingsAdmin(admin.ModelAdmin):
    list_display = ["__str__", "phone", "address", "work_hours", "telegram", "instagram"]

    def has_add_permission(self, request):
        return not StoreSettings.objects.exists()

    def has_delete_permission(self, request, obj=None):
        return False


class OrderItemInline(admin.TabularInline):
    model = OrderItem
    extra = 0


class OrderEventInline(admin.TabularInline):
    model = OrderEvent
    extra = 0
    readonly_fields = ["status", "actor", "comment", "created_at"]
    can_delete = False

    def has_add_permission(self, request, obj=None):
        return False


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = ["id", "status", "source", "name", "phone", "delivery_method", "total", "warehouse", "created_at"]
    list_filter = ["status", "source", "delivery_method", "warehouse"]
    search_fields = ["id", "name", "phone", "address", "comment", "note"]
    date_hierarchy = "created_at"
    inlines = [OrderItemInline, OrderEventInline]
