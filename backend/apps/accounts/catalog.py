"""Xodimga beriladigan ruxsatlar katalogi. Super Admin barchasiga ega."""

from django.db import models


class Perm(models.TextChoices):
    PRODUCT_VIEW = "product.view", "Mahsulotlarni ko'rish"
    COST_VIEW = "cost.view", "Tannarx va foydani ko'rish"
    STOCK_VIEW = "stock.view", "Qoldiqlarni ko'rish"
    STOCK_VIEW_ALL = "stock.view_all", "Boshqa filiallar qoldig'ini ko'rish"
    STOCK_RECEIVE = "stock.receive", "Kirim qilish"
    STOCK_WRITEOFF = "stock.writeoff", "Chiqim qilish"
    STOCK_COUNT = "stock.count", "Inventarizatsiya o'tkazish"
    TRANSFER_REQUEST = "transfer.request", "Mahsulot so'rash va ko'chirish"
    TRANSFER_APPROVE = "transfer.approve", "Ko'chirishni tasdiqlash"
    SALE_CREATE = "sale.create", "Sotuv yaratish"
    SALE_DISCOUNT = "sale.discount", "Chegirma berish"
    SALE_CREDIT = "sale.credit", "Qarzga sotish"
    SALE_REFUND = "sale.refund", "Qaytarishni rasmiylashtirish"
    EXPENSE_CREATE = "expense.create", "Xarajat kiritish"
    CASH_MANAGE = "cash.manage", "Kassani yuritish"
    SUPPLIER_PAY = "supplier.pay", "Yetkazib beruvchiga to'lash"
    ORDER_VIEW = "order.view", "Onlayn buyurtmalarni ko'rish"
    ORDER_MANAGE = "order.manage", "Buyurtma holatini o'zgartirish"
    REPORT_VIEW = "report.view", "Hisobotlarni ko'rish"
    ACTIVITY_VIEW_ALL = "activity.view_all", "Barcha do'konlar va xodimlar ishini kuzatish"


DEFAULT_EMPLOYEE_PERMISSIONS = [
    Perm.PRODUCT_VIEW.value,
    Perm.STOCK_VIEW.value,
    Perm.STOCK_VIEW_ALL.value,
    Perm.TRANSFER_REQUEST.value,
    Perm.SALE_CREATE.value,
    Perm.EXPENSE_CREATE.value,
    Perm.ORDER_VIEW.value,
    Perm.ORDER_MANAGE.value,
]


def default_permissions() -> list[str]:
    return list(DEFAULT_EMPLOYEE_PERMISSIONS)
