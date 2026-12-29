from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from apps.telegram import bot, client, services
from apps.telegram.views import webhook_secret


class Command(BaseCommand):
    help = "Botni saytga ulaydi: webhook, menyu tugmasi va buyruqlar. Qayta ishga tushirsa bo'ladi"

    def handle(self, *args, **options):
        if not client.enabled():
            raise CommandError("TELEGRAM_BOT_TOKEN va TELEGRAM_BOT_USERNAME kiritilmagan")
        site = settings.SITE_URL
        if not site.startswith("https://"):
            raise CommandError("SITE_URL https:// bilan boshlanishi kerak")
        try:
            client.call(
                "setWebhook",
                url=f"{site}/api/v1/telegram/webhook/",
                secret_token=webhook_secret(),
                allowed_updates=bot.UPDATES,
            )
            client.call(
                "setChatMenuButton",
                menu_button={"type": "web_app", "text": "Do'kon", "web_app": {"url": f"{site}/tg"}},
            )
            client.call(
                "setMyCommands",
                commands=[
                    {"command": "start", "description": "Do'konni ochish"},
                    {"command": "katalog", "description": "Mebellar katalogi"},
                    {"command": "aksiyalar", "description": "Chegirma va aksiyalar"},
                    {"command": "buyurtma", "description": "Buyurtmalar holati"},
                    {"command": "aloqa", "description": "Manzil va telefon"},
                ],
            )
        except client.TelegramError as error:
            raise CommandError(str(error)) from error
        for key, value in services.status().items():
            self.stdout.write(f"{key}: {value}")
