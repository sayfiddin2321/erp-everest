import json

from django.db import transaction
from rest_framework.utils.encoders import JSONEncoder

from . import services


class AuditedWriteMixin:
    """ViewSet yozuvlarini bitta tranzaksiyada saqlaydi va auditga yozadi."""

    audit_name: str

    def _snapshot(self, instance) -> dict:
        data = self.get_serializer(instance).data
        return json.loads(json.dumps(data, cls=JSONEncoder))

    @transaction.atomic
    def perform_create(self, serializer):
        instance = serializer.save()
        services.record(
            self.request,
            f"{self.audit_name}.create",
            instance,
            services.diff({}, self._snapshot(instance)),
        )

    @transaction.atomic
    def perform_update(self, serializer):
        before = self._snapshot(serializer.instance)
        instance = serializer.save()
        # Oldindan yuklangan bog'lanishlar eskirgan bo'lishi mumkin.
        fresh = self.get_queryset().get(pk=instance.pk)
        changes = services.diff(before, self._snapshot(fresh))
        if changes:
            services.record(self.request, f"{self.audit_name}.update", fresh, changes)
