import time

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from apps.telegram import bot, client


class Command(BaseCommand):
    help = "Lokal sinov: bot xabarlarini webhooksiz oladi. Faqat DEBUG va alohida sinov boti uchun"

    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError("Productionda webhook ishlaydi: telegram_setup")
        if not client.enabled():
            raise CommandError("TELEGRAM_BOT_TOKEN va TELEGRAM_BOT_USERNAME kiritilmagan")
        try:
            if client.call("getWebhookInfo").get("url"):
                raise CommandError("Bu bot serverga ulangan. Lokal sinov uchun alohida bot oching.")
        except client.TelegramError as error:
            raise CommandError(str(error)) from error
        self.stdout.write("Bot tinglanmoqda. To'xtatish: Ctrl+C")
        offset = 0
        while True:
            try:
                updates = client.call(
                    "getUpdates", wait=25, offset=offset, allowed_updates=bot.UPDATES
                )
            except client.TelegramError as error:
                self.stderr.write(str(error))
                time.sleep(5)
                continue
            for update in updates:
                offset = update["update_id"] + 1
                bot.handle(update)
