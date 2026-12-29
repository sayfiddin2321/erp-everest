from django.contrib import admin

from .models import CashClosing, Expense, MoneyAccount, MoneyEntry, SupplierPayment


@admin.register(MoneyAccount)
class MoneyAccountAdmin(admin.ModelAdmin):
    list_display = ["branch", "method", "balance"]
    list_filter = ["branch", "method"]
    search_fields = ["branch__name"]


@admin.register(MoneyEntry)
class MoneyEntryAdmin(admin.ModelAdmin):
    list_display = ["created_at", "account", "kind", "amount", "balance_after", "is_reversal", "document_number", "actor"]
    list_filter = ["kind", "is_reversal", "account__branch", "account__method"]
    search_fields = ["document_number", "note", "actor__username"]
    date_hierarchy = "created_at"

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(Expense)
class ExpenseAdmin(admin.ModelAdmin):
    list_display = ["id", "branch", "category", "method", "amount", "date", "created_by", "reversed_at"]
    list_filter = ["branch", "category", "method"]
    search_fields = ["note", "created_by__username"]
    date_hierarchy = "date"


@admin.register(SupplierPayment)
class SupplierPaymentAdmin(admin.ModelAdmin):
    list_display = ["id", "branch", "supplier", "method", "amount", "created_by", "created_at", "reversed_at"]
    list_filter = ["branch", "method", "supplier"]
    search_fields = ["supplier__name", "note"]
    date_hierarchy = "created_at"


@admin.register(CashClosing)
class CashClosingAdmin(admin.ModelAdmin):
    list_display = ["created_at", "branch", "expected", "actual", "created_by"]
    list_filter = ["branch"]
    search_fields = ["note", "branch__name"]
    date_hierarchy = "created_at"

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
