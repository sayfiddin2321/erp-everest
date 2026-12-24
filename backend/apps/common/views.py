from django.db import connection
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsSuperAdmin

from . import monitoring


class CheckSerializer(serializers.Serializer):
    code = serializers.CharField()
    label = serializers.CharField()
    ok = serializers.BooleanField()
    detail = serializers.CharField()


class HealthView(APIView):
    """Konteyner uchun: shu jarayon so'rovga javob bera oladimi."""

    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = []

    @extend_schema(exclude=True)
    def get(self, request):
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
        return Response({"status": "ok"})


class ReadyView(HealthView):
    """Tashqi kuzatuvchi uchun: butun tizim. Tafsiloti faqat Super Admin'ga ko'rinadi."""

    @extend_schema(exclude=True)
    def get(self, request):
        ok = all(check.ok for check in monitoring.run())
        return Response({"status": "ok" if ok else "problem"}, status=200 if ok else 503)


class SystemView(APIView):
    permission_classes = [IsSuperAdmin]

    @extend_schema(responses=CheckSerializer(many=True))
    def get(self, request):
        return Response(CheckSerializer(monitoring.run(), many=True).data)
