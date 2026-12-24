from rest_framework import mixins, viewsets

from apps.accounts.permissions import IsSuperAdminOrReadOnly
from apps.audit.mixins import AuditedWriteMixin

from .models import Branch, Warehouse
from .serializers import BranchSerializer, WarehouseSerializer


class LocationViewSet(
    AuditedWriteMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet,
):
    """O'chirish yo'q: tarix saqlanishi uchun obyekt faqat nofaol qilinadi."""

    permission_classes = [IsSuperAdminOrReadOnly]


class BranchViewSet(LocationViewSet):
    audit_name = "branch"
    queryset = Branch.objects.select_related("manager").prefetch_related("warehouses__branch")
    serializer_class = BranchSerializer
    filterset_fields = ["kind", "is_active"]
    search_fields = ["name", "code", "address", "phone"]
    ordering_fields = ["name", "created_at"]

    def get_queryset(self):
        queryset = super().get_queryset()
        user = self.request.user
        if user.is_super_admin:
            return queryset
        return queryset.filter(pk__in=user.assigned_branch_ids())


class WarehouseViewSet(LocationViewSet):
    audit_name = "warehouse"
    queryset = Warehouse.objects.select_related("branch")
    serializer_class = WarehouseSerializer
    filterset_fields = ["branch", "is_active"]
    search_fields = ["name", "branch__name", "address"]
    ordering_fields = ["name", "created_at"]

    def get_queryset(self):
        return super().get_queryset().filter(pk__in=self.request.user.accessible_warehouses())
