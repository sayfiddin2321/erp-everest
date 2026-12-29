from django.conf import settings
from django.contrib.postgres.fields import ArrayField
from django.db import models
from django.db.models import Q


class TelegramSettings(models.Model):
    """Telegram bot va kanal sozlamalari (bazada doim 1 ta qator).
    Bo'sh qoldirilgan maydonlar serverdagi `.env` qiymatidan olinadi."""

    bot_token = models.CharField("Bot token (@BotFather)", max_length=255, blank=True)
    bot_username = models.CharField("Bot username (@ belgisiz)", max_length=64, blank=True)
    app_name = models.CharField("Mini App qisqa nomi", max_length=64, blank=True)
    channel = models.CharField("Telegram kanal (@kanal yoki ID)", max_length=120, blank=True)
    site_url = models.URLField("Sayt HTTPS manzili (ixtiyoriy)", blank=True)
    updated_at = models.DateTimeField("Yangilangan", auto_now=True)

    class Meta:
        verbose_name = "Telegram bot sozlamasi"
        verbose_name_plural = "Telegram bot sozlamalari"
        constraints = [models.CheckConstraint(condition=Q(pk=1), name="telegram_settings_single")]

    def __str__(self):
        return f"Telegram sozlamalari (@{self.bot_username})" if self.bot_username else "Telegram sozlamalari"

    @classmethod
    def load(cls) -> "TelegramSettings":
        return cls.objects.get_or_create(pk=1)[0]


class Kind(models.TextChoices):
    ORDER = "order", "Onlayn buyurtmalar"
    APPROVAL = "approval", "Tasdiqlash so'rovlari"
    TRANSFER = "transfer", "Ko'chirishlar"
    SALE = "sale", "Sotuv va qaytarish"
    STOCK = "stock", "Kirim va chiqim"
    LOW_STOCK = "low_stock", "Kam qolgan mahsulotlar (har kuni 9:00)"
    REPORT = "report", "Kunlik hisobot (har kuni 20:00)"


class TelegramAccount(models.Model):
    """Buyurtma bergan mijoz yoki ERP hisobiga bog'langan xodim."""

    telegram_id = models.BigIntegerField(unique=True)
    name = models.CharField(max_length=130, blank=True)
    username = models.CharField(max_length=64, blank=True)
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="telegram",
        help_text="Bo'sh: oddiy mijoz",
    )
    can_message = models.BooleanField(default=False, help_text="Bot yozishiga rozilik bergan")
    muted = ArrayField(models.CharField(max_length=20, choices=Kind), default=list, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"@{self.username}" if self.username else self.name or str(self.telegram_id)


class LinkCode(models.Model):
    """Bir martalik bog'lash havolasi. Kodning o'zi emas, xeshi saqlanadi."""

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+"
    )
    digest = models.CharField(max_length=64, unique=True)
    expires_at = models.DateTimeField()

    def __str__(self):
        return f"{self.user_id}"


class Notification(models.Model):
    """Yuboriladigan xabar. Asosiy amal bilan bitta tranzaksiyada yoziladi, keyin jo'natiladi:
    Telegram ishlamay qolsa ham sotuv yoki buyurtma to'xtamaydi."""

    account = models.ForeignKey(
        TelegramAccount, on_delete=models.CASCADE, related_name="notifications"
    )
    text = models.TextField()
    path = models.CharField(max_length=200, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    attempts = models.PositiveSmallIntegerField(default=0)
    next_attempt_at = models.DateTimeField(
        null=True, auto_now_add=True, help_text="Bo'sh: yuborilgan yoki voz kechilgan"
    )
    sent_at = models.DateTimeField(null=True)

    class Meta:
        ordering = ["id"]
        indexes = [
            models.Index(
                fields=["next_attempt_at"],
                condition=models.Q(next_attempt_at__isnull=False),
                name="notification_waiting",
            )
        ]

    def __str__(self):
        return self.text[:50]


class ChannelPost(models.Model):
    product = models.ForeignKey(
        "catalog.Product",
        null=True,
        on_delete=models.SET_NULL,
        related_name="+",
        help_text="Bo'sh: do'kon tugmasi",
    )
    message_id = models.BigIntegerField()
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-id"]

    def __str__(self):
        return f"{self.message_id}"
