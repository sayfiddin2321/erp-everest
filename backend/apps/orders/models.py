from django.conf import settings
from django.db import models
from django.db.models import F, Q

from apps.common.models import AppendOnlyModel
from apps.inventory.models import MONEY, DocumentItem

USER = settings.AUTH_USER_MODEL


class StoreSettings(models.Model):
    """Do'konning aloqa va ma'lumot sahifalari. Bazada doim bitta qator."""

    phone = models.CharField("Telefon", max_length=30, blank=True)
    address = models.CharField("Manzil", max_length=255, blank=True)
    work_hours = models.CharField("Ish vaqti", max_length=120, blank=True)
    telegram = models.URLField("Telegram havolasi", blank=True)
    instagram = models.URLField("Instagram havolasi", blank=True)
    about = models.TextField("Biz haqimizda", blank=True, max_length=10_000)
    delivery = models.TextField("Yetkazib berish shartlari", blank=True, max_length=10_000)
    returns = models.TextField("Qaytarish shartlari", blank=True, max_length=10_000)

    class Meta:
        constraints = [models.CheckConstraint(condition=Q(pk=1), name="store_settings_single")]

    def __str__(self):
        return "Do'kon sozlamalari"

    @classmethod
    def load(cls) -> "StoreSettings":
        return cls.objects.get_or_create(pk=1)[0]


class Order(models.Model):
    class Status(models.TextChoices):
        NEW = "new", "Yangi"
        CONFIRMED = "confirmed", "Tasdiqlandi"
        PROCESSING = "processing", "Tayyorlanmoqda"
        READY = "ready", "Tayyor"
        DELIVERING = "delivering", "Yetkazilmoqda"
        DELIVERED = "delivered", "Topshirildi"
        COMPLETED = "completed", "Yakunlandi"
        CANCELLED = "cancelled", "Bekor qilindi"
        RETURNED = "returned", "Qaytarildi"

    class Delivery(models.TextChoices):
        COURIER = "courier", "Yetkazib berish"
        PICKUP = "pickup", "Do'kondan olib ketish"

    class Source(models.TextChoices):
        SITE = "site", "Sayt"
        TELEGRAM = "telegram", "Telegram"

    status = models.CharField(max_length=10, choices=Status, default=Status.NEW, db_index=True)
    source = models.CharField(max_length=10, choices=Source, default=Source.SITE)
    telegram = models.ForeignKey(
        "telegram.TelegramAccount",
        null=True,
        on_delete=models.SET_NULL,
        related_name="orders",
        help_text="Mini App'dan buyurtma bergan mijoz",
    )
    name = models.CharField(max_length=150)
    phone = models.CharField(max_length=16, db_index=True)
    delivery_method = models.CharField(max_length=10, choices=Delivery)
    address = models.CharField(max_length=255, blank=True)
    pickup_branch = models.ForeignKey(
        "locations.Branch", null=True, blank=True, on_delete=models.PROTECT, related_name="+"
    )
    comment = models.CharField(max_length=1000, blank=True, help_text="Mijoz izohi")
    note = models.CharField(max_length=1000, blank=True, help_text="Ichki izoh, mijoz ko'rmaydi")
    payment_provider = models.CharField(max_length=20)
    subtotal = models.DecimalField(**MONEY)
    service_fee = models.DecimalField(**MONEY, default=0)
    total = models.DecimalField(**MONEY)
    warehouse = models.ForeignKey(
        "locations.Warehouse",
        null=True,
        on_delete=models.PROTECT,
        related_name="+",
        help_text="Tasdiqlanganda tanlanadi, mahsulot shu yerda rezerv qilinadi",
    )
    customer = models.ForeignKey(
        "sales.Customer", null=True, on_delete=models.PROTECT, related_name="orders"
    )
    sale = models.OneToOneField(
        "sales.Sale", null=True, on_delete=models.PROTECT, related_name="order"
    )
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-id"]
        constraints = [
            models.CheckConstraint(
                condition=Q(service_fee__gte=0) & Q(total=F("subtotal") + F("service_fee")),
                name="order_total_valid",
            )
        ]

    def __str__(self):
        return self.number

    @property
    def number(self) -> str:
        return f"BU-{self.pk:06d}"


class OrderItem(DocumentItem):
    """Narx buyurtma paytidagi holicha saqlanadi."""

    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="items")
    quantity = models.PositiveIntegerField()
    unit_price = models.DecimalField(**MONEY)

    class Meta(DocumentItem.Meta):
        constraints = [
            models.UniqueConstraint(fields=["order", "variant"], name="order_item_unique"),
            models.CheckConstraint(condition=Q(quantity__gt=0), name="order_item_quantity_gt_0"),
        ]

    def __str__(self):
        return f"{self.variant_id} x {self.quantity}"

    @property
    def total(self):
        return self.unit_price * self.quantity


class OrderEvent(AppendOnlyModel):
    order = models.ForeignKey(Order, on_delete=models.PROTECT, related_name="events")
    status = models.CharField(max_length=10, choices=Order.Status)
    actor = models.ForeignKey(
        USER, null=True, on_delete=models.PROTECT, related_name="+", help_text="Bo'sh: mijoz"
    )
    comment = models.CharField(max_length=255, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["id"]

    def __str__(self):
        return f"{self.order_id}: {self.status}"
