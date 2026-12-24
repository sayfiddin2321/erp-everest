from datetime import timedelta

from celery import shared_task
from django.utils import timezone

from . import monitoring
from .models import ProcessedRequest


@shared_task(name="common.forget_old_requests")
def forget_old_requests():
    limit = timezone.now() - timedelta(days=7)
    ProcessedRequest.objects.filter(created_at__lt=limit).delete()


@shared_task(name="common.watch")
def watch():
    monitoring.watch()
