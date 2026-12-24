from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone

from apps.common.models import AppendOnlyModel
from apps.inventory.models import MONEY

USER = settings.AUTH_USER_MODEL


class Method(models.TextChoices):
    CASH = "cash", "Naqd"
    CARD = "card", "Karta"
    BANK = "bank", "O'tkazma"


class MoneyAccount(models.Model):
    """Filialning naqd kassasi, karta yoki bank hisobi. Faqat services.post orqali o'zgaradi."""

    branch = models.ForeignKey(
        "locations.Branch", on_delete=models.PROTECT, related_name="money_accounts"
    )
    method = models.CharField(max_length=4, choices=Method)
    balance = models.DecimalField(**MONEY, default=0)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["branch", "method"], name="money_account_unique"),
            models.CheckConstraint(condition=Q(balance__gte=0), name="money_balance_gte_0"),
        ]

    def __str__(self):
        return f"{self.branch_id}/{self.method}: {self.balance}"


class MoneyEntry(AppendOnlyModel):
    class Kind(models.TextChoices):
        SALE = "sale", "Sotuv to'lovi"
        REFUND = "refund", "Xaridorga qaytarildi"
        EXPENSE = "expense", "Xarajat"
        SUPPLIER = "supplier", "Yetkazib beruvchiga to'lov"
        DEPOSIT = "deposit", "Kassaga kiritildi"
        WITHDRAW = "withdraw", "Kassadan olindi"
        MOVE = "move", "Hisoblar orasida"
        DIFFERENCE = "difference", "Kassa farqi"

    account = models.ForeignKey(MoneyAccount, on_delete=models.PROTECT, related_name="entries")
    kind = models.CharField(max_length=10, choices=Kind)
    amount = models.DecimalField(**MONEY, help_text="Musbat: kirdi, manfiy: chiqdi")
    balance_after = models.DecimalField(**MONEY)
    is_reversal = models.BooleanField(default=False)
    document_id = models.PositiveBigIntegerField(null=True)
    document_number = models.CharField(max_length=20, blank=True)
    note = models.CharField(max_length=255, blank=True)
    actor = models.ForeignKey(USER, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-id"]
        constraints = [models.CheckConstraint(condition=~Q(amount=0), name="money_entry_not_0")]

    def __str__(self):
        return f"{self.kind}: {self.amount:+}"


class MoneyDocument(models.Model):
    """Pul hujjati. O'zgartirilmaydi, xato bo'lsa storno qilinadi."""

    PREFIX: str
    ENTRY_KIND: str
    SIGN: int  # 1: hisobga kiradi, -1: chiqadi

    branch = models.ForeignKey("locations.Branch", on_delete=models.PROTECT, related_name="+")
    method = models.CharField(max_length=4, choices=Method)
    amount = models.DecimalField(**MONEY)
    created_by = models.ForeignKey(USER, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)
    reversed_by = models.ForeignKey(USER, null=True, on_delete=models.PROTECT, related_name="+")
    reversed_at = models.DateTimeField(null=True)
    reversal_reason = models.CharField(max_length=255, blank=True)

    class Meta:
        abstract = True
        ordering = ["-id"]

    def __str__(self):
        return self.number

    @property
    def number(self) -> str:
        return f"{self.PREFIX}-{self.pk:06d}"


class Expense(MoneyDocument):
    PREFIX = "XR"
    ENTRY_KIND = MoneyEntry.Kind.EXPENSE
    SIGN = -1

    class Category(models.TextChoices):
        RENT = "rent", "Ijara"
        SALARY = "salary", "Ish haqi"
        TRANSPORT = "transport", "Transport"
        DELIVERY = "delivery", "Yetkazib berish"
        UTILITIES = "utilities", "Kommunal"
        ADVERTISING = "advertising", "Reklama"
        REPAIR = "repair", "Ta'mirlash"
        OTHER = "other", "Boshqa"

    category = models.CharField(max_length=12, choices=Category)
    date = models.DateField(default=timezone.localdate, help_text="Foyda hisobida shu sana olinadi")
    note = models.CharField(max_length=255, blank=True)


class SupplierPayment(MoneyDocument):
    PREFIX = "YT"
    ENTRY_KIND = MoneyEntry.Kind.SUPPLIER
    SIGN = -1

    supplier = models.ForeignKey(
        "inventory.Supplier", on_delete=models.PROTECT, related_name="payments"
    )
    note = models.CharField(max_length=255, blank=True)


class CashClosing(AppendOnlyModel):
    branch = models.ForeignKey("locations.Branch", on_delete=models.PROTECT, related_name="+")
    expected = models.DecimalField(**MONEY)
    actual = models.DecimalField(**MONEY)
    note = models.CharField(max_length=255, blank=True)
    created_by = models.ForeignKey(USER, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-id"]

    def __str__(self):
        return self.number

    @property
    def number(self) -> str:
        return f"KY-{self.pk:06d}"

    @property
    def difference(self):
        return self.actual - self.expected
