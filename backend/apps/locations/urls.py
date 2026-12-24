from rest_framework.routers import DefaultRouter

from .views import BranchViewSet, WarehouseViewSet

router = DefaultRouter()
router.include_root_view = False
router.register("branches", BranchViewSet, basename="branch")
router.register("warehouses", WarehouseViewSet, basename="warehouse")
urlpatterns = router.urls
