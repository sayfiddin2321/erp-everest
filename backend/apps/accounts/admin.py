from django import forms
from django.conf import settings
from django.contrib import admin, messages
from django.contrib.admin.forms import AdminAuthenticationForm
from rest_framework.exceptions import Throttled

from . import services, two_factor
from .models import EmployeeAssignment, SecondFactor, User


class AdminLoginForm(AdminAuthenticationForm):
    code = forms.CharField(
        label="Ilova kodi",
        max_length=20,
        required=False,
        widget=forms.TextInput(attrs={"autocomplete": "one-time-code"}),
    )

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        if not settings.REQUIRE_2FA:
            self.fields["code"].widget = forms.HiddenInput()

    def confirm_login_allowed(self, user):
        super().confirm_login_allowed(user)
        if not two_factor.enabled(user):
            if settings.REQUIRE_2FA:
                raise forms.ValidationError("Avval ERP profilida ikki bosqichli kirishni yoqing.")
            return
        try:
            valid = two_factor.verify(user, self.cleaned_data.get("code", ""))
        except Throttled as error:
            raise forms.ValidationError("Urinishlar ko'p. 15 daqiqadan keyin kiring.") from error
        if not valid:
            raise forms.ValidationError("Ilova kodi noto'g'ri yoki ishlatilgan.")


admin.site.login_form = AdminLoginForm
admin.site.login_template = "accounts/admin_login.html"
admin.site.site_header = "EVEREST MEBEL — Django Admin (Favqulodda Boshqaruv)"
admin.site.site_title = "EVEREST Admin"
admin.site.index_title = "Barcha tizim ma'lumotlari va favqulodda sozlamalar"


class AssignmentInline(admin.TabularInline):
    model = EmployeeAssignment
    extra = 0


class UserAdminForm(forms.ModelForm):
    new_password = forms.CharField(
        label="Yangi parol (favqulodda almashtirish)",
        required=False,
        widget=forms.PasswordInput(render_value=False),
        help_text="Parolni o'zgartirmasangiz bo'sh qoldiring.",
    )

    class Meta:
        model = User
        fields = [
            "username",
            "full_name",
            "phone",
            "role",
            "is_active",
            "is_superuser",
            "discount_limit",
            "granted_permissions",
        ]

    def save(self, commit=True):
        user = super().save(commit=False)
        raw = self.cleaned_data.get("new_password")
        if raw:
            user.set_password(raw)
        if commit:
            user.save()
        return user


@admin.register(User)
class UserAdmin(admin.ModelAdmin):
    form = UserAdminForm
    list_display = ["username", "full_name", "phone", "role", "is_active", "is_superuser", "last_login"]
    list_filter = ["role", "is_active", "is_superuser"]
    search_fields = ["username", "full_name", "phone"]
    readonly_fields = ["last_login", "last_seen_at", "created_at"]
    inlines = [AssignmentInline]
    actions = ["activate_users", "deactivate_users", "reset_2fa_action"]

    @admin.action(description="Tanlangan hisoblarni faollashtirish")
    def activate_users(self, request, queryset):
        updated = queryset.update(is_active=True)
        self.message_user(request, f"{updated} ta hisob faollashtirildi.", messages.SUCCESS)

    @admin.action(description="Tanlangan hisoblarni bloklash")
    def deactivate_users(self, request, queryset):
        updated = queryset.exclude(pk=request.user.pk).update(is_active=False)
        self.message_user(request, f"{updated} ta hisob bloklandi.", messages.WARNING)

    @admin.action(description="Tanlangan hisoblarda 2FA ni bekor qilish (favqulodda)")
    def reset_2fa_action(self, request, queryset):
        count = 0
        for user in queryset:
            if two_factor.enabled(user):
                two_factor.reset(user)
                services.revoke_sessions(user)
                count += 1
        self.message_user(request, f"{count} ta foydalanuvchida 2FA bekor qilindi.", messages.SUCCESS)


@admin.register(EmployeeAssignment)
class EmployeeAssignmentAdmin(admin.ModelAdmin):
    list_display = ["user", "branch", "warehouse"]
    list_filter = ["branch", "warehouse"]
    search_fields = ["user__username", "user__full_name", "branch__name", "warehouse__name"]


@admin.register(SecondFactor)
class SecondFactorAdmin(admin.ModelAdmin):
    list_display = ["user", "confirmed_at", "last_step"]
    search_fields = ["user__username", "user__full_name"]
    readonly_fields = ["secret", "pending_secret", "confirmed_at", "last_step", "recovery_codes"]
