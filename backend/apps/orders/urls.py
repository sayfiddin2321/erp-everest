from django.urls import path
from rest_framework.routers import DefaultRouter

from . import store
from .views import OrderViewSet, StoreSettingsView

router = DefaultRouter()
router.include_root_view = False
router.register("orders", OrderViewSet, basename="order")
router.register("store/products", store.StoreProductViewSet, basename="store-product")
urlpatterns = [
    path("store-settings/", StoreSettingsView.as_view()),
    path("store/info/", store.InfoView.as_view()),
    path("store/categories/", store.CategoriesView.as_view()),
    path("store/facets/", store.FacetsView.as_view()),
    path("store/cart/", store.CartView.as_view()),
    path("store/orders/", store.OrderCreateView.as_view()),
    path("store/orders/track/", store.TrackView.as_view()),
    *router.urls,
]
