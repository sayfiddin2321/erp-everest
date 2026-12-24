"""Onlayn to'lov ulanadigan joy.

Payme yoki Click uchun shu interfeysdagi sinf yozilib, `PROVIDERS` ga qo'shiladi.
Do'kon to'lov usullari ro'yxatini shu yerdan oladi.
"""

from typing import Protocol

from .models import Order


class PaymentProvider(Protocol):
    code: str
    label: str

    def start(self, order: Order) -> str | None:
        """Mijoz o'tadigan to'lov sahifasi. None: oldindan to'lov kerak emas."""


class OnReceipt:
    code = "on_receipt"
    label = "Qabul qilganda to'lash"

    def start(self, order: Order) -> None:
        return None


PROVIDERS: dict[str, PaymentProvider] = {provider.code: provider for provider in (OnReceipt(),)}
