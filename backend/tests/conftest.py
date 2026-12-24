from decimal import Decimal

import pytest
from django.core.cache import cache
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import EmployeeAssignment, User
from apps.catalog.models import Category, Product, ProductVariant
from apps.catalog.services import refresh_search_text
from apps.inventory import services
from apps.inventory.models import PurchaseReceipt, Supplier, WriteOff, private_storage
from apps.locations.models import Branch, Warehouse

PASSWORD = "Mustahkam-parol-71"


@pytest.fixture(autouse=True)
def _fast_and_isolated(settings, tmp_path, monkeypatch):
    monkeypatch.setattr(private_storage, "location", str(tmp_path / "private"))
    settings.MEDIA_ROOT = tmp_path / "media"
    # PBKDF2 ataylab sekin; testlarda xavfsizlik emas, tezlik kerak.
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
    # .env da haqiqiy token bo'lsa ham testlar Telegram'ga hech narsa yubormaydi.
    settings.TELEGRAM_BOT_TOKEN = settings.TELEGRAM_BOT_USERNAME = settings.TELEGRAM_CHANNEL = ""
    cache.clear()


@pytest.fixture
def admin(db):
    return User.objects.create_user(
        "direktor", PASSWORD, full_name="Direktor", role=User.Role.SUPER_ADMIN
    )


@pytest.fixture
def make_branch(db):
    def make(name, code):
        branch = Branch.objects.create(name=name, code=code)
        Warehouse.objects.create(branch=branch, name="Asosiy ombor", is_default=True)
        return branch

    return make


@pytest.fixture
def branch(make_branch):
    return make_branch("Chilonzor", "chilonzor")


@pytest.fixture
def other_branch(make_branch):
    return make_branch("Yunusobod", "yunusobod")


@pytest.fixture
def employee(branch):
    user = User.objects.create_user("sotuvchi", PASSWORD, full_name="Sotuvchi")
    EmployeeAssignment.objects.create(user=user, branch=branch)
    return user


@pytest.fixture
def as_user():
    def client_for(user):
        client = APIClient()
        client.force_authenticate(user)
        return client

    return client_for


@pytest.fixture
def warehouse(branch):
    return branch.warehouses.get()


@pytest.fixture
def make_variant(db):
    def make(name="Rahbar stoli", price=1_000_000, **fields):
        product = Product.objects.create(name=name, category=Category.objects.first())
        fields.setdefault("sku", f"T-{product.pk}")
        variant = ProductVariant.objects.create(product=product, price=price, **fields)
        refresh_search_text(ProductVariant.objects.filter(pk=variant.pk))
        return variant

    return make


@pytest.fixture
def supplier(db):
    return Supplier.objects.create(name="Mebel Zavod")


@pytest.fixture
def receive_stock(admin, supplier):
    """Tasdiqlangan kirim: lines = [(variant, miqdor, birlik narxi), ...]."""

    def receive(warehouse, *lines, date=None, **costs):
        document = PurchaseReceipt.objects.create(
            warehouse=warehouse,
            supplier=supplier,
            created_by=admin,
            date=date or timezone.localdate(),
            **{key: Decimal(value) for key, value in costs.items()},
        )
        for variant, quantity, price in lines:
            document.items.create(variant=variant, quantity=quantity, unit_price=Decimal(price))
        return services.confirm(document, admin)

    return receive


@pytest.fixture
def write_off(admin):
    def make(warehouse, variant, quantity):
        document = WriteOff.objects.create(
            warehouse=warehouse, created_by=admin, reason=WriteOff.Reason.DAMAGED
        )
        document.items.create(variant=variant, quantity=quantity)
        return document

    return make
