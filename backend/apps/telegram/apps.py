from django.apps import AppConfig


class TelegramConfig(AppConfig):
    name = "apps.telegram"

    def ready(self):
        from . import signals  # noqa: F401
