from django.contrib import admin

from .models import (
    LotAllocation,
    PurchaseAttachment,
    PurchaseItem,
    PurchaseReceipt,
    StockBalance,
    StockCount,
    StockCountItem,
    StockLot,
    StockMovement,
    Supplier,
    WriteOff,
    WriteOffItem,
)


class ReadOnlyLedgerAdmin(admin.ModelAdmin):
    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(Supplier)
class SupplierAdmin(admin.ModelAdmin):
    list_display = ["name", "phone", "address", "is_active"]
    list_filter = ["is_active"]
    search_fields = ["name", "phone", "address"]


@admin.register(StockBalance)
class StockBalanceAdmin(admin.ModelAdmin):
    list_display = ["warehouse", "variant", "on_hand", "reserved", "incoming"]
    list_filter = ["warehouse"]
    search_fields = ["variant__sku", "variant__product__name", "warehouse__name"]


@admin.register(StockLot)
class StockLotAdmin(admin.ModelAdmin):
    list_display = ["id", "warehouse", "variant", "received_on", "quantity", "remaining", "cost", "remaining_cost"]
    list_filter = ["warehouse", "received_on"]
    search_fields = ["variant__sku", "variant__product__name", "warehouse__name"]


@admin.register(StockMovement)
class StockMovementAdmin(ReadOnlyLedgerAdmin):
    list_display = ["created_at", "warehouse", "variant", "kind", "quantity", "cost", "balance_after", "document_number", "actor"]
    list_filter = ["kind", "warehouse"]
    search_fields = ["document_number", "variant__sku", "variant__product__name", "actor__username"]
    date_hierarchy = "created_at"


@admin.register(LotAllocation)
class LotAllocationAdmin(ReadOnlyLedgerAdmin):
    list_display = ["id", "movement", "lot", "quantity", "cost"]
    search_fields = ["movement__document_number", "lot__variant__sku"]


class PurchaseItemInline(admin.TabularInline):
    model = PurchaseItem
    extra = 0


class PurchaseAttachmentInline(admin.TabularInline):
    model = PurchaseAttachment
    extra = 0


@admin.register(PurchaseReceipt)
class PurchaseReceiptAdmin(admin.ModelAdmin):
    list_display = ["id", "warehouse", "supplier", "date", "status", "transport_cost", "other_cost", "created_by", "created_at"]
    list_filter = ["status", "warehouse", "supplier"]
    search_fields = ["id", "supplier__name", "note"]
    date_hierarchy = "created_at"
    inlines = [PurchaseItemInline, PurchaseAttachmentInline]


class WriteOffItemInline(admin.TabularInline):
    model = WriteOffItem
    extra = 0


@admin.register(WriteOff)
class WriteOffAdmin(admin.ModelAdmin):
    list_display = ["id", "warehouse", "reason", "status", "created_by", "created_at"]
    list_filter = ["status", "reason", "warehouse"]
    search_fields = ["id", "note"]
    date_hierarchy = "created_at"
    inlines = [WriteOffItemInline]


class StockCountItemInline(admin.TabularInline):
    model = StockCountItem
    extra = 0


@admin.register(StockCount)
class StockCountAdmin(admin.ModelAdmin):
    list_display = ["id", "warehouse", "category", "status", "created_by", "created_at"]
    list_filter = ["status", "warehouse", "category"]
    search_fields = ["id", "note"]
    date_hierarchy = "created_at"
    inlines = [StockCountItemInline]
