from django.conf import settings
from django.db import models
from django.db.models import F, Q

from apps.common.models import AppendOnlyModel
from apps.inventory.models import MONEY, DocumentItem

USER = settings.AUTH_USER_MODEL


class TransferQuerySet(models.QuerySet):
    def touching(self, warehouses):
        return self.filter(Q(source__in=warehouses) | Q(destination__in=warehouses))

    def unresolved(self):
        """Kam yoki ortiqcha kelgan, lekin qaror qilinmagan qatori borlar."""
        items = TransferItem.objects.filter(
            transfer=models.OuterRef("pk"), received_quantity__isnull=False, resolution=""
        ).exclude(received_quantity=F("approved_quantity"))
        return self.filter(models.Exists(items))

    def open(self):
        status = StockTransfer.Status
        active = [status.PENDING, status.APPROVED, status.PREPARING, status.IN_TRANSIT]
        return self.filter(Q(status__in=active) | Q(pk__in=self.model.objects.unresolved()))


class StockTransfer(models.Model):
    class Status(models.TextChoices):
        DRAFT = "draft", "Qoralama"
        PENDING = "pending", "Tasdiqlash kutilmoqda"
        APPROVED = "approved", "Tasdiqlandi"
        PREPARING = "preparing", "Tayyorlanmoqda"
        IN_TRANSIT = "in_transit", "Yo'lda"
        RECEIVED = "received", "Qabul qilindi"
        REJECTED = "rejected", "Rad etildi"
        CANCELLED = "cancelled", "Bekor qilindi"

    source = models.ForeignKey(
        "locations.Warehouse", on_delete=models.PROTECT, related_name="outgoing_transfers"
    )
    destination = models.ForeignKey(
        "locations.Warehouse", on_delete=models.PROTECT, related_name="incoming_transfers"
    )
    status = models.CharField(max_length=10, choices=Status, default=Status.DRAFT, db_index=True)
    note = models.TextField(blank=True, max_length=2000)
    created_by = models.ForeignKey(USER, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)

    objects = TransferQuerySet.as_manager()

    class Meta:
        ordering = ["-id"]
        constraints = [
            models.CheckConstraint(
                condition=~Q(source=F("destination")), name="transfer_places_differ"
            )
        ]

    def __str__(self):
        return self.number

    @property
    def number(self) -> str:
        return f"KO-{self.pk:06d}"


class TransferItem(DocumentItem):
    class Resolution(models.TextChoices):
        LOSS = "loss", "Zarar"
        RETURN = "return", "Jo'natuvchiga qaytarildi"
        ACCEPT = "accept", "Ortiqchasi qabul qilindi"

    transfer = models.ForeignKey(StockTransfer, on_delete=models.CASCADE, related_name="items")
    quantity = models.PositiveIntegerField(help_text="So'ralgan")
    approved_quantity = models.PositiveIntegerField(null=True, help_text="Tasdiqlangan")
    received_quantity = models.PositiveIntegerField(null=True, help_text="Amalda yetib kelgan")
    cost = models.DecimalField(**MONEY, null=True, help_text="Jo'natilgan mahsulot tannarxi")
    resolution = models.CharField(max_length=10, choices=Resolution, blank=True)
    resolved_at = models.DateTimeField(null=True)
    loss_cost = models.DecimalField(**MONEY, null=True, help_text="Zararga yozilgan tannarx")

    class Meta(DocumentItem.Meta):
        constraints = [
            models.UniqueConstraint(fields=["transfer", "variant"], name="transfer_item_unique")
        ]

    def __str__(self):
        return f"{self.variant_id} x {self.quantity}"

    @property
    def difference(self) -> int:
        """Manfiy: kam keldi, musbat: ortiqcha keldi."""
        if self.received_quantity is None:
            return 0
        return self.received_quantity - (self.approved_quantity or 0)


class TransferEvent(AppendOnlyModel):
    transfer = models.ForeignKey(StockTransfer, on_delete=models.PROTECT, related_name="events")
    action = models.CharField(max_length=20)
    comment = models.CharField(max_length=500, blank=True)
    actor = models.ForeignKey(USER, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["id"]

    def __str__(self):
        return f"{self.transfer_id}: {self.action}"
