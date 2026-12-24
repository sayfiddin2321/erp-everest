from django.http import Http404, HttpResponse
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.catalog import Perm
from apps.accounts.permissions import requires
from apps.audit import services as audit
from apps.finance.serializers import PeriodSerializer

from . import activity, export, tables
from .serializers import (
    ActivitySerializer,
    DashboardSerializer,
    ExportSerializer,
    ReportIndexSerializer,
    ReportTableSerializer,
)

SHOWN_ROWS = 200


class ActivityView(APIView):
    """Bugungi ish: do'konlar, xodimlar va oxirgi voqealar."""

    permission_classes = [IsAuthenticated]

    @extend_schema(responses=ActivitySerializer)
    def get(self, request):
        return Response(ActivitySerializer(activity.board(request.user)).data)


class ReportsView(APIView):
    permission_classes = [requires(Perm.REPORT_VIEW)]

    def read(self, form_class=PeriodSerializer) -> tuple[tables.Scope, dict]:
        form = form_class(data=self.request.query_params, context={"request": self.request})
        form.is_valid(raise_exception=True)
        data = form.validated_data
        user = self.request.user
        return tables.Scope(user, data["date_from"], data["date_to"], data.get("branch")), data

    def report(self, code: str) -> tables.Report:
        found = tables.REPORTS.get(code)
        if found is None:
            raise Http404
        if not found.allowed(self.request.user):
            raise PermissionDenied()
        return found


class ReportIndexView(ReportsView):
    @extend_schema(operation_id="v1_reports_index", responses=ReportIndexSerializer)
    def get(self, request):
        data = {
            "reports": [item for item in tables.REPORTS.values() if item.allowed(request.user)],
            "branches": request.user.accessible_branches().filter(is_active=True),
        }
        return Response(ReportIndexSerializer(data).data)


class DashboardView(ReportsView):
    @extend_schema(parameters=[PeriodSerializer], responses=DashboardSerializer)
    def get(self, request):
        scope, _ = self.read()
        return Response(DashboardSerializer(tables.dashboard(scope)).data)


class ReportView(ReportsView):
    @extend_schema(parameters=[PeriodSerializer], responses=ReportTableSerializer)
    def get(self, request, code):
        report = self.report(code)
        scope, _ = self.read()
        table = report.build(scope)
        # Qatorda ustunlardan ortiq kalit bo'lsa ham (masalan, tannarx) javobga tushmaydi.
        keys = [column.key for column in table.columns]
        data = {
            "title": report.title,
            "note": table.note,
            "columns": table.columns,
            "rows": [{key: row[key] for key in keys} for row in table.rows[:SHOWN_ROWS]],
            "total": table.totals(),
            "count": len(table.rows),
            "chart": report.chart or (),
        }
        return Response(ReportTableSerializer(data).data)


class ReportExportView(ReportsView):
    @extend_schema(
        parameters=[ExportSerializer],
        responses={(200, "application/octet-stream"): OpenApiResponse(OpenApiTypes.BINARY)},
    )
    def get(self, request, code):
        report = self.report(code)
        scope, data = self.read(ExportSerializer)
        write, content_type = export.WRITERS[data["file"]]
        period = export.period_label(scope.start, scope.end, report.dated)
        label = f"{period}. Filial: {scope.branch.name}" if scope.branch else period
        content = write(report.title, label, report.build(scope))
        changes = {"report": report.title, "period": label, "file": data["file"]}
        audit.record(request, "report.export", changes=changes)
        name = f"{code}_{scope.start}_{scope.end}.{data['file']}"
        headers = {"Content-Disposition": f'attachment; filename="{name}"'}
        return HttpResponse(content, content_type=content_type, headers=headers)
