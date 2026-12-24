from django.conf import settings
from django.db import models
from django.db.models import F, Q
from django.utils import timezone

from apps.common.models import AppendOnlyModel
from apps.finance.models import Method, MoneyDocument, MoneyEntry
from apps.inventory.models import MONEY, DocumentItem

USER = settings.AUTH_USER_MODEL


class Customer(models.Model):
    """Telefon raqami bo'yicha yagona: do'kon va onlayn buyurtma bitta tarixga tushadi."""

    name = models.CharField("Ismi", max_length=150)
    phone = models.CharField("Telefon", max_length=16, unique=True, help_text="+998901234567")
    address = models.CharField("Manzil", max_length=255, blank=True)
    note = models.TextField("Izoh", blank=True, max_length=2000)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name", "id"]

    def __str__(self):
        return f"{self.name}, {self.phone}"


class SaleQuerySet(models.QuerySet):
    def with_debt(self):
        return self.filter(status=Sale.Status.COMPLETED, total__gt=F("returned_total") + F("paid"))

    def overdue(self):
        return self.with_debt().filter(due_date__lt=timezone.localdate())


class Sale(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "Chegirma tasdig'i kutilmoqda"
        APPROVED = "approved", "Chegirma tasdiqlandi"
        COMPLETED = "completed", "Sotildi"
        REJECTED = "rejected", "Rad etildi"
        CANCELLED = "cancelled", "Bekor qilindi"

    warehouse = models.ForeignKey("locations.Warehouse", on_delete=models.PROTECT, related_name="+")
    customer = models.ForeignKey(
        Customer, null=True, blank=True, on_delete=models.PROTECT, related_name="sales"
    )
    status = models.CharField(max_length=10, choices=Status, db_index=True)
    subtotal = models.DecimalField(**MONEY)
    discount = models.DecimalField(**MONEY, default=0)
    service_fee = models.DecimalField(
        **MONEY, default=0, help_text="Yetkazib berish va yig'ish, mahsulot qaytsa ham qaytmaydi"
    )
    total = models.DecimalField(**MONEY)
    cost = models.DecimalField(**MONEY, null=True)
    paid = models.DecimalField(**MONEY, default=0, help_text="Olingan minus qaytarilgan pul")
    returned_total = models.DecimalField(**MONEY, default=0)
    returned_cost = models.DecimalField(**MONEY, default=0)
    due_date = models.DateField(null=True, blank=True)
    note = models.TextField(blank=True, max_length=2000)
    created_by = models.ForeignKey(USER, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)
    decided_by = models.ForeignKey(USER, null=True, on_delete=models.PROTECT, related_name="+")
    decision_note = models.CharField(max_length=255, blank=True)
    completed_at = models.DateTimeField(null=True, db_index=True)

    objects = SaleQuerySet.as_manager()

    class Meta:
        ordering = ["-id"]
        constraints = [
            models.CheckConstraint(
                condition=Q(paid__gte=0)
                & Q(returned_total__gte=0)
                & Q(total__gte=F("returned_total") + F("paid")),
                name="sale_money_valid",
            ),
            models.CheckConstraint(
                condition=Q(discount__gte=0)
                & Q(service_fee__gte=0)
                & Q(total=F("subtotal") - F("discount") + F("service_fee")),
                name="sale_total_valid",
            ),
        ]

    def __str__(self):
        return self.number

    @property
    def number(self) -> str:
        return f"SO-{self.pk:06d}"

    @property
    def debt(self):
        if self.status != self.Status.COMPLETED:
            return 0
        return self.total - self.returned_total - self.paid


class SaleItem(DocumentItem):
    """Narx va tannarx sotuv paytidagi holicha saqlanadi."""

    sale = models.ForeignKey(Sale, on_delete=models.PROTECT, related_name="items")
    quantity = models.PositiveIntegerField()
    unit_price = models.DecimalField(**MONEY)
    total = models.DecimalField(**MONEY, help_text="Chegirmadan keyin")
    cost = models.DecimalField(**MONEY, null=True)
    returned_quantity = models.PositiveIntegerField(default=0)
    returned_total = models.DecimalField(**MONEY, default=0)

    class Meta(DocumentItem.Meta):
        constraints = [
            models.UniqueConstraint(fields=["sale", "variant"], name="sale_item_unique"),
            models.CheckConstraint(
                condition=Q(quantity__gt=0) & Q(returned_quantity__lte=F("quantity")),
                name="sale_item_quantity_valid",
            ),
        ]

    def __str__(self):
        return f"{self.variant_id} x {self.quantity}"


class Payment(MoneyDocument):
    PREFIX = "TO"
    ENTRY_KIND = MoneyEntry.Kind.SALE
    SIGN = 1

    sale = models.ForeignKey(Sale, on_delete=models.PROTECT, related_name="payments")


class SaleReturn(AppendOnlyModel):
    sale = models.ForeignKey(Sale, on_delete=models.PROTECT, related_name="returns")
    reason = models.CharField(max_length=255)
    total = models.DecimalField(**MONEY)
    cost = models.DecimalField(**MONEY)
    refunded = models.DecimalField(**MONEY, help_text="Xaridorga qaytarilgan pul")
    method = models.CharField(max_length=4, choices=Method, blank=True)
    created_by = models.ForeignKey(USER, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["id"]

    def __str__(self):
        return self.number

    @property
    def number(self) -> str:
        return f"QT-{self.pk:06d}"


class SaleReturnItem(AppendOnlyModel):
    document = models.ForeignKey(SaleReturn, on_delete=models.PROTECT, related_name="items")
    sale_item = models.ForeignKey(SaleItem, on_delete=models.PROTECT, related_name="returns")
    quantity = models.PositiveIntegerField()
    total = models.DecimalField(**MONEY)
    cost = models.DecimalField(**MONEY)

    class Meta:
        ordering = ["id"]

    def __str__(self):
        return f"{self.sale_item_id} x {self.quantity}"
