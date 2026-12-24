from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import CashViewSet, ExpenseViewSet, ProfitView, SupplierPaymentViewSet

router = DefaultRouter()
router.include_root_view = False
router.register("expenses", ExpenseViewSet, basename="expense")
router.register("supplier-payments", SupplierPaymentViewSet, basename="supplier-payment")
router.register("cash", CashViewSet, basename="cash")
urlpatterns = [path("finance/profit/", ProfitView.as_view()), *router.urls]
