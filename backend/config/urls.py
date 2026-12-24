from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

from apps.common.views import HealthView, ReadyView, SystemView

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/health/", HealthView.as_view()),
    path("api/health/ready/", ReadyView.as_view()),
    path("api/v1/system/", SystemView.as_view()),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema")),
    path("api/v1/", include("apps.accounts.urls")),
    path("api/v1/", include("apps.locations.urls")),
    path("api/v1/", include("apps.audit.urls")),
    path("api/v1/", include("apps.catalog.urls")),
    path("api/v1/", include("apps.inventory.urls")),
    path("api/v1/", include("apps.transfers.urls")),
    path("api/v1/", include("apps.finance.urls")),
    path("api/v1/", include("apps.sales.urls")),
    path("api/v1/", include("apps.orders.urls")),
    path("api/v1/", include("apps.telegram.urls")),
    path("api/v1/", include("apps.reports.urls")),
    *static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT),  # faqat DEBUG
]
