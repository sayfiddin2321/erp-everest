from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal

import pytest
from django.db import connection
from django.utils import timezone
from rest_framework.test import APIClient

from apps.catalog.models import BranchPrice, Category, PriceHistory
from apps.common.exceptions import Conflict
from apps.inventory.models import StockBalance
from apps.orders import services
from apps.orders.models import Order, StoreSettings
from apps.sales.models import Customer, Sale
from apps.sales.services import return_items

from .test_inventory import assert_consistent, on_hand
from .test_sales import assert_money_consistent, balances, desk, month_profit, post  # noqa: F401

STORE = "/api/v1/store/"
ORDERS = "/api/v1/orders/"


@pytest.fixture
def shopper():
    return APIClient()


@pytest.fixture
def stocked(warehouse, desk, receive_stock):  # noqa: F811
    receive_stock(warehouse, (desk, 5, "600"))
    return desk


def body(variant, quantity=1, total=None, **extra):
    return {
        "name": "Aziza",
        "phone": "90 111 22 33",
        "delivery_method": "courier",
        "address": "Toshkent, Chilonzor 5",
        "payment_provider": "on_receipt",
        "items": [{"variant": variant.pk, "quantity": quantity}],
        "expected_total": quantity * 1000 if total is None else total,
        **extra,
    }


@pytest.fixture
def place(stocked):
    def make(quantity=1, variant=None, **details):
        variant = variant or stocked
        return services.place(
            lines={variant.pk: quantity},
            expected_total=variant.price * quantity,
            **{
                "name": "Aziza",
                "phone": "+998901112233",
                "delivery_method": "courier",
                "address": "Chilonzor 5",
                "payment_provider": "on_receipt",
                **details,
            },
        )

    return make


def reserved(warehouse, variant):
    return StockBalance.objects.get(warehouse=warehouse, variant=variant).reserved


def run_to_delivered(order, actor):
    order = services.advance(order, "processing", actor)
    order = services.advance(order, "ready", actor)
    if order.delivery_method == "courier":
        order = services.advance(order, "delivering", actor)
    return services.advance(order, "delivered", actor)


# ---------- Ochiq API


def test_store_never_leaks_internal_numbers(shopper, warehouse, stocked):
    BranchPrice.objects.create(variant=stocked, branch=warehouse.branch, price=1)
    pages = [
        shopper.get(f"{STORE}products/"),
        shopper.get(f"{STORE}products/{stocked.product_id}/"),
        shopper.post(f"{STORE}cart/", {"items": [{"variant": stocked.pk, "quantity": 1}]}, "json"),
        shopper.get(f"{STORE}info/"),
    ]
    for page in pages:
        assert page.status_code == 200, page.data
        text = page.content.decode()
        for secret in ("cost", "on_hand", "free", "reserved", "branch_prices", "min_stock"):
            assert f'"{secret}"' not in text
    [card] = pages[0].data["results"]
    assert card["price"] == "1000.00" and card["availability"] == "in_stock"
    assert pages[2].data[0]["price"] == "1000.00"


def test_availability_words(shopper, warehouse, desk, receive_stock, write_off, admin):  # noqa: F811
    def seen():
        return shopper.get(f"{STORE}products/{desk.product_id}/").data["availability"]

    assert seen() == "on_order"
    receive_stock(warehouse, (desk, 3, "600"))
    assert seen() == "low"
    receive_stock(warehouse, (desk, 1, "600"))
    assert seen() == "in_stock"


def test_online_price_and_visibility(shopper, admin, as_user, stocked):
    product = stocked.product
    path = f"/api/v1/products/{product.pk}/"
    boss = as_user(admin)
    variant = {"id": stocked.pk, "online_price": 900}
    assert boss.patch(path, {"variants": [variant]}, format="json").status_code == 200
    assert shopper.get(f"{STORE}products/").data["results"][0]["price"] == "900.00"
    assert PriceHistory.objects.get().is_online
    zero = {**variant, "online_price": 0}
    assert boss.patch(path, {"variants": [zero]}, format="json").status_code == 400
    boss.patch(path, {"is_online": False}, format="json")
    assert shopper.get(f"{STORE}products/").data["count"] == 0
    assert shopper.get(f"{STORE}products/{product.pk}/").status_code == 404
    refused = post(shopper, f"{STORE}orders/", body(stocked, total=900))
    assert refused.status_code == 409


def test_discount_is_shown_only_when_online_is_cheaper(
    shopper, admin, as_user, stocked, make_variant
):
    make_variant("Kreslo", price=500)
    path = f"/api/v1/products/{stocked.product_id}/"

    def set_online(price):
        rows = [{"id": stocked.pk, "online_price": price}]
        assert as_user(admin).patch(path, {"variants": rows}, format="json").status_code == 200

    def on_sale():
        rows = shopper.get(f"{STORE}products/", {"on_sale": True}).data["results"]
        return [(row["price"], row["old_price"]) for row in rows]

    assert on_sale() == []
    set_online(1200)
    assert on_sale() == []
    set_online(900)
    assert on_sale() == [("900.00", "1000.00")]
    detail = shopper.get(f"{STORE}products/{stocked.product_id}/").data
    assert detail["variants"][0]["old_price"] == "1000.00"


def test_favorites_and_popular_order(shopper, place, admin, warehouse, stocked, make_variant):
    chair = make_variant("Kreslo", price=500).product

    def ids(**params):
        return [row["id"] for row in shopper.get(f"{STORE}products/", params).data["results"]]

    # Ro'yxat brauzerda saqlanadi: eskirgan yoki buzilgan raqam qolganlarini yo'qotmaydi.
    assert ids(ids=f"{chair.pk},999999,x") == [chair.pk]
    assert ids(ordering="popular") == [chair.pk, stocked.product_id]
    order = run_to_delivered(services.confirm(place(), warehouse, admin), admin)
    services.complete(order, services.sales.Checkout([("cash", Decimal(1000))]), admin)
    assert ids(ordering="popular") == [stocked.product_id, chair.pk]


def test_filters_match_one_variant(shopper, stocked, make_variant):
    product = make_variant("Kreslo", price=500, color="Oq").product
    product.variants.create(sku="K-2", price=2000, color="Qora")
    make_variant("Narxsiz", price=0)

    def count(**params):
        return shopper.get(f"{STORE}products/", params).data["count"]

    assert count() == 2
    assert count(color="oq", price_max=600) == 1
    assert count(color="qora", price_max=600) == 0
    assert count(search="kresla") == 1 and count(in_stock=True) == 1
    prices = [p["price"] for p in shopper.get(f"{STORE}products/?ordering=-price").data["results"]]
    assert prices == ["1000.00", "500.00"]
    [chair] = shopper.get(f"{STORE}products/", {"search": "kreslo"}).data["results"]
    assert chair["has_more_prices"] and chair["colors"] == ["Oq", "Qora"]
    facets = shopper.get(f"{STORE}facets/").data
    assert facets["colors"] == ["Oq", "Qora"] and facets["price_max"] == "2000.00"
    child = Category.objects.create(name="Ichki", parent=product.category)
    product.category = child
    product.save()
    rows = {row["id"]: row for row in shopper.get(f"{STORE}categories/").data}
    assert rows[child.pk]["products"] == 1 and rows[child.parent_id]["products"] == 2
    assert count(category=child.parent_id) == 2 and count(category=child.pk) == 1
    assert shopper.get(f"{STORE}products/", {"ordering": "cost"}).status_code == 400
    assert shopper.get(f"{STORE}facets/", {"category": 999999}).status_code == 404


def test_order_form_rules(shopper, stocked, branch, make_branch):
    url = f"{STORE}orders/"
    central = make_branch("Markaz", "markaz")
    central.kind = "central"
    central.save()
    for change, field in (
        ({"phone": "123"}, "phone"),
        ({"address": " "}, "address"),
        ({"items": []}, "items"),
        ({"delivery_method": "pickup"}, "pickup_branch"),
        ({"delivery_method": "pickup", "pickup_branch": central.pk}, "pickup_branch"),
        ({"payment_provider": "payme"}, "payment_provider"),
    ):
        response = post(shopper, url, body(stocked, **change))
        assert response.status_code == 400 and field in response.data["error"]["fields"], change
    assert post(shopper, url, body(stocked, total=1)).status_code == 409
    assert not Order.objects.exists()
    done = post(shopper, url, body(stocked, delivery_method="pickup", pickup_branch=branch.pk))
    assert done.status_code == 201 and done.data["payment_url"] is None
    assert Order.objects.get().address == ""


@pytest.mark.django_db(transaction=True, serialized_rollback=True)
def test_double_click_creates_one_order(stocked):
    def attempt(_):
        try:
            return post(APIClient(), f"{STORE}orders/", body(stocked), key="savat-kaliti-1")
        finally:
            connection.close()

    with ThreadPoolExecutor(3) as pool:
        responses = list(pool.map(attempt, range(3)))
    assert {r.status_code for r in responses} == {201}
    assert len({r.data["number"] for r in responses}) == 1 and Order.objects.count() == 1


def test_spam_from_one_phone_is_stopped(place):
    for _ in range(services.MAX_NEW_PER_PHONE):
        place()
    with pytest.raises(Conflict, match="kutilmoqda"):
        place()


def test_order_throttle(shopper, stocked):
    codes = [post(shopper, f"{STORE}orders/", {}).status_code for _ in range(61)]
    assert codes[:60] == [400] * 60 and codes[60] == 429


def test_tracking_needs_number_and_phone(shopper, place, admin, warehouse):
    order = place(2, note="ichki gap")
    services.confirm(order, warehouse, admin)
    url = f"{STORE}orders/track/"
    found = shopper.post(url, {"number": order.number.lower(), "phone": "901112233"})
    assert found.status_code == 200 and found.data["status"] == "confirmed"
    assert [event["status"] for event in found.data["events"]] == ["new", "confirmed"]
    text = found.content.decode()
    assert "Direktor" not in text and "ichki gap" not in text and "Chilonzor 5" not in text
    for number, phone in (
        (order.number, "901112234"),
        ("BU-999999", "901112233"),
        ("x", "901112233"),
    ):
        assert shopper.post(url, {"number": number, "phone": phone}).status_code == 404


# ---------- Buyurtma yo'li


def test_reserve_appears_on_confirm_and_returns_on_cancel(place, warehouse, stocked, admin):
    order = place(4)
    assert reserved(warehouse, stocked) == 0
    order = services.confirm(order, warehouse, admin)
    assert reserved(warehouse, stocked) == 4 and on_hand(warehouse, stocked) == 5
    second = place(2)
    with pytest.raises(Conflict, match="1 ta bor"):
        services.confirm(second, warehouse, admin)
    second.refresh_from_db()
    assert second.status == "new" and second.warehouse is None
    order = services.close(order, "Mijoz voz kechdi", admin)
    assert order.status == "cancelled" and reserved(warehouse, stocked) == 0
    with pytest.raises(Conflict):
        services.close(order, "yana", admin)
    assert not Sale.objects.exists()
    services.confirm(second, warehouse, admin)
    assert_consistent()


@pytest.mark.django_db(transaction=True, serialized_rollback=True)
def test_parallel_confirms_never_overreserve(place, warehouse, stocked, admin):
    orders = [place(3) for _ in range(4)]

    def attempt(order):
        try:
            services.confirm(order, warehouse, admin)
            return True
        except Conflict:
            return False
        finally:
            connection.close()

    with ThreadPoolExecutor(4) as pool:
        assert sum(pool.map(attempt, orders)) == 1
    assert reserved(warehouse, stocked) == 3


def test_completed_order_becomes_sale(place, warehouse, branch, stocked, admin):
    order = services.confirm(place(2), warehouse, admin)
    order = services.update(order, {"service_fee": Decimal(150)})
    order = run_to_delivered(order, admin)
    assert not Sale.objects.exists() and month_profit(branch)["revenue"] == 0
    stocked.price = 9999
    stocked.save()
    checkout = services.sales.Checkout([("cash", Decimal(2150))])
    order = services.complete(order, checkout, admin)
    sale = order.sale
    assert (sale.total, sale.service_fee, sale.cost, sale.debt) == (2150, 150, 1200, 0)
    assert sale.customer.phone == "+998901112233"
    assert on_hand(warehouse, stocked) == 3 and reserved(warehouse, stocked) == 0
    assert balances(branch) == {"cash": 2150} and month_profit(branch)["gross_profit"] == 950
    with pytest.raises(Conflict):
        services.complete(order, checkout, admin)

    item = sale.items.get().pk
    first = return_items(sale, {item: 1}, "cash", "Rangi", admin)
    order.refresh_from_db()
    assert first.refunded == 1000 and order.status == "completed"
    return_items(sale, {item: 1}, "cash", "Rangi", admin)
    order.refresh_from_db()
    assert order.status == "returned" and balances(branch) == {"cash": 150}
    assert_consistent()
    assert_money_consistent()


def test_refused_at_the_door(place, warehouse, stocked, admin):
    order = run_to_delivered(services.confirm(place(2), warehouse, admin), admin)
    order = services.close(order, "Mijoz olmadi", admin)
    assert order.status == "returned" and reserved(warehouse, stocked) == 0
    assert on_hand(warehouse, stocked) == 5


def test_steps_go_in_order(place, warehouse, branch, other_branch, admin):
    order = services.confirm(place(), warehouse, admin)
    for wrong in ("ready", "delivered", "completed", "new"):
        with pytest.raises(Conflict):
            services.advance(order, wrong, admin)
    pickup = place(delivery_method="pickup", pickup_branch=branch, address="")
    with pytest.raises(Conflict, match="boshqa do'kondan"):
        services.confirm(pickup, other_branch.warehouses.get(), admin)
    pickup = services.confirm(pickup, warehouse, admin)
    assert run_to_delivered(pickup, admin).status == "delivered"


def test_existing_customer_is_reused(place, warehouse, admin):
    known = Customer.objects.create(name="Aziza Karimova", phone="+998901112233")
    order = services.confirm(place(name="Boshqa ism"), warehouse, admin)
    known.refresh_from_db()
    assert order.customer == known and known.name == "Aziza Karimova"


def test_editing_new_order(place, admin, as_user, warehouse, stocked, make_variant):
    order = place(2)
    path = f"{ORDERS}{order.pk}/"
    client = as_user(admin)
    item = order.items.get().pk

    def edit(**data):
        return client.patch(path, data, format="json")

    assert edit(items=[{"id": item, "quantity": 3}], service_fee=50).data["total"] == "3050.00"
    assert edit(items=[{"id": item, "quantity": 0}]).status_code == 400
    assert edit(address="").status_code == 400
    services.confirm(order, warehouse, admin)
    assert edit(items=[{"id": item, "quantity": 1}]).status_code == 409
    assert edit(service_fee=70, note="Lift yo'q").data["total"] == "3070.00"
    assert reserved(warehouse, stocked) == 3


def test_order_api_flow_and_isolation(
    place, warehouse, other_branch, stocked, employee, admin, as_user
):
    client = as_user(employee)
    order = place(2)
    path = f"{ORDERS}{order.pk}/"
    assert client.get(f"{ORDERS}todo/").data == {"new": 1}
    seen = client.get(path).data
    assert seen["next_status"] == "confirmed" and seen["places"][0]["missing"] == []
    foreign = other_branch.warehouses.get()
    assert post(client, f"{path}confirm/", {"warehouse": foreign.pk}).status_code == 400
    assert post(client, f"{path}confirm/", {"warehouse": warehouse.pk}).status_code == 200
    for step in ("processing", "ready", "delivering", "delivered"):
        assert post(client, f"{path}advance/", {"status": step}).data["status"] == step
    short = {"payments": [{"method": "cash", "amount": 500}]}
    assert "payments" in post(client, f"{path}complete/", short).data["error"]["fields"]
    assert reserved(warehouse, stocked) == 2  # rad etilgan to'lov rezervni bo'shatmaydi
    full = {"payments": [{"method": "card", "amount": 2000}]}
    done = post(client, f"{path}complete/", full).data
    assert done["status"] == "completed" and done["next_status"] is None
    assert client.get(f"/api/v1/sales/{done['sale']}/").data["order"] == order.pk

    theirs = place(delivery_method="pickup", pickup_branch=other_branch, address="")
    assert client.get(f"{ORDERS}{theirs.pk}/").status_code == 404
    assert as_user(admin).get(ORDERS).data["count"] == 2
    employee.granted_permissions = ["order.view"]
    employee.save()
    new = place()
    assert client.get(f"{ORDERS}{new.pk}/").data["next_status"] is None
    assert client.post(f"{ORDERS}{new.pk}/close/", {"reason": "x"}).status_code == 403
    employee.granted_permissions = ["stock.view"]
    employee.save()
    assert client.get(ORDERS).status_code == 403


def test_credit_order_needs_permission(place, warehouse, admin, employee):
    order = run_to_delivered(services.confirm(place(), warehouse, admin), admin)
    due = services.sales.Checkout([], timezone.localdate())
    with pytest.raises(Exception, match="Qarzga"):
        services.complete(order, due, employee)
    assert services.complete(order, due, admin).sale.debt == 1000


def test_store_settings(admin, employee, as_user, shopper, branch):
    url = "/api/v1/store-settings/"
    assert as_user(employee).get(url).status_code == 403
    assert shopper.patch(url, {"phone": "x"}).status_code == 401
    boss = as_user(admin)
    assert boss.patch(url, {"telegram": "javascript:alert(1)"}).status_code == 400
    assert boss.patch(url, {"phone": "+998712000000"}).status_code == 200
    info = shopper.get(f"{STORE}info/").data
    assert info["phone"] == "+998712000000" and info["branches"][0]["name"] == branch.name
    assert StoreSettings.objects.count() == 1


def test_order_without_warehouse_has_no_name(place, admin, as_user):
    order = place()
    boss = as_user(admin)
    assert boss.get("/api/v1/orders/").data["results"][0]["warehouse_name"] is None
    assert boss.get(f"/api/v1/orders/{order.pk}/").data["warehouse_name"] is None
