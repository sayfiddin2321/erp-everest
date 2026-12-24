from django.urls import path
from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.include_root_view = False
router.register("users", views.UserViewSet, basename="user")

urlpatterns = [
    path("auth/login/", views.LoginView.as_view()),
    path("auth/refresh/", views.RefreshView.as_view()),
    path("auth/logout/", views.LogoutView.as_view()),
    path("auth/me/", views.MeView.as_view()),
    path("auth/change-password/", views.ChangePasswordView.as_view()),
    path("auth/2fa/", views.TwoFactorView.as_view()),
    path("auth/2fa/confirm/", views.TwoFactorConfirmView.as_view()),
    path("auth/2fa/disable/", views.TwoFactorDisableView.as_view()),
    path("permissions/", views.PermissionCatalogView.as_view()),
    *router.urls,
]
