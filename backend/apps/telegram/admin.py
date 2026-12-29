from django.contrib import admin, messages
from django.utils import timezone

from apps.common.exceptions import Conflict

from . import services, tasks
from .models import ChannelPost, LinkCode, Notification, TelegramAccount, TelegramSettings


@admin.register(TelegramSettings)
class TelegramSettingsAdmin(admin.ModelAdmin):
    list_display = ["__str__", "bot_username", "channel", "app_name", "site_url", "updated_at"]
    fields = ["bot_token", "bot_username", "channel", "app_name", "site_url", "updated_at"]
    readonly_fields = ["updated_at"]
    actions = ["setup_bot_action", "check_status_action"]

    def has_add_permission(self, request):
        return not TelegramSettings.objects.exists()

    def has_delete_permission(self, request, obj=None):
        return False

    @admin.action(description="Telegram botni ulash (Webhook + Do'kon menyusi + Buyruqlar)")
    def setup_bot_action(self, request, queryset):
        try:
            result = services.setup_bot()
            self.message_user(
                request,
                f"Bot ulandi: @{result['bot']} | Kanal: {result['channel_title'] or result['channel'] or 'kiritilmagan'}",
                messages.SUCCESS,
            )
        except Conflict as error:
            self.message_user(request, str(error.detail), messages.ERROR)

    @admin.action(description="Bot va kanal holatini tekshirish")
    def check_status_action(self, request, queryset):
        st = services.status()
        if not st["configured"]:
            self.message_user(request, "Bot token yoki username kiritilmagan.", messages.WARNING)
            return
        if st["bot_error"]:
            self.message_user(request, f"Bot xatosi: {st['bot_error']}", messages.ERROR)
        elif st["channel_error"]:
            self.message_user(request, f"Bot @{st['bot']} OK, lekin kanal xatosi: {st['channel_error']}", messages.WARNING)
        else:
            self.message_user(
                request,
                f"Hammasi joyida! Bot: @{st['bot']}, Kanal: {st['channel_title'] or st['channel'] or '—'}",
                messages.SUCCESS,
            )


@admin.register(TelegramAccount)
class TelegramAccountAdmin(admin.ModelAdmin):
    list_display = ["telegram_id", "name", "username", "user", "can_message", "created_at"]
    list_filter = ["can_message"]
    search_fields = ["telegram_id", "name", "username", "user__username", "user__full_name"]
    raw_id_fields = ["user"]


@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = ["id", "account", "short_text", "path", "attempts", "sent_at", "next_attempt_at"]
    list_filter = ["sent_at"]
    search_fields = ["text", "path", "account__name", "account__username"]
    readonly_fields = ["created_at"]
    actions = ["retry_notifications", "deliver_now_action"]

    @admin.display(description="Xabar")
    def short_text(self, obj):
        return obj.text[:70]

    @admin.action(description="Qayta yuborish navbatiga qo'yish")
    def retry_notifications(self, request, queryset):
        updated = queryset.update(attempts=0, sent_at=None, next_attempt_at=timezone.now())
        self.message_user(request, f"{updated} ta xabar qayta navbatga qo'yildi.", messages.SUCCESS)

    @admin.action(description="Kutilayotgan xabarlarni hozir yuborish")
    def deliver_now_action(self, request, queryset):
        tasks.deliver()
        self.message_user(request, "Xabarlarni yuborish jarayoni ishga tushirildi.", messages.SUCCESS)


@admin.register(ChannelPost)
class ChannelPostAdmin(admin.ModelAdmin):
    list_display = ["id", "product", "message_id", "actor", "created_at"]
    search_fields = ["product__name", "message_id", "actor__username"]
    readonly_fields = ["created_at"]


@admin.register(LinkCode)
class LinkCodeAdmin(admin.ModelAdmin):
    list_display = ["user", "expires_at"]
    search_fields = ["user__username", "user__full_name"]
