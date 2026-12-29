from django.contrib import admin

from .models import Branch, Warehouse


class WarehouseInline(admin.TabularInline):
    model = Warehouse
    extra = 0


@admin.register(Branch)
class BranchAdmin(admin.ModelAdmin):
    list_display = ["name", "code", "kind", "phone", "manager", "is_active", "created_at"]
    list_filter = ["kind", "is_active"]
    search_fields = ["name", "code", "address", "phone"]
    inlines = [WarehouseInline]


@admin.register(Warehouse)
class WarehouseAdmin(admin.ModelAdmin):
    list_display = ["name", "branch", "is_default", "is_active", "created_at"]
    list_filter = ["branch", "is_default", "is_active"]
    search_fields = ["name", "branch__name", "address"]
