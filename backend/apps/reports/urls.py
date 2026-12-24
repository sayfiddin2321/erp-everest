from django.urls import path

from . import views

urlpatterns = [
    path("reports/", views.ReportIndexView.as_view()),
    path("reports/dashboard/", views.DashboardView.as_view()),
    path("activity/", views.ActivityView.as_view()),
    path("reports/<slug:code>/", views.ReportView.as_view()),
    path("reports/<slug:code>/export/", views.ReportExportView.as_view()),
]
