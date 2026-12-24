import os

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.accounts.catalog import Perm
from apps.accounts.models import EmployeeAssignment, User
from apps.catalog.models import Category, Product, ProductVariant
from apps.catalog.services import refresh_search_text, save_variants
from apps.inventory.models import PurchaseReceipt, Supplier
from apps.inventory.services import confirm
from apps.locations.models import Branch, Warehouse


class Command(BaseCommand):
    help = "Lokal sinov ma'lumotlari: filiallar, hisoblar, mahsulotlar va bitta kirim"

    @transaction.atomic
    def handle(self, *args, **options):
        password = os.environ.get("DEV_SEED_PASSWORD")
        if not settings.DEBUG or not password:
            raise CommandError("Faqat DEBUG=true va DEV_SEED_PASSWORD berilganda ishlaydi")

        branches = []
        for name, code, kind in (
            ("Markaziy ombor", "markaziy", Branch.Kind.CENTRAL),
            ("1-do'kon", "dokon-1", Branch.Kind.STORE),
            ("2-do'kon", "dokon-2", Branch.Kind.STORE),
        ):
            branch, created = Branch.objects.get_or_create(
                code=code, defaults={"name": name, "kind": kind}
            )
            if created:
                Warehouse.objects.create(branch=branch, name="Asosiy ombor", is_default=True)
            branches.append(branch)

        if not User.objects.filter(username="direktor").exists():
            User.objects.create_superuser("direktor", password, full_name="Sinov Direktor")
        if not User.objects.filter(username="sotuvchi").exists():
            seller = User.objects.create_user("sotuvchi", password, full_name="Sinov Sotuvchi")
            EmployeeAssignment.objects.create(user=seller, branch=branches[1])
        if not User.objects.filter(username="omborchi").exists():
            keeper = User.objects.create_user("omborchi", password, full_name="Sinov Omborchi")
            keeper.granted_permissions = [
                *keeper.granted_permissions, Perm.TRANSFER_APPROVE, Perm.STOCK_RECEIVE,
                Perm.STOCK_WRITEOFF, Perm.STOCK_COUNT,
            ]  # fmt: skip
            keeper.save(update_fields=["granted_permissions"])
            EmployeeAssignment.objects.create(user=keeper, branch=branches[0])
        self._seed_stock(branches)
        self.stdout.write("Hisoblar: direktor, omborchi, sotuvchi. Parol: .env, DEV_SEED_PASSWORD")

    def _seed_stock(self, branches):
        if Product.objects.exists():
            return
        admin = User.objects.get(username="direktor")
        variants = []
        for name, category, color, price in (
            ("Manager Desk", "Rahbar stollari", "Yong'oq", 4_500_000),
            ("Kreslo Comfort", "Ofis kreslolari", "Qora", 1_250_000),
            ("Hujjat shkafi", "Ofis shkaflari", "Oq", 2_100_000),
        ):
            product = Product.objects.create(
                name=name, category=Category.objects.get(name=category)
            )
            save_variants(product, [{"color": color, "price": price, "min_stock": 3}], admin)
            variants.append(product.variants.get())
        refresh_search_text(ProductVariant.objects.all())
        supplier = Supplier.objects.create(name="Sinov Mebel Zavodi", phone="+998900000000")
        receipt = PurchaseReceipt.objects.create(
            warehouse=branches[0].warehouses.get(),
            supplier=supplier,
            created_by=admin,
            transport_cost=600_000,
        )
        for variant, quantity in zip(variants, (10, 20, 2), strict=True):
            receipt.items.create(
                variant=variant, quantity=quantity, unit_price=variant.price * 6 / 10
            )
        confirm(receipt, admin)
