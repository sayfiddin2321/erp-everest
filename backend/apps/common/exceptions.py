"""Barcha API xatolari bitta ko'rinishda: {"error": {"code", "message", "fields"}}."""

from rest_framework import exceptions, status
from rest_framework.views import exception_handler as drf_exception_handler

MESSAGES = {
    "not_authenticated": "Tizimga kiring.",
    "invalid_credentials": "Login yoki parol noto'g'ri.",
    "otp_required": "Telefondagi ilova ko'rsatgan kodni kiriting.",
    "otp_invalid": "Kod noto'g'ri yoki ishlatilgan. Yangi kodni kiriting.",
    "otp_setup_required": "Avval ikki bosqichli kirishni yoqing.",
    "authentication_failed": "Seans yaroqsiz. Qaytadan kiring.",
    "token_not_valid": "Seans muddati tugagan. Qaytadan kiring.",
    "telegram_invalid": "Telegram seansi eskirgan. Ilovani yopib, qayta oching.",
    "permission_denied": "Bu amal uchun ruxsatingiz yo'q.",
    "not_found": "Ma'lumot topilmadi.",
    "method_not_allowed": "Bu amal qo'llab-quvvatlanmaydi.",
    "throttled": "Urinishlar soni oshib ketdi. Birozdan keyin qayta urinib ko'ring.",
}


class Conflict(exceptions.APIException):
    status_code = status.HTTP_409_CONFLICT
    default_code = "conflict"
    default_detail = "Amalni hozirgi holatda bajarib bo'lmaydi."


def exception_handler(exc, context):
    response = drf_exception_handler(exc, context)
    if response is None:
        return None

    if isinstance(exc, exceptions.ValidationError):
        data = response.data
        fields = data if isinstance(data, dict) else {"non_field_errors": data}
        general = fields.get("non_field_errors")
        error = {
            "code": "validation_error",
            "message": str(general[0]) if general else "Ma'lumotlarni tekshiring.",
            "fields": fields,
        }
    else:
        code = getattr(exc, "default_code", None) or {403: "permission_denied"}.get(
            response.status_code, "not_found"
        )
        detail = response.data.get("detail", "") if isinstance(response.data, dict) else ""
        error = {"code": code, "message": MESSAGES.get(code, str(detail)), "fields": {}}
    response.data = {"error": error}
    return response
