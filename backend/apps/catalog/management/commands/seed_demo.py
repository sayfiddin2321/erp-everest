"""Namuna katalog va ikki oylik savdo tarixi: dizayn va hisobotlarni to'la holda ko'rish uchun.

Hammasi oddiy xizmatlar orqali yoziladi (sotuv, kirim, ko'chirish), faqat soat o'tmishga suriladi.
"""

import os
import random
from datetime import datetime, time, timedelta
from decimal import Decimal
from pathlib import Path
from unittest.mock import patch

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from apps.accounts.catalog import Perm
from apps.accounts.models import EmployeeAssignment, User
from apps.catalog.models import Brand, Category, Product, ProductVariant
from apps.catalog.services import add_image, refresh_search_text, save_variants
from apps.finance.models import Expense
from apps.finance.services import register
from apps.inventory import services as stock
from apps.inventory.models import PurchaseReceipt, Supplier, WriteOff
from apps.locations.models import Branch
from apps.orders import services as orders
from apps.orders.models import Order, StoreSettings
from apps.sales.models import Customer
from apps.sales.services import Checkout, branch_prices, create_sale, return_items
from apps.transfers import services as transfers
from apps.transfers.models import StockTransfer

IMAGES = Path(settings.BASE_DIR) / "demo"
DAYS = 60

# nomi: (kategoriya, rasmlar, tavsif, o'lcham mm, [(rang, material, narx ming so'm)], talab)
# Onlayn narx do'kondagidan shuncha foiz arzon: vitrinadagi "Aksiyalar" bo'limi uchun.
ONLINE_DISCOUNTS = {"Manager Desk": 20, "Kreslo Comfort": 15, "Sahifa kitob javoni": 25}

CATALOG = {
    "Manager Desk": (
        "Rahbar stollari", ["manager-desk", "manager-desk-2"], (2000, 920, 770),
        "Rahbar xonasi uchun keng stol. Ikki tomonida tortmalar, old to'sig'i grafit rangda "
        "va simlarni yopib turadi.",
        [("Yong'oq", "MDF, shpon", 4500), ("To'q eman", "MDF, shpon", 4650)], 3,
    ),
    "Kreslo Comfort": (
        "Ofis kreslolari", ["kreslo-comfort", "kreslo-comfort-2"], (680, 680, 1340),
        "Uzoq o'tiradiganlar uchun kreslo. Balandligi va suyanchig'i sozlanadi, bosh suyanchig'i "
        "bor. Xochsimon tayanchi metall.",
        [("Qora", "Eko-charm", 1250), ("Bordo", "Eko-charm", 1290)], 10,
    ),
    "Hujjat shkafi": (
        "Ofis shkaflari", ["hujjat-shkafi", "hujjat-shkafi-2"], (920, 420, 2000),
        "Yuqorisi ochiq javon, pasti yopiq shkaf. Papkalar va shaxsiy buyumlar uchun.",
        [("Oq", "LDSP", 2100)], 4,
    ),
    "Linea ish stoli": (
        "Ofis stollari", ["linea", "linea-2"], (1600, 800, 750),
        "Metall oyoqli yengil ish stoli. Yonma-yon qo'yilsa, bitta uzun qator hosil bo'ladi.",
        [("Eman", "LDSP, metall", 1450), ("Oq", "LDSP, metall", 1390)], 9,
    ),
    "Kompakt kompyuter stoli": (
        "Kompyuter stollari", ["kompakt", "kompakt-2"], (1300, 620, 860),
        "Monitor uchun tokcha, ikkita tortma va papkalar uchun joy. Kichik xonaga ham sig'adi.",
        [("Oq va eman", "LDSP", 1680)], 7,
    ),
    "Nodir stuli": (
        "Mehmon stullari", ["nodir", "nodir-2"], (550, 580, 890),
        "Yog'och oyoqli yumshoq stul. Mehmonxona, muzokara xonasi va oshxona uchun.",
        [("Sariq", "Velyur", 690), ("Bordo", "Velyur", 690), ("Moviy-yashil", "Velyur", 710)], 14,
    ),
    "Kengash stoli": (
        "Konferensiya stollari", ["kengash"], (3500, 1240, 760),
        "Olti-sakkiz kishilik muzokara stoli. O'rtasida simlar uchun qopqoqli teshik bor.",
        [("Yong'oq", "MDF, shpon", 7900)], 1,
    ),
    "Arxiv javoni": (
        "Hujjat javonlari", ["arxiv"], (1100, 360, 1920),
        "Metall karkasli besh qavatli javon. Har qavatiga 13 tagacha papka sig'adi.",
        [("Eman", "LDSP, metall", 1320)], 5,
    ),
    "Viza resepshn": (
        "Resepshn mebellari", ["viza", "viza-2"], (2600, 600, 1105),
        "Old tomoni yog'och reykali qabul stoli. Ustki taxtasi ostida yoritgich bor.",
        [("Yong'oq", "MDF, shpon", 9800)], 1,
    ),
    "Osiyo divani": (
        "Yumshoq mebellar", ["osiyo-divan", "osiyo-divan-2"], (2250, 920, 850),
        "Uch kishilik divan. Yostiqlari olinadi, matosi yuviladi.",
        [("Yashil", "Velyur", 6400), ("Bordo", "Velyur", 6400)], 4,
    ),
    "Osiyo kreslosi": (
        "Yumshoq mebellar", ["osiyo-kreslo", "osiyo-kreslo-2"], (950, 860, 850),
        "Osiyo divaniga juft keng kreslo. Alohida ham sotiladi.",
        [("G'isht rang", "Velyur", 2750), ("Moviy-yashil", "Velyur", 2750)], 5,
    ),
    "Doira jurnal stoli": (
        "Uy mebellari", ["doira", "doira-2"], (900, 900, 420),
        "Ikki qavatli dumaloq stol. Pastki tokchasi kitob va jurnallar uchun.",
        [("Yong'oq", "Yog'och", 980), ("Eman", "Yog'och", 940)], 8,
    ),
    "Sahifa kitob javoni": (
        "Uy mebellari", ["sahifa"], (1200, 340, 2000),
        "Turli o'lchamdagi bo'linmalar va pastda ikki eshikli shkaf.",
        [("Eman", "LDSP", 3150)], 3,
    ),
    "Orom karavoti": (
        "Uy mebellari", ["orom", "orom-2"], (1720, 2200, 1110),
        "Yumshoq bosh suyanchiqli ikki kishilik karavot. Matras alohida tanlanadi.",
        [("Kulrang-ko'k", "Velyur", 5600), ("Bordo", "Velyur", 5600)], 3,
    ),
}  # fmt: skip

STAFF = [
    ("madina", "Madina Yo'ldosheva", 0), ("jasur", "Jasur Karimov", 0),
    ("dilnoza", "Dilnoza Rahimova", 1), ("sardor", "Sardor Aliyev", 1),
]  # fmt: skip
CUSTOMERS = [
    "Aziz Tursunov", "Nilufar Saidova", "Bek Servis MCHJ", "Kamola Ergasheva", "Otabek Nazarov",
    "Smart Ofis MCHJ", "Gulnora Hasanova", "Rustam Qodirov", "Zarina Umarova", "Farrux Olimov",
    "Yangi Avlod maktabi", "Shahnoza Mirzayeva",
]  # fmt: skip


class Command(BaseCommand):
    help = "Lokal namuna: rasmli katalog, xodimlar va ikki oylik savdo tarixi"

    @transaction.atomic
    def handle(self, *args, **options):
        password = os.environ.get("DEV_SEED_PASSWORD")
        if not settings.DEBUG or not password:
            raise CommandError("Faqat DEBUG=true va DEV_SEED_PASSWORD berilganda ishlaydi")
        self.boss = User.objects.filter(username="direktor").first()
        self.shops = list(Branch.objects.filter(code__in=["dokon-1", "dokon-2"]).order_by("code"))
        self.center = Branch.objects.filter(code="markaziy").first()
        if not self.boss or len(self.shops) != 2 or not self.center:
            raise CommandError("Avval `python manage.py seed_dev` ni ishga tushiring")
        if Product.objects.filter(name="Linea ish stoli").exists():
            self.stdout.write("Namuna ma'lumot allaqachon bor.")
            return
        if settings.TELEGRAM_BOT_TOKEN:
            raise CommandError("Telegram bot ulangan: namuna sotuvlar haqida xabar ketib qoladi")
        random.seed(2026)
        self.sellers = self._staff(password)
        self.demand = self._catalog()
        self._store()
        self.supplier = Supplier.objects.get_or_create(
            name="Namuna Mebel Fabrikasi", defaults={"phone": "+998900000001"}
        )[0]
        self.customers = [
            Customer.objects.get_or_create(
                phone=f"+99890000{1000 + index}", defaults={"name": name}
            )[0]
            for index, name in enumerate(CUSTOMERS)
        ]
        today = timezone.localdate()
        for back in range(DAYS, -1, -1):
            self._day(today - timedelta(days=back), back)
        self.stdout.write(f"Tayyor: {len(CATALOG)} mahsulot, {DAYS} kunlik savdo tarixi.")

    def at(self, day, hour: float):
        moment = datetime.combine(day, time(int(hour), int(hour % 1 * 60), random.randint(0, 59)))
        return min(timezone.make_aware(moment), self.now)

    def _staff(self, password: str) -> dict[int, list[User]]:
        self.now = timezone.now()
        sellers: dict[int, list[User]] = {shop.pk: [] for shop in self.shops}
        for username, name, shop in STAFF:
            user, created = User.objects.get_or_create(username=username)
            if created:
                user.full_name = name
                user.set_password(password)
                user.granted_permissions = [
                    *user.granted_permissions, Perm.ACTIVITY_VIEW_ALL, Perm.SALE_CREDIT,
                    Perm.REPORT_VIEW, Perm.STOCK_RECEIVE,
                ]  # fmt: skip
                user.save()
                EmployeeAssignment.objects.create(user=user, branch=self.shops[shop])
            sellers[self.shops[shop].pk].append(user)
        return sellers

    def _catalog(self) -> list[tuple[ProductVariant, int]]:
        brand = Brand.objects.get_or_create(name="Everest")[0]
        demand = []
        for name, (category, images, size, about, variants, weight) in CATALOG.items():
            product, _ = Product.objects.get_or_create(
                name=name, defaults={"category": Category.objects.get(name=category)}
            )
            product.brand, product.description = brand, about
            product.save()
            known = {variant.color: variant for variant in product.variants.all()}
            length, width, height = size
            rows = []
            for color, material, price in variants:
                percent = ONLINE_DISCOUNTS.get(name)
                online = Decimal(price * (100 - percent) * 10) if percent else None
                row = {
                    "color": color, "material": material, "price": Decimal(price * 1000),
                    "online_price": online,
                    "min_stock": 2, "length_mm": length, "width_mm": width, "height_mm": height,
                }  # fmt: skip
                if color in known:
                    row["id"] = known[color].pk
                rows.append(row)
            save_variants(product, rows, self.boss)
            if not product.images.exists():
                for image in images:
                    with (IMAGES / f"{image}.webp").open("rb") as file:
                        add_image(product, file)
            demand += [(variant, weight) for variant in product.variants.filter(is_active=True)]
        refresh_search_text(ProductVariant.objects.all())
        # Ishlab chiqishda ochilgan rasmsiz sinov mahsuloti vitrinada turmasin.
        Product.objects.filter(name="Sinov stoli").update(is_online=False)
        return demand

    def _store(self):
        info = StoreSettings.load()
        info.work_hours = info.work_hours or "Har kuni 9:00 dan 20:00 gacha"
        info.save()

    def _receive(self, place, share: float):
        receipt = PurchaseReceipt.objects.create(
            warehouse=place, supplier=self.supplier, created_by=self.boss,
            date=timezone.localdate(), transport_cost=random.choice([450_000, 600_000, 800_000]),
        )  # fmt: skip
        for variant, weight in self.demand:
            quantity = max(1, round(weight * share * random.uniform(0.7, 1.2)))
            price = (variant.price * Decimal("0.62")).quantize(Decimal(1000))
            receipt.items.create(variant=variant, quantity=quantity, unit_price=price)
        stock.confirm(receipt, self.boss)

    def _sell(self, shop, lines, seller):
        place = shop.warehouses.get(is_default=True)
        free = {
            row.variant_id: row.on_hand - row.reserved
            for row in place.balances.filter(variant__in=[variant for variant, _ in lines])
        }
        lines = [(v, min(n, free.get(v.pk, 0))) for v, n in lines if free.get(v.pk, 0) > 0]
        if not lines:
            return None
        prices = branch_prices(shop.pk, [variant for variant, _ in lines])
        total = sum(prices[variant.pk] * quantity for variant, quantity in lines)
        customer = random.choice(self.customers) if random.random() < 0.55 else None
        debt = customer is not None and random.random() < 0.12
        paid = (total * Decimal("0.4")).quantize(Decimal(1000)) if debt else total
        method = random.choices(["cash", "card", "bank"], [5, 4, 1])[0]
        due = timezone.localdate() + timedelta(days=20) if debt else None
        return create_sale(
            warehouse=place, lines=lines, expected_total=total, actor=seller, customer=customer,
            checkout=Checkout([(method, paid)], due),
        )  # fmt: skip

    def _pick(self, size: int) -> list[tuple[ProductVariant, int]]:
        variants, weights = zip(*self.demand, strict=True)
        chosen = {variant.pk: variant for variant in random.choices(variants, weights, k=size)}
        return [
            (variant, random.choice([1, 1, 1, 2, 4]) if variant.price < 1_500_000 else 1)
            for variant in chosen.values()
        ]

    def _day(self, day, back: int):
        def moment(hour):
            return patch("django.utils.timezone.now", return_value=self.at(day, hour))

        if back % 15 == 0 and back:
            for branch, share in ((self.center, 1.6), (self.shops[0], 1.7), (self.shops[1], 1.2)):
                with moment(8.5):
                    self._receive(branch.warehouses.get(is_default=True), share)
        busy = 1.35 if day.weekday() in (5, 6) else 0.9
        busy *= 1 + (DAYS - back) / DAYS * 0.5  # savdo sekin-asta o'sadi
        for shop, level in zip(self.shops, (2.3, 1.5), strict=True):
            hours = sorted(
                random.uniform(9.3, 19.5) for _ in range(round(random.gauss(level, 0.8) * busy))
            )
            for hour in hours:
                with moment(hour):
                    seller = random.choices(self.sellers[shop.pk], [3, 2])[0]
                    sale = self._sell(shop, self._pick(random.choice([1, 1, 2, 3])), seller)
                    if sale and sale.paid == sale.total and random.random() < 0.04:
                        item = sale.items.first()
                        cash = shop.money_accounts.filter(method="cash").first()
                        if cash and cash.balance >= item.unit_price:
                            return_items(sale, {item.pk: 1}, "cash", "Rangi mos kelmadi", self.boss)
        with moment(18):
            self._expenses(day, back)
        if back in (40, 22, 9):
            self._transfer(moment, received=True)
        elif back == 0:
            self._transfer(moment, received=False)
        if back in (33, 12):
            with moment(17):
                self._writeoff()
        if back < 30 and random.random() < 0.6 or back == 0:
            with moment(random.uniform(10, 18)):
                self._order(back)

    def _expenses(self, day, back: int):
        rows = []
        if day.day == 5:
            rows += [("rent", 4_500_000, "Do'kon ijarasi"), ("salary", 5_200_000, "Oylik")]
        if back % 9 == 0:
            rows.append(("transport", 350_000, "Yuk mashinasi"))
        if back % 20 == 7:
            rows.append(("advertising", 900_000, "Kanalda reklama"))
        for shop in self.shops:
            for category, amount, note in rows:
                account = shop.money_accounts.order_by("-balance").first()
                if account and account.balance >= amount:
                    register(
                        Expense(
                            branch=shop, method=account.method, amount=amount, category=category,
                            note=note, date=day, created_by=self.boss,
                        )
                    )  # fmt: skip

    def _transfer(self, moment, received: bool):
        source, target = (
            self.center.warehouses.get(is_default=True),
            self.shops[1].warehouses.get(is_default=True),
        )
        seller = self.sellers[self.shops[1].pk][0]
        with moment(10):
            transfer = StockTransfer.objects.create(
                source=source, destination=target, created_by=seller, note="Vitrina uchun"
            )
            for variant, _ in self.demand[::5]:
                free = source.balances.filter(variant=variant, on_hand__gte=2).first()
                if free and free.available >= 2:
                    transfer.items.create(variant=variant, quantity=2)
            transfer = transfers.submit(transfer, seller)
        with moment(11):
            transfer = transfers.approve(transfer, {}, self.boss)
        with moment(12):
            transfer = transfers.send(transfers.prepare(transfer, self.boss), self.boss)
        if received:
            with moment(16):
                quantities = {item.pk: item.approved_quantity for item in transfer.items.all()}
                transfers.receive(transfer, quantities, seller)

    def _writeoff(self):
        place = self.shops[0].warehouses.get(is_default=True)
        balance = place.balances.filter(on_hand__gt=3).order_by("-on_hand").first()
        document = WriteOff.objects.create(
            warehouse=place, reason=WriteOff.Reason.DAMAGED, note="Tashishda oyog'i singan",
            created_by=self.sellers[self.shops[0].pk][0],
        )  # fmt: skip
        document.items.create(variant=balance.variant, quantity=1)
        stock.confirm(document, self.boss)

    def _order(self, back: int):
        number = random.randint(0, 9_999)
        lines = {variant.pk: quantity for variant, quantity in self._pick(random.choice([1, 2]))}
        variants = ProductVariant.objects.in_bulk(list(lines))
        total = sum((v.online_price or v.price) * lines[pk] for pk, v in variants.items())
        order = orders.place(
            lines=lines, expected_total=total, name=random.choice(CUSTOMERS[:5]),
            phone=f"+99890111{number:04d}", address="Toshkent, Chilonzor tumani",
            delivery_method=Order.Delivery.COURIER, payment_provider="cash",
            source=random.choice(["site", "site", "telegram"]),
        )  # fmt: skip
        if back < 1:
            return
        shop = self.shops[number % 2]
        place = shop.warehouses.get(is_default=True)
        seller = self.sellers[shop.pk][0]
        if any(row["missing"] for row in _places(order, self.boss) if row["id"] == place.pk):
            orders.close(order, "Omborda yo'q, mijoz kutmadi", seller)
            return
        order = orders.confirm(order, place, seller)
        if back < 3:
            return
        while orders.next_status(order) != Order.Status.COMPLETED:
            order = orders.advance(order, orders.next_status(order), seller)
        orders.complete(order, Checkout([("cash", order.total)]), seller)


def _places(order, user):
    from apps.orders.selectors import places

    return places(order, user)
