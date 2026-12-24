"""Ikki bosqichli kirish: telefondagi ilova har 30 soniyada beradigan kod (TOTP, RFC 6238)."""

import base64
import hashlib
import hmac
import secrets
import time
from urllib.parse import quote, urlencode

from django.conf import settings
from django.core.cache import cache
from django.db import transaction
from django.utils import timezone
from reportlab.graphics.barcode.qrencoder import QRCode, QRErrorCorrectLevel
from rest_framework import exceptions

from .models import SecondFactor, User

STEP = 30
RECOVERY_CODES = 10
MAX_ATTEMPTS = 5
LOCK_SECONDS = 15 * 60


class OtpRequired(exceptions.AuthenticationFailed):
    default_code = "otp_required"


class OtpInvalid(exceptions.AuthenticationFailed):
    default_code = "otp_invalid"


class SetupRequired(exceptions.PermissionDenied):
    default_code = "otp_setup_required"


def enabled(user: User) -> SecondFactor | None:
    return SecondFactor.objects.filter(user=user, confirmed_at__isnull=False).first()


def must_set_up(user: User) -> bool:
    return settings.REQUIRE_2FA and user.is_super_admin and enabled(user) is None


def totp(secret: str, step: int) -> str:
    digest = hmac.digest(base64.b32decode(secret), step.to_bytes(8), "sha1")
    offset = digest[-1] & 15
    number = int.from_bytes(digest[offset : offset + 4]) & 0x7FFFFFFF
    return f"{number % 1_000_000:06}"


def _matching_step(secret: str, code: str) -> int | None:
    """Telefon soati yarim daqiqagacha farq qilishi mumkin."""
    now = int(time.time()) // STEP
    for step in (now, now - 1, now + 1):
        if hmac.compare_digest(totp(secret, step), code):
            return step
    return None


def _hash(code: str) -> str:
    return hashlib.sha256(code.encode()).hexdigest()


def _clean(code: str) -> str:
    return "".join(code.lower().replace("-", "").split())


def count_attempt(user: User) -> str:
    """Urinish tekshiruvdan oldin sanaladi: parallel so'rovlar ham chegaradan o'tolmaydi."""
    key = f"otp-attempts:{user.pk}"
    cache.add(key, 0, LOCK_SECONDS)
    if cache.incr(key) > MAX_ATTEMPTS:
        raise exceptions.Throttled()
    return key


@transaction.atomic
def verify(user: User, code: str) -> bool:
    """Ilova kodi yoki zaxira kod. Ikkalasi ham faqat bir marta ishlaydi."""
    key = count_attempt(user)
    factor = SecondFactor.objects.select_for_update().get(user=user, confirmed_at__isnull=False)
    code = _clean(code)
    step = _matching_step(factor.secret, code)
    if step is not None and step > factor.last_step:
        factor.last_step = step
    elif _hash(code) in factor.recovery_codes:
        factor.recovery_codes.remove(_hash(code))
    else:
        return False
    factor.save(update_fields=["last_step", "recovery_codes"])
    cache.delete(key)
    return True


def start(user: User) -> dict:
    """Yangi kalit tasdiqlanguncha eskisi ishlayveradi."""
    secret = base64.b32encode(secrets.token_bytes(20)).decode()
    SecondFactor.objects.update_or_create(user=user, defaults={"pending_secret": secret})
    issuer = settings.COMPANY_NAME
    query = urlencode({"secret": secret, "issuer": issuer}, quote_via=quote)
    uri = f"otpauth://totp/{quote(f'{issuer}:{user.username}')}?{query}"
    return {"secret": secret, "uri": uri, "qr": qr_path(uri)}


@transaction.atomic
def confirm(user: User, code: str) -> list[str] | None:
    key = count_attempt(user)
    factor = SecondFactor.objects.select_for_update().filter(user=user).first()
    if factor is None or not factor.pending_secret:
        return None
    step = _matching_step(factor.pending_secret, _clean(code))
    if step is None:
        return None
    alphabet = "abcdefghjkmnpqrstuvwxyz23456789"
    codes = ["".join(secrets.choice(alphabet) for _ in range(10)) for _ in range(RECOVERY_CODES)]
    factor.secret, factor.pending_secret = factor.pending_secret, ""
    factor.confirmed_at, factor.last_step = timezone.now(), step
    factor.recovery_codes = [_hash(item) for item in codes]
    factor.save()
    cache.delete(key)
    return [f"{item[:5]}-{item[5:]}" for item in codes]


def remove(user: User) -> bool:
    return bool(SecondFactor.objects.filter(user=user).delete()[0])


def qr_path(text: str) -> dict:
    """QR kod SVG `path` ko'rinishida: tashqi xizmatga maxfiy kalit yuborilmaydi."""
    code = QRCode(None, QRErrorCorrectLevel.M)
    code.addData(text)
    code.make()
    size = code.getModuleCount()
    cells = (f"M{x} {y}h1v1h-1z" for y in range(size) for x in range(size) if code.isDark(y, x))
    return {"size": size, "path": "".join(cells)}
