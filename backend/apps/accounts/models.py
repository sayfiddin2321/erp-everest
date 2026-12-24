from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.contrib.auth.validators import ASCIIUsernameValidator
from django.contrib.postgres.fields import ArrayField
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models.functions import Lower

from .catalog import Perm, default_permissions


class UserManager(BaseUserManager):
    def get_by_natural_key(self, username):
        return self.get(username__iexact=username)

    def create_user(self, username, password=None, **extra):
        user = self.model(username=username, **extra)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, username, password=None, **extra):
        return self.create_user(
            username, password, **{**extra, "role": User.Role.SUPER_ADMIN, "is_superuser": True}
        )


class User(AbstractBaseUser, PermissionsMixin):
    class Role(models.TextChoices):
        SUPER_ADMIN = "super_admin", "Super Admin"
        EMPLOYEE = "employee", "Xodim"

    username = models.CharField(
        "Login", max_length=50, unique=True, validators=[ASCIIUsernameValidator()]
    )
    full_name = models.CharField("F.I.Sh.", max_length=150, blank=True)
    phone = models.CharField("Telefon", max_length=20, blank=True)
    role = models.CharField("Rol", max_length=20, choices=Role, default=Role.EMPLOYEE)
    granted_permissions = ArrayField(
        models.CharField(max_length=40, choices=Perm),
        verbose_name="Ruxsatlar",
        default=default_permissions,
        blank=True,
    )
    discount_limit = models.DecimalField(
        "Chegirma limiti, %",
        max_digits=5,
        decimal_places=2,
        default=0,
        validators=[MinValueValidator(0), MaxValueValidator(100)],
    )
    is_active = models.BooleanField("Faol", default=True)
    last_seen_at = models.DateTimeField("Oxirgi faolligi", null=True, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)

    objects = UserManager()
    USERNAME_FIELD = "username"

    class Meta:
        ordering = ["full_name", "username"]
        verbose_name = "Foydalanuvchi"
        verbose_name_plural = "Foydalanuvchilar"
        constraints = [models.UniqueConstraint(Lower("username"), name="username_unique")]

    def __str__(self):
        return self.display_name

    @property
    def display_name(self) -> str:
        return self.full_name or self.username

    @property
    def is_super_admin(self) -> bool:
        return self.role == self.Role.SUPER_ADMIN

    @property
    def is_staff(self) -> bool:
        """Django Admin faqat texnik superuser uchun."""
        return self.is_superuser

    def has_grant(self, code: str) -> bool:
        return self.is_active and (self.is_super_admin or code in self.granted_permissions)

    def effective_permissions(self) -> list[str]:
        return list(Perm.values) if self.is_super_admin else sorted(self.granted_permissions)

    def assigned_branch_ids(self):
        return self.assignments.values("branch_id")

    def accessible_branches(self):
        from apps.locations.models import Branch

        if self.is_super_admin:
            return Branch.objects.all()
        return Branch.objects.filter(pk__in=self.accessible_warehouses().values("branch"))

    def accessible_warehouses(self):
        """Foydalanuvchi ishlay oladigan omborlar. Barcha modullar shu metodga tayanadi."""
        from apps.locations.models import Warehouse

        if self.is_super_admin:
            return Warehouse.objects.all()
        return Warehouse.objects.filter(
            models.Exists(
                self.assignments.filter(branch=models.OuterRef("branch")).filter(
                    models.Q(warehouse__isnull=True) | models.Q(warehouse=models.OuterRef("pk"))
                )
            )
        )


class EmployeeAssignment(models.Model):
    """Xodimning ish joyi. Ombor ko'rsatilmasa, filialning barcha omborlari ochiq."""

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="assignments")
    branch = models.ForeignKey(
        "locations.Branch", on_delete=models.PROTECT, related_name="assignments"
    )
    warehouse = models.ForeignKey(
        "locations.Warehouse",
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="assignments",
    )

    class Meta:
        ordering = ["id"]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "branch", "warehouse"],
                nulls_distinct=False,
                name="assignment_unique",
            )
        ]

    def __str__(self):
        return f"{self.user} → {self.warehouse or self.branch}"


class SecondFactor(models.Model):
    """Ikki bosqichli kirish. `confirmed_at` bo'sh bo'lsa, hali yoqilmagan."""

    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="second_factor")
    secret = models.CharField(max_length=64, blank=True)
    pending_secret = models.CharField(max_length=64, blank=True)
    confirmed_at = models.DateTimeField(null=True, blank=True)
    last_step = models.BigIntegerField(default=0, help_text="Ishlatilgan kod qayta o'tmasin")
    recovery_codes = ArrayField(models.CharField(max_length=64), default=list, blank=True)

    def __str__(self):
        return str(self.user)
