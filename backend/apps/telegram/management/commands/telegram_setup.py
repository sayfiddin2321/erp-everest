from django.core.management.base import BaseCommand, CommandError

from apps.common.exceptions import Conflict
from apps.telegram import services


class Command(BaseCommand):
    help = "Botni saytga ulaydi: webhook, menyu tugmasi va buyruqlar. Qayta ishga tushirsa bo'ladi"

    def handle(self, *args, **options):
        try:
            result = services.setup_bot()
        except Conflict as error:
            raise CommandError(str(error.detail)) from error
        for key, value in result.items():
            self.stdout.write(f"{key}: {value}")
