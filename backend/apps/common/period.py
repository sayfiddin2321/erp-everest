from datetime import date, datetime, time, timedelta

from django.db.models import Q
from django.utils import timezone


def during(field: str, start: date, end: date) -> Q:
    """Toshkent vaqti bo'yicha kunlar oralig'i. Ustunga funksiya qo'llanmaydi: indeks ishlaydi."""
    first = timezone.make_aware(datetime.combine(start, time.min))
    after = timezone.make_aware(datetime.combine(end + timedelta(days=1), time.min))
    return Q(**{f"{field}__gte": first, f"{field}__lt": after})
