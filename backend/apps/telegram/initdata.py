"""Mini App yuborgan `initData` ni tekshirish.

https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
"""

import hashlib
import hmac
import json
import time
from dataclasses import dataclass
from urllib.parse import parse_qsl

from django.conf import settings
from rest_framework import exceptions

LOGIN_MAX_AGE = 60 * 60
STORE_MAX_AGE = 24 * 60 * 60
CLOCK_SKEW = 60


class InvalidInitData(exceptions.AuthenticationFailed):
    default_code = "telegram_invalid"


@dataclass(frozen=True)
class TelegramUser:
    id: int
    name: str
    username: str
    can_message: bool


def signature(fields: dict[str, str], token: str) -> str:
    text = "\n".join(f"{key}={fields[key]}" for key in sorted(fields) if key != "hash")
    secret = hmac.new(b"WebAppData", token.encode(), hashlib.sha256).digest()
    return hmac.new(secret, text.encode(), hashlib.sha256).hexdigest()


def verify(raw: str, max_age: int) -> TelegramUser:
    token = settings.TELEGRAM_BOT_TOKEN
    if not token or len(raw) > 8192:
        raise InvalidInitData()
    try:
        pairs = parse_qsl(raw, keep_blank_values=True, strict_parsing=True)
        fields = dict(pairs)
        if len(fields) != len(pairs):
            raise ValueError("takroriy maydon")
        expected = signature(fields, token).encode()
        if not hmac.compare_digest(expected, fields["hash"].encode()):
            raise ValueError("imzo mos emas")
        if not -CLOCK_SKEW <= time.time() - int(fields["auth_date"]) <= max_age:
            raise ValueError("eskirgan")
        user = json.loads(fields["user"])
        names = (user.get("first_name", ""), user.get("last_name", ""))
        return TelegramUser(
            id=int(user["id"]),
            name=" ".join(filter(None, names))[:130],
            username=user.get("username", "")[:64],
            can_message=user.get("allows_write_to_pm") is True,
        )
    except (ValueError, KeyError, TypeError, AttributeError) as error:
        raise InvalidInitData() from error
