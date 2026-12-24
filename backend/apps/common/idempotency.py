import hashlib
import json
from functools import wraps

from django.db import transaction
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.utils.encoders import JSONEncoder

from .exceptions import Conflict
from .models import ProcessedRequest


def idempotent(view):
    """Pul yoki sotuv yaratadigan POST uchun: bir xil kalit bilan faqat bir marta bajariladi.

    Parallel takror so'rov birinchisi tugashini kutadi va o'sha javobni oladi. Xato bilan tugagan
    so'rov kalitni band qilmaydi, uni tuzatib qayta yuborish mumkin.
    """

    @wraps(view)
    def wrapper(self, request, *args, **kwargs):
        key = request.headers.get("Idempotency-Key", "")
        if not 8 <= len(key) <= 64:
            raise ValidationError("Idempotency-Key sarlavhasi kerak (8-64 belgi).")
        body = json.dumps(request.data, cls=JSONEncoder, sort_keys=True)
        fingerprint = hashlib.sha256(f"{request.path}\n{body}".encode()).hexdigest()
        user = request.user if request.user.is_authenticated else None
        with transaction.atomic():
            record, created = ProcessedRequest.objects.get_or_create(
                user=user, key=key, defaults={"fingerprint": fingerprint}
            )
            if not created:
                if record.fingerprint != fingerprint:
                    raise Conflict("So'rov boshqa ma'lumot bilan yuborilgan. Sahifani yangilang.")
                return Response(record.response, status=record.status)
            response = view(self, request, *args, **kwargs)
            record.response = json.loads(json.dumps(response.data, cls=JSONEncoder))
            record.status = response.status_code
            record.save(update_fields=["response", "status"])
            return response

    return wrapper
