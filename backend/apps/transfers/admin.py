from django.contrib import admin

from .models import StockTransfer, TransferEvent, TransferItem


class TransferItemInline(admin.TabularInline):
    model = TransferItem
    extra = 0


class TransferEventInline(admin.TabularInline):
    model = TransferEvent
    extra = 0
    readonly_fields = ["action", "comment", "actor", "created_at"]
    can_delete = False

    def has_add_permission(self, request, obj=None):
        return False


@admin.register(StockTransfer)
class StockTransferAdmin(admin.ModelAdmin):
    list_display = ["id", "source", "destination", "status", "created_by", "created_at"]
    list_filter = ["status", "source", "destination"]
    search_fields = ["id", "note", "source__name", "destination__name"]
    date_hierarchy = "created_at"
    inlines = [TransferItemInline, TransferEventInline]
