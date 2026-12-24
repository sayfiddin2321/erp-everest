from django.conf import settings
from django.db import models


class AppendOnlyModel(models.Model):
    """Tarix yozuvi: bir marta yoziladi, keyin o'zgarmaydi va o'chirilmaydi."""

    class Meta:
        abstract = True

    def save(self, *args, **kwargs):
        if self.pk:
            raise TypeError("Tarix yozuvini o'zgartirib bo'lmaydi")
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise TypeError("Tarix yozuvini o'chirib bo'lmaydi")


class ProcessedRequest(models.Model):
    """Idempotency-Key: takror yuborilgan so'rov ikkinchi marta bajarilmaydi."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        on_delete=models.CASCADE,
        related_name="+",
        help_text="Onlayn do'kon mijozida bo'sh",
    )
    key = models.CharField(max_length=64)
    fingerprint = models.CharField(max_length=64)
    status = models.PositiveSmallIntegerField(default=0)
    response = models.JSONField(null=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["user", "key"], name="request_key_unique", nulls_distinct=False
            )
        ]

    def __str__(self):
        return self.key
