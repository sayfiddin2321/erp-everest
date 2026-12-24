from django import forms
from django.conf import settings
from django.contrib import admin
from django.contrib.admin.forms import AdminAuthenticationForm
from rest_framework.exceptions import Throttled

from . import two_factor
from .models import User


class AdminLoginForm(AdminAuthenticationForm):
    code = forms.CharField(
        label="Ilova kodi",
        max_length=20,
        required=False,
        widget=forms.TextInput(attrs={"autocomplete": "one-time-code"}),
    )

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


@admin.register(User)
class UserAdmin(admin.ModelAdmin):
    """Faqat ko'rish: o'zgartirishlar ERP orqali o'tadi va auditga yoziladi."""

    list_display = ["username", "full_name", "role", "is_active", "last_login"]
    list_filter = ["role", "is_active"]
    search_fields = ["username", "full_name"]
    exclude = ["password"]

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
