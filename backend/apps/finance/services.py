"""Pul hisobi yadrosi. Hisob qoldig'ini o'zgartiradigan yagona joy.

Qulflash tartibi hamma joyda bir xil: hujjat, keyin ombor qoldig'i, oxirida pul hisobi.
"""

from decimal import Decimal

from django.db import transaction
from django.utils import timezone

from apps.common.exceptions import Conflict

from .models import CashClosing, Method, MoneyAccount, MoneyDocument, MoneyEntry

Kind = MoneyEntry.Kind


def lock_account(branch_id: int, method: str) -> MoneyAccount:
    key = {"branch_id": branch_id, "method": method}
    MoneyAccount.objects.bulk_create([MoneyAccount(**key)], ignore_conflicts=True)
    return MoneyAccount.objects.select_for_update().get(**key)


def post(
    branch_id: int,
    method: str,
    amount: Decimal,
    kind: str,
    actor,
    *,
    document_id: int | None = None,
    number: str = "",
    note: str = "",
    is_reversal: bool = False,
) -> MoneyEntry:
    account = lock_account(branch_id, method)
    if account.balance + amount < 0:
        raise Conflict(f"{Method(method).label} hisobida yetarli mablag' yo'q.")
    account.balance += amount
    account.save(update_fields=["balance"])
    return MoneyEntry.objects.create(
        account=account,
        kind=kind,
        amount=amount,
        balance_after=account.balance,
        is_reversal=is_reversal,
        document_id=document_id,
        document_number=number,
        note=note,
        actor=actor,
    )


def _post_document(document: MoneyDocument, amount: Decimal, actor, **extra) -> None:
    post(
        document.branch_id,
        document.method,
        amount,
        document.ENTRY_KIND,
        actor,
        document_id=document.pk,
        number=document.number,
        **extra,
    )


@transaction.atomic
def register(document: MoneyDocument) -> MoneyDocument:
    """Yangi pul hujjatini saqlaydi va hisobga o'tkazadi."""
    document.save()
    _post_document(document, document.SIGN * document.amount, document.created_by)
    return document


@transaction.atomic
def reverse(document: MoneyDocument, reason: str, actor) -> MoneyDocument:
    document = type(document).objects.select_for_update(of=("self",)).get(pk=document.pk)
    if document.reversed_at:
        raise Conflict("Hujjat allaqachon storno qilingan.")
    _post_document(document, -document.SIGN * document.amount, actor, note=reason, is_reversal=True)
    document.reversed_by, document.reversed_at = actor, timezone.now()
    document.reversal_reason = reason
    document.save(update_fields=["reversed_by", "reversed_at", "reversal_reason"])
    return document


@transaction.atomic
def move(source: tuple[int, str], target: tuple[int, str], amount: Decimal, note: str, actor):
    for branch_id, method in sorted((source, target)):
        lock_account(branch_id, method)
    post(*source, -amount, Kind.MOVE, actor, note=note)
    post(*target, amount, Kind.MOVE, actor, note=note)


@transaction.atomic
def close_cash(branch_id: int, expected: Decimal, actual: Decimal, note: str, actor) -> CashClosing:
    account = lock_account(branch_id, Method.CASH)
    if account.balance != expected:
        raise Conflict("Sanash davomida kassa o'zgargan. Yangilab, qayta sanang.")
    closing = CashClosing.objects.create(
        branch_id=branch_id, expected=expected, actual=actual, note=note, created_by=actor
    )
    if closing.difference:
        post(
            branch_id,
            Method.CASH,
            closing.difference,
            Kind.DIFFERENCE,
            actor,
            document_id=closing.pk,
            number=closing.number,
            note=note,
        )
    return closing
