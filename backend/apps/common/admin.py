from django.contrib import admin

from .models import ProcessedRequest


@admin.register(ProcessedRequest)
class ProcessedRequestAdmin(admin.ModelAdmin):
    list_display = ["id", "user", "key", "status", "created_at"]
    list_filter = ["status"]
    search_fields = ["key", "user__username"]
    date_hierarchy = "created_at"
