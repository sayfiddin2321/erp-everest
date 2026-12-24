from django.urls import path
from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.include_root_view = False
router.register("suppliers", views.SupplierViewSet, basename="supplier")
router.register("purchases", views.PurchaseViewSet, basename="purchase")
router.register("writeoffs", views.WriteOffViewSet, basename="writeoff")
router.register("stock-counts", views.StockCountViewSet, basename="stockcount")
router.register("inventory/movements", views.MovementViewSet, basename="movement")
router.register("inventory/stock", views.StockViewSet, basename="stock")

urlpatterns = [path("inventory/summary/", views.StockSummaryView.as_view()), *router.urls]
