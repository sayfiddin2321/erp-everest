from django.core.management.base import BaseCommand, CommandError

from apps.accounts import services
from apps.accounts.models import User
from apps.audit.models import AuditLog


class Command(BaseCommand):
    help = "Telefon va zaxira kodlar yo'qolganda ikki bosqichli kirishni o'chiradi."

    def add_arguments(self, parser):
        parser.add_argument("username")

    def handle(self, username, **options):
        user = User.objects.filter(username__iexact=username).first()
        if user is None:
            raise CommandError("Bunday login yo'q.")
        if not services.reset_two_factor(user):
            raise CommandError("Bu hisobda ikki bosqichli kirish yoqilmagan.")
        AuditLog.objects.create(
            action="user.2fa_reset",
            object_type="user",
            object_id=str(user.pk),
            object_label=str(user)[:255],
            changes={"via": "server"},
        )
        self.stdout.write("O'chirildi. Foydalanuvchi keyingi kirishda uni qayta yoqadi.")
