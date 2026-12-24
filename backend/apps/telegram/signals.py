from django.db.models.signals import post_save
from django.dispatch import receiver

from apps.audit.models import AuditLog
from apps.orders.models import OrderEvent

from . import notify


@receiver(post_save, sender=AuditLog)
def audit_saved(instance, created, **kwargs):
    if created and instance.object_id:
        notify.safely(notify.on_audit, instance)


@receiver(post_save, sender=OrderEvent)
def order_event_saved(instance, created, **kwargs):
    if created:
        notify.safely(notify.on_order_event, instance)
