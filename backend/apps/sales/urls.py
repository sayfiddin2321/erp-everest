from rest_framework.routers import DefaultRouter

from .views import CustomerViewSet, SaleViewSet

router = DefaultRouter()
router.include_root_view = False
router.register("customers", CustomerViewSet, basename="customer")
router.register("sales", SaleViewSet, basename="sale")
urlpatterns = router.urls
