from pathlib import PurePath
from uuid import uuid4

from django.conf import settings
from django.core.files.storage import FileSystemStorage
from django.db import models
from django.db.models import F, Q
from django.db.models.functions import Lower
from django.utils import timezone

from apps.common.models import AppendOnlyModel

MONEY = {"max_digits": 18, "decimal_places": 2}
USER = settings.AUTH_USER_MODEL


class StockBalance(models.Model):
    """Joriy qoldiq. Faqat services.py orqali, tarix yozuvi bilan birga o'zgaradi."""

    warehouse = models.ForeignKey(
        "locations.Warehouse", on_delete=models.PROTECT, related_name="balances"
    )
    variant = models.ForeignKey(
        "catalog.ProductVariant", on_delete=models.PROTECT, related_name="balances"
    )
    on_hand = models.PositiveIntegerField(default=0)
    reserved = models.PositiveIntegerField(default=0)
    incoming = models.PositiveIntegerField(default=0, help_text="Shu omborga yo'lda kelayotgan")

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["warehouse", "variant"], name="balance_unique"),
            models.CheckConstraint(
                condition=Q(reserved__lte=F("on_hand")), name="reserved_lte_on_hand"
            ),
        ]

    def __str__(self):
        return f"{self.warehouse_id}/{self.variant_id}: {self.on_hand}"

    @property
    def available(self) -> int:
        return self.on_hand - self.reserved


class StockMovement(AppendOnlyModel):
    class Kind(models.TextChoices):
        RECEIPT = "receipt", "Kirim"
        WRITEOFF = "writeoff", "Chiqim"
        COUNT = "count", "Inventarizatsiya"
        TRANSFER_OUT = "transfer_out", "Ko'chirish: chiqdi"
        TRANSFER_IN = "transfer_in", "Ko'chirish: kirdi"
        SALE = "sale", "Sotuv"
        SALE_RETURN = "sale_return", "Xaridordan qaytdi"

    warehouse = models.ForeignKey(
        "locations.Warehouse", on_delete=models.PROTECT, related_name="movements"
    )
    variant = models.ForeignKey(
        "catalog.ProductVariant", on_delete=models.PROTECT, related_name="movements"
    )
    kind = models.CharField(max_length=20, choices=Kind)
    quantity = models.IntegerField(help_text="Musbat: kirdi, manfiy: chiqdi")
    cost = models.DecimalField(**MONEY, help_text="Miqdor bilan bir xil ishorali tannarx")
    balance_after = models.PositiveIntegerField()
    document_id = models.PositiveBigIntegerField()
    document_number = models.CharField(max_length=20)
    reversal_of = models.OneToOneField(
        "self", null=True, on_delete=models.PROTECT, related_name="reversed_by"
    )
    actor = models.ForeignKey(USER, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-id"]
        indexes = [
            models.Index(fields=["variant", "warehouse", "-id"]),
            models.Index(fields=["kind", "document_id"]),
        ]
        constraints = [
            models.CheckConstraint(condition=~Q(quantity=0), name="movement_quantity_not_0")
        ]

    def __str__(self):
        return f"{self.document_number}: {self.quantity:+d}"


class StockLot(models.Model):
    """FIFO partiyasi. Qoldiq tannarxi saqlanadi, shuning uchun yaxlitlashda tiyin yo'qolmaydi."""

    warehouse = models.ForeignKey(
        "locations.Warehouse", on_delete=models.PROTECT, related_name="lots"
    )
    variant = models.ForeignKey(
        "catalog.ProductVariant", on_delete=models.PROTECT, related_name="lots"
    )
    received_on = models.DateField()
    quantity = models.PositiveIntegerField()
    cost = models.DecimalField(**MONEY)
    remaining = models.PositiveIntegerField()
    remaining_cost = models.DecimalField(**MONEY)

    class Meta:
        ordering = ["received_on", "id"]
        indexes = [
            models.Index(
                fields=["warehouse", "variant", "received_on", "id"],
                condition=Q(remaining__gt=0),
                name="open_lots_fifo_idx",
            )
        ]
        constraints = [
            models.CheckConstraint(
                condition=Q(remaining__lte=F("quantity"))
                & Q(remaining_cost__gte=0)
                & Q(remaining_cost__lte=F("cost")),
                name="lot_remaining_valid",
            )
        ]

    def __str__(self):
        return f"{self.variant_id}: {self.remaining}/{self.quantity}"


class LotAllocation(AppendOnlyModel):
    """Harakat qaysi partiyadan nechta va qancha tannarxda olgani (yoki yaratgani)."""

    movement = models.ForeignKey(
        StockMovement, on_delete=models.PROTECT, related_name="allocations"
    )
    lot = models.ForeignKey(StockLot, on_delete=models.PROTECT, related_name="allocations")
    quantity = models.PositiveIntegerField()
    cost = models.DecimalField(**MONEY)

    def __str__(self):
        return f"{self.movement_id} ← {self.lot_id}: {self.quantity}"


class Supplier(models.Model):
    name = models.CharField("Nomi", max_length=200)
    phone = models.CharField("Telefon", max_length=20, blank=True)
    address = models.CharField("Manzil", max_length=255, blank=True)
    note = models.TextField("Izoh", blank=True, max_length=2000)
    is_active = models.BooleanField("Faol", default=True)

    class Meta:
        ordering = ["name"]
        constraints = [models.UniqueConstraint(Lower("name"), name="supplier_name_unique")]

    def __str__(self):
        return self.name


class Document(models.Model):
    """Qoralama tahrirlanadi. Tasdiqlangani o'zgarmaydi, faqat storno qilinadi."""

    class Status(models.TextChoices):
        DRAFT = "draft", "Qoralama"
        CONFIRMED = "confirmed", "Tasdiqlangan"
        CANCELLED = "cancelled", "Bekor qilingan"
        REVERSED = "reversed", "Storno qilingan"

    PREFIX: str
    MOVEMENT_KIND: str

    warehouse = models.ForeignKey("locations.Warehouse", on_delete=models.PROTECT, related_name="+")
    status = models.CharField(max_length=10, choices=Status, default=Status.DRAFT)
    note = models.TextField(blank=True, max_length=2000)
    created_by = models.ForeignKey(USER, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)
    confirmed_by = models.ForeignKey(USER, null=True, on_delete=models.PROTECT, related_name="+")
    confirmed_at = models.DateTimeField(null=True)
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


class PurchaseReceipt(Document):
    PREFIX = "KR"
    MOVEMENT_KIND = StockMovement.Kind.RECEIPT

    supplier = models.ForeignKey(Supplier, on_delete=models.PROTECT, related_name="receipts")
    date = models.DateField(default=timezone.localdate)
    transport_cost = models.DecimalField(**MONEY, default=0)
    other_cost = models.DecimalField(**MONEY, default=0)


class DocumentItem(models.Model):
    variant = models.ForeignKey(
        "catalog.ProductVariant", on_delete=models.PROTECT, related_name="+"
    )

    class Meta:
        abstract = True
        ordering = ["id"]


class PurchaseItem(DocumentItem):
    document = models.ForeignKey(PurchaseReceipt, on_delete=models.CASCADE, related_name="items")
    quantity = models.PositiveIntegerField()
    unit_price = models.DecimalField(**MONEY, null=True)
    landed_cost = models.DecimalField(**MONEY, null=True)

    class Meta(DocumentItem.Meta):
        constraints = [
            models.UniqueConstraint(fields=["document", "variant"], name="purchase_item_unique")
        ]

    def __str__(self):
        return f"{self.variant_id} x {self.quantity}"


private_storage = FileSystemStorage(location=settings.PRIVATE_MEDIA_ROOT, base_url=None)


def attachment_path(instance, filename):
    return f"purchases/{instance.document_id}/{uuid4().hex}{PurePath(filename).suffix.lower()}"


class PurchaseAttachment(models.Model):
    document = models.ForeignKey(
        PurchaseReceipt, on_delete=models.CASCADE, related_name="attachments"
    )
    file = models.FileField(storage=private_storage, upload_to=attachment_path)
    name = models.CharField(max_length=200)

    class Meta:
        ordering = ["id"]

    def __str__(self):
        return self.name


class WriteOff(Document):
    PREFIX = "CH"
    MOVEMENT_KIND = StockMovement.Kind.WRITEOFF

    class Reason(models.TextChoices):
        DAMAGED = "damaged", "Shikastlangan"
        LOST = "lost", "Yo'qolgan"
        SAMPLE = "sample", "Namuna uchun"
        OTHER = "other", "Boshqa"

    reason = models.CharField(max_length=10, choices=Reason)


class WriteOffItem(DocumentItem):
    document = models.ForeignKey(WriteOff, on_delete=models.CASCADE, related_name="items")
    quantity = models.PositiveIntegerField()
    cost = models.DecimalField(**MONEY, null=True)

    class Meta(DocumentItem.Meta):
        constraints = [
            models.UniqueConstraint(fields=["document", "variant"], name="writeoff_item_unique")
        ]

    def __str__(self):
        return f"{self.variant_id} x {self.quantity}"


class StockCount(Document):
    PREFIX = "IN"
    MOVEMENT_KIND = StockMovement.Kind.COUNT

    category = models.ForeignKey(
        "catalog.Category", null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )


class StockCountItem(DocumentItem):
    document = models.ForeignKey(StockCount, on_delete=models.CASCADE, related_name="items")
    expected = models.PositiveIntegerField()
    actual = models.PositiveIntegerField(null=True)
    cost = models.DecimalField(**MONEY, null=True, help_text="Farqning tannarxi (ishorali)")

    class Meta(DocumentItem.Meta):
        constraints = [
            models.UniqueConstraint(fields=["document", "variant"], name="count_item_unique")
        ]

    def __str__(self):
        return f"{self.variant_id}: {self.expected} → {self.actual}"
