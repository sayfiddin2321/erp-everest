from django.db import transaction
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken

from apps.common.exceptions import Conflict

from . import two_factor
from .models import User


def revoke_sessions(user: User) -> None:
    """Parol almashganda, hisob bloklanganda yoki Telegram uzilganda. Telegram bog'lanishi ham
    kirish yo'li, shuning uchun u ham uziladi."""
    from apps.telegram.services import unlink

    unlink(user)
    close_sessions(user)


def close_sessions(user: User) -> None:
    BlacklistedToken.objects.bulk_create(
        [
            BlacklistedToken(token=token)
            for token in OutstandingToken.objects.filter(user=user, blacklistedtoken__isnull=True)
        ],
        ignore_conflicts=True,
    )


@transaction.atomic
def reset_two_factor(user: User) -> bool:
    removed = two_factor.remove(user)
    if removed:
        revoke_sessions(user)
    return removed


@transaction.atomic
def ensure_other_super_admin(user: User) -> None:
    """Tizim boshqaruvchisiz qolmasligi kerak. Qulf parallel so'rovlardan himoya qiladi."""
    admins = list(
        User.objects.select_for_update()
        .filter(role=User.Role.SUPER_ADMIN, is_active=True)
        .order_by("pk")
        .values_list("pk", flat=True)
    )
    if admins == [user.pk]:
        raise Conflict("Bu yagona faol Super Admin. Avval boshqa Super Admin tayinlang.")
