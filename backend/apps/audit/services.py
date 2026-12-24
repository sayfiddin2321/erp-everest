from rest_framework.throttling import BaseThrottle

from .models import AuditLog


def client_ip(request) -> str | None:
    # get_ident NUM_PROXIES sozlamasini hisobga oladi, soxta X-Forwarded-For o'tmaydi.
    return BaseThrottle().get_ident(request) or None


def record(request, action: str, instance=None, changes: dict | None = None, actor=None):
    if actor is None and request.user.is_authenticated:
        actor = request.user
    return AuditLog.objects.create(
        actor=actor,
        action=action,
        object_type=instance._meta.model_name if instance else "",
        object_id=str(instance.pk) if instance else "",
        object_label=str(instance)[:255] if instance else "",
        changes=changes or {},
        ip_address=client_ip(request),
    )


def diff(before: dict, after: dict) -> dict:
    return {
        key: {"old": before.get(key), "new": value}
        for key, value in after.items()
        if before.get(key) != value
    }
