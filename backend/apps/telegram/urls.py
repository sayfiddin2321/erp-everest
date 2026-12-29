from django.urls import path
from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.include_root_view = False
router.register("telegram/channel", views.ChannelViewSet, basename="telegram-channel")
urlpatterns = [
    path("auth/telegram/", views.TelegramLoginView.as_view()),
    path("telegram/webhook/", views.WebhookView.as_view()),
    path("telegram/link/", views.LinkView.as_view()),
    path("telegram/settings/", views.TelegramSettingsView.as_view()),
    path("telegram/settings/setup/", views.TelegramSetupView.as_view()),
    path("store/telegram/orders/", views.MyOrdersView.as_view()),
    path("store/telegram/allow/", views.AllowMessagesView.as_view()),
    *router.urls,
]
