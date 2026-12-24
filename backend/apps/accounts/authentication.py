from datetime import timedelta

from django.db.models import Q
from django.utils import timezone
from drf_spectacular.contrib.rest_framework_simplejwt import SimpleJWTScheme
from rest_framework_simplejwt.authentication import JWTAuthentication

from . import two_factor
from .models import User

SEEN_EVERY = timedelta(minutes=1)


def mark_seen(user: User) -> None:
    """Kuzatuv sahifasi uchun. Har so'rovda emas, daqiqada ko'pi bilan bir marta yoziladi."""
    now = timezone.now()
    if user.last_seen_at is None or user.last_seen_at < now - SEEN_EVERY:
        stale = Q(last_seen_at=None) | Q(last_seen_at__lt=now - SEEN_EVERY)
        User.objects.filter(stale, pk=user.pk).update(last_seen_at=now)


class SessionAuthentication(JWTAuthentication):
    """Super Admin 2FA ni yoqmaguncha faqat uni yoqish sahifasi ishlaydi."""

    def authenticate(self, request):
        result = super().authenticate(request)
        if result is None:
            return None
        view = request.parser_context.get("view")
        if not getattr(view, "open_before_2fa", False) and two_factor.must_set_up(result[0]):
            raise two_factor.SetupRequired()
        mark_seen(result[0])
        return result


class SessionScheme(SimpleJWTScheme):
    """API hujjati uchun: kirish usuli o'zgarmagan."""

    target_class = SessionAuthentication
