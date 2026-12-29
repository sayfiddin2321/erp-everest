"""Sozlamalar muhit o'zgaruvchilaridan olinadi.

DEBUG standart holatda o'chiq: productionda SECRET_KEY yoki baza sozlanmagan bo'lsa,
server ishga tushmaydi. Lokal qiymatlar `backend/.env` faylida turadi.
"""

import os
from datetime import timedelta
from pathlib import Path

from celery.schedules import crontab
from django.core.exceptions import ImproperlyConfigured

BASE_DIR = Path(__file__).resolve().parent.parent


def _load_env_file(path: Path) -> None:
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        key, separator, value = line.strip().partition("=")
        if separator and not key.startswith("#"):
            os.environ.setdefault(key.strip(), value.strip())


_load_env_file(BASE_DIR / ".env")


def env(name: str, default: str | None = None) -> str:
    value = os.environ.get(name, default)
    if value is None:
        raise ImproperlyConfigured(f"{name} muhit o'zgaruvchisi berilmagan")
    return value


def env_bool(name: str, default: bool = False) -> bool:
    return env(name, str(default)).lower() in {"1", "true", "yes"}


def env_list(name: str, default: str = "") -> list[str]:
    return [item.strip() for item in env(name, default).split(",") if item.strip()]


DEBUG = env_bool("DEBUG")
SECRET_KEY = env("SECRET_KEY")
if not DEBUG and len(SECRET_KEY) < 50:
    raise ImproperlyConfigured("SECRET_KEY kamida 50 ta tasodifiy belgi bo'lsin")
ALLOWED_HOSTS = env_list("ALLOWED_HOSTS", "localhost,127.0.0.1")
CSRF_TRUSTED_ORIGINS = env_list("CSRF_TRUSTED_ORIGINS")

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "django.contrib.postgres",
    "rest_framework",
    "rest_framework_simplejwt.token_blacklist",
    "django_filters",
    "drf_spectacular",
    "apps.common",
    "apps.audit",
    "apps.locations",
    "apps.accounts",
    "apps.catalog",
    "apps.inventory",
    "apps.transfers",
    "apps.finance",
    "apps.sales",
    "apps.orders",
    "apps.telegram",
    "apps.reports",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"
TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ]
        },
    }
]

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": env("POSTGRES_DB"),
        "USER": env("POSTGRES_USER"),
        "PASSWORD": env("POSTGRES_PASSWORD"),
        "HOST": env("POSTGRES_HOST"),
        "PORT": env("POSTGRES_PORT", "5432"),
        "CONN_MAX_AGE": 60,
        "CONN_HEALTH_CHECKS": True,
        # Qidiruvda bitta-ikkita harf xatosiga yo'l qo'yadi (standart 0.6 juda qattiq).
        "OPTIONS": {"options": "-c pg_trgm.word_similarity_threshold=0.5"},
    }
}
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# REDIS_URL bo'lmasa (lokal ish) kesh xotirada, Celery vazifalari esa joyida bajariladi.
REDIS_URL = env("REDIS_URL", "")
if not REDIS_URL and not DEBUG:
    raise ImproperlyConfigured("Productionda REDIS_URL majburiy")
CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.redis.RedisCache",
        "LOCATION": f"{REDIS_URL}/1",
    }
    if REDIS_URL
    else {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}
}
CELERY_BROKER_URL = f"{REDIS_URL}/0" if REDIS_URL else "memory://"
CELERY_TASK_ALWAYS_EAGER = not REDIS_URL
CELERY_TASK_IGNORE_RESULT = True
CELERY_TIMEZONE = "Asia/Tashkent"
CELERY_BEAT_SCHEDULE = {
    "watch": {"task": "common.watch", "schedule": crontab()},
    "telegram-deliver": {"task": "telegram.deliver", "schedule": crontab()},
    "telegram-low-stock": {"task": "telegram.low_stock", "schedule": crontab(hour=9, minute=0)},
    "telegram-report": {"task": "telegram.daily_report", "schedule": crontab(hour=20, minute=0)},
    "telegram-forget": {"task": "telegram.forget", "schedule": crontab(hour=3, minute=50)},
    "flush-expired-tokens": {
        "task": "accounts.flush_expired_tokens",
        "schedule": crontab(hour=3, minute=30),
    },
    "forget-old-requests": {
        "task": "common.forget_old_requests",
        "schedule": crontab(hour=3, minute=40),
    },
}

# Token bo'lmasa Telegram qismi o'chiq turadi, qolgan tizim ishlayveradi.
BACKUP_STATUS_FILE = env("BACKUP_STATUS_FILE", "")  # bo'sh: zaxira kuzatilmaydi
COMPANY_NAME = env("COMPANY_NAME", "Everest")
SITE_URL = env("SITE_URL", "http://localhost:3000").rstrip("/")
TELEGRAM_BOT_TOKEN = env("TELEGRAM_BOT_TOKEN", "")
TELEGRAM_BOT_USERNAME = env("TELEGRAM_BOT_USERNAME", "").lstrip("@")
TELEGRAM_APP_NAME = env("TELEGRAM_APP_NAME", "")
TELEGRAM_CHANNEL = env("TELEGRAM_CHANNEL", "")

AUTH_USER_MODEL = "accounts.User"
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": f"django.contrib.auth.password_validation.{name}"}
    for name in (
        "UserAttributeSimilarityValidator",
        "MinimumLengthValidator",
        "CommonPasswordValidator",
        "NumericPasswordValidator",
    )
]

LANGUAGE_CODE = "uz"
TIME_ZONE = "Asia/Tashkent"
USE_I18N = True
USE_TZ = True

STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
MEDIA_URL = "/media/"
MEDIA_ROOT = BASE_DIR / "media"
# Hujjat nusxalari: Nginx tarqatmaydi, faqat ruxsatni tekshiradigan API orqali beriladi.
PRIVATE_MEDIA_ROOT = BASE_DIR / "private_media"

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": ["apps.accounts.authentication.SessionAuthentication"],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_PARSER_CLASSES": [
        "rest_framework.parsers.JSONParser",
        "rest_framework.parsers.MultiPartParser",
    ],
    "DEFAULT_PAGINATION_CLASS": "apps.common.pagination.PageNumberPagination",
    "DEFAULT_FILTER_BACKENDS": [
        "django_filters.rest_framework.DjangoFilterBackend",
        "rest_framework.filters.SearchFilter",
        "rest_framework.filters.OrderingFilter",
    ],
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "DEFAULT_THROTTLE_CLASSES": [
        "rest_framework.throttling.AnonRateThrottle",
        "rest_framework.throttling.UserRateThrottle",
    ],
    "DEFAULT_THROTTLE_RATES": {
        "anon": "120/min",
        "user": "600/min",
        "login_ip": "20/min",
        "login_username": "10/min",
        "telegram_login": "120/min",
        "store_order": "60/hour",
        "store_track": "20/min",
    },
    # Nginx ortida mijoz IP manzilini to'g'ri aniqlash uchun ishonchli proksilar soni.
    "NUM_PROXIES": int(env("NUM_PROXIES", "0")),
    "EXCEPTION_HANDLER": "apps.common.exceptions.exception_handler",
}

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=10),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=14),
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": True,
    # Parol o'zgarsa, eski access tokenlar ham darhol yaroqsiz bo'ladi.
    "CHECK_REVOKE_TOKEN": True,
}
# 2FA sukut bo'yicha o'chiq (xohlasangiz .env da REQUIRE_2FA=true qilib yoqish mumkin).
REQUIRE_2FA = env_bool("REQUIRE_2FA", False)
REFRESH_COOKIE_NAME = "everest_refresh"
REFRESH_COOKIE_PATH = "/api/v1/auth/"

SPECTACULAR_SETTINGS = {
    "TITLE": "Everest API",
    "VERSION": "1.0.0",
    "SERVE_INCLUDE_SCHEMA": False,
    "ENUM_NAME_OVERRIDES": {
        "DocumentStatusEnum": "apps.inventory.models.Document.Status",
        "TransferStatusEnum": "apps.transfers.models.StockTransfer.Status",
        "SaleStatusEnum": "apps.sales.models.Sale.Status",
        "OrderStatusEnum": "apps.orders.models.Order.Status",
        "OrderSourceEnum": "apps.orders.models.Order.Source",
        "PaymentMethodEnum": "apps.finance.models.Method",
        "MovementKindEnum": "apps.inventory.models.StockMovement.Kind",
        "MoneyEntryKindEnum": "apps.finance.models.MoneyEntry.Kind",
        "BranchKindEnum": "apps.locations.models.Branch.Kind",
        "CashOperationKindEnum": "apps.finance.serializers.OPERATION_KINDS",
    },
    "SERVE_PERMISSIONS": [
        "rest_framework.permissions.AllowAny" if DEBUG else "rest_framework.permissions.IsAdminUser"
    ],
    "SERVE_AUTHENTICATION": ["rest_framework.authentication.SessionAuthentication"],
}

SESSION_COOKIE_SECURE = CSRF_COOKIE_SECURE = not DEBUG
SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = "DENY"
if not DEBUG:
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    SECURE_HSTS_SECONDS = 60 * 60 * 24 * 30

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {"json": {"()": "apps.common.logging.JsonFormatter"}},
    "handlers": {
        "console": {"class": "logging.StreamHandler", "formatter": "json"},
        "errors": {"class": "apps.common.logging.ErrorCounter", "level": "ERROR"},
    },
    "loggers": {
        "django.request": {"handlers": ["errors"]},
        "celery.app.trace": {"handlers": ["errors"]},
    },
    "root": {"handlers": ["console"], "level": "INFO"},
}
