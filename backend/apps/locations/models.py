from django.conf import settings
from django.db import models
from django.db.models.functions import Lower


class Branch(models.Model):
    """Savdo yoki boshqaruv birligi. Qoldiq filialda emas, uning omborlarida turadi."""

    class Kind(models.TextChoices):
        CENTRAL = "central", "Markaziy"
        STORE = "store", "Do'kon"

    name = models.CharField("Nomi", max_length=120)
    code = models.SlugField("Kodi", max_length=20)
    kind = models.CharField("Turi", max_length=10, choices=Kind, default=Kind.STORE)
    address = models.CharField("Manzili", max_length=255, blank=True)
    phone = models.CharField("Telefoni", max_length=20, blank=True)
    manager = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        verbose_name="Mas'ul xodim",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="managed_branches",
    )
    is_active = models.BooleanField("Faol", default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["kind", "name"]
        verbose_name = "Filial"
        verbose_name_plural = "Filiallar"
        constraints = [
            models.UniqueConstraint(Lower("name"), name="branch_name_unique"),
            models.UniqueConstraint(Lower("code"), name="branch_code_unique"),
        ]

    def __str__(self):
        return self.name


class Warehouse(models.Model):
    branch = models.ForeignKey(
        Branch, verbose_name="Filial", on_delete=models.PROTECT, related_name="warehouses"
    )
    name = models.CharField("Nomi", max_length=120)
    address = models.CharField("Manzili", max_length=255, blank=True)
    is_default = models.BooleanField("Asosiy ombor", default=False, editable=False)
    is_active = models.BooleanField("Faol", default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["branch__name", "-is_default", "name"]
        verbose_name = "Ombor"
        verbose_name_plural = "Omborlar"
        constraints = [
            models.UniqueConstraint("branch", Lower("name"), name="warehouse_name_unique"),
            models.UniqueConstraint(
                fields=["branch"],
                condition=models.Q(is_default=True),
                name="one_default_warehouse_per_branch",
            ),
        ]

    def __str__(self):
        return f"{self.branch.name} / {self.name}"
