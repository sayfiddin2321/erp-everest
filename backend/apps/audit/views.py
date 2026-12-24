import django_filters
from rest_framework import mixins, serializers, viewsets

from apps.accounts.permissions import IsSuperAdmin

from .models import AuditLog


class AuditLogSerializer(serializers.ModelSerializer):
    actor_name = serializers.CharField(source="actor.display_name", default=None)

    class Meta:
        model = AuditLog
        fields = [
            "id",
            "created_at",
            "actor",
            "actor_name",
            "action",
            "object_type",
            "object_id",
            "object_label",
            "changes",
            "ip_address",
        ]


class AuditLogFilter(django_filters.FilterSet):
    date_from = django_filters.DateFilter("created_at", lookup_expr="date__gte")
    date_to = django_filters.DateFilter("created_at", lookup_expr="date__lte")

    class Meta:
        model = AuditLog
        fields = ["actor", "action", "object_type", "object_id"]


class AuditLogViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    queryset = AuditLog.objects.select_related("actor")
    serializer_class = AuditLogSerializer
    permission_classes = [IsSuperAdmin]
    filterset_class = AuditLogFilter
    search_fields = ["object_label", "actor__username", "actor__full_name"]
    ordering_fields = ["created_at"]
