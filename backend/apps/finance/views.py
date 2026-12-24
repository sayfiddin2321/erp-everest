import django_filters
from django.db import transaction
from django.db.models import Max
from drf_spectacular.utils import extend_schema
from rest_framework import mixins, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.catalog import Perm
from apps.accounts.permissions import IsSuperAdmin, requires
from apps.audit import services as audit
from apps.common.idempotency import idempotent
from apps.inventory.serializers import ReverseSerializer

from . import selectors, services
from .models import CashClosing, Expense, Method, MoneyAccount, MoneyEntry, SupplierPayment
from .serializers import (
    BranchCashSerializer,
    CashClosingSerializer,
    CashMoveSerializer,
    CashOperationSerializer,
    ExpenseSerializer,
    MoneyEntrySerializer,
    PeriodSerializer,
    ProfitSerializer,
    SupplierPaymentSerializer,
)


class MoneyDocumentViewSet(mixins.ListModelMixin, mixins.CreateModelMixin, viewsets.GenericViewSet):
    """Yaratiladi va storno qilinadi. Tahrirlash va o'chirish yo'q."""

    audit_name: str
    search_fields = ["note"]

    def get_queryset(self):
        return (
            super()
            .get_queryset()
            .select_related("branch", "created_by", "reversed_by")
            .filter(branch__in=self.request.user.accessible_branches())
        )

    @idempotent
    def create(self, request, *args, **kwargs):
        return super().create(request, *args, **kwargs)

    def perform_create(self, serializer):
        model = serializer.Meta.model
        document = model(**serializer.validated_data, created_by=self.request.user)
        serializer.instance = services.register(document)
        audit.record(
            self.request,
            f"{self.audit_name}.create",
            document,
            {"amount": str(document.amount), "method": document.method},
        )

    @extend_schema(request=ReverseSerializer)
    @action(detail=True, methods=["post"], permission_classes=[IsSuperAdmin])
    @transaction.atomic
    def reverse(self, request, pk=None):
        form = ReverseSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        reason = form.validated_data["reason"]
        document = services.reverse(self.get_object(), reason, request.user)
        audit.record(request, f"{self.audit_name}.reverse", document, {"reason": reason})
        return Response(self.get_serializer(document).data)


class ExpenseFilter(django_filters.FilterSet):
    date_from = django_filters.DateFilter("date", lookup_expr="gte")
    date_to = django_filters.DateFilter("date", lookup_expr="lte")

    class Meta:
        model = Expense
        fields = ["branch", "category", "method"]


class ExpenseViewSet(MoneyDocumentViewSet):
    audit_name = "expense"
    queryset = Expense.objects.all()
    serializer_class = ExpenseSerializer
    permission_classes = [requires(Perm.EXPENSE_CREATE)]
    filterset_class = ExpenseFilter

    def get_queryset(self):
        expenses = super().get_queryset().order_by("-date", "-id")
        if self.request.user.has_grant(Perm.REPORT_VIEW):
            return expenses
        return expenses.filter(created_by=self.request.user)  # ish haqi hammaga ko'rinmasin


class SupplierPaymentViewSet(MoneyDocumentViewSet):
    audit_name = "supplierpayment"
    queryset = SupplierPayment.objects.select_related("supplier")
    serializer_class = SupplierPaymentSerializer
    permission_classes = [requires(Perm.SUPPLIER_PAY)]
    filterset_fields = ["supplier", "branch"]


class MoneyEntryFilter(django_filters.FilterSet):
    branch = django_filters.NumberFilter("account__branch")
    method = django_filters.ChoiceFilter("account__method", choices=Method.choices)
    date_from = django_filters.DateFilter("created_at", lookup_expr="date__gte")
    date_to = django_filters.DateFilter("created_at", lookup_expr="date__lte")

    class Meta:
        model = MoneyEntry
        fields = ["kind"]


class CashViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    """Kassa: pul harakatlari ro'yxati, qoldiqlar va amallar."""

    queryset = MoneyEntry.objects.select_related("account__branch", "actor")
    serializer_class = MoneyEntrySerializer
    permission_classes = [requires(Perm.CASH_MANAGE)]
    filterset_class = MoneyEntryFilter
    search_fields = []

    def get_queryset(self):
        own = self.request.user.accessible_branches()
        return super().get_queryset().filter(account__branch__in=own)

    def _form(self, form_class):
        form = form_class(data=self.request.data, context=self.get_serializer_context())
        form.is_valid(raise_exception=True)
        return form.validated_data

    @extend_schema(responses=BranchCashSerializer(many=True), filters=False)
    @action(detail=False, pagination_class=None, filterset_class=None)
    def balances(self, request):
        branches = request.user.accessible_branches().filter(is_active=True)
        accounts = {
            (a.branch_id, a.method): a.balance
            for a in MoneyAccount.objects.filter(branch__in=branches)
        }
        closed = dict(
            CashClosing.objects.filter(branch__in=branches)
            .order_by()
            .values_list("branch")
            .annotate(Max("created_at"))
        )
        rows = [
            {
                "branch": branch.pk,
                "branch_name": branch.name,
                "closed_at": closed.get(branch.pk),
                **{method: accounts.get((branch.pk, method), 0) for method in Method.values},
            }
            for branch in branches
        ]
        return Response(BranchCashSerializer(rows, many=True).data)

    @extend_schema(request=CashOperationSerializer, responses={201: MoneyEntrySerializer})
    @action(detail=False, methods=["post"], filterset_class=None)
    @idempotent
    def operation(self, request):
        data = self._form(CashOperationSerializer)
        sign = 1 if data["kind"] == "deposit" else -1
        entry = services.post(
            data["branch"].pk, data["method"], sign * data["amount"], data["kind"], request.user,
            note=data["note"],
        )  # fmt: skip
        self._audit(data["kind"], data["branch"], data)
        return Response(MoneyEntrySerializer(entry).data, status=201)

    @extend_schema(request=CashMoveSerializer, responses={204: None})
    @action(detail=False, methods=["post"], filterset_class=None)
    @idempotent
    def move(self, request):
        data = self._form(CashMoveSerializer)
        services.move(
            (data["branch"].pk, data["method"]),
            (data["to_branch"].pk, data["to_method"]),
            data["amount"], data["note"], request.user,
        )  # fmt: skip
        self._audit("move", data["branch"], data)
        return Response(status=204)

    @extend_schema(request=CashClosingSerializer, responses={201: CashClosingSerializer})
    @action(detail=False, methods=["post"], filterset_class=None)
    @idempotent
    def close(self, request):
        data = self._form(CashClosingSerializer)
        closing = services.close_cash(
            data["branch"].pk, data["expected"], data["actual"], data.get("note", ""), request.user
        )
        audit.record(request, "cash.close", closing, {"difference": str(closing.difference)})
        return Response(
            CashClosingSerializer(closing, context=self.get_serializer_context()).data, status=201
        )

    def _audit(self, event: str, branch, data: dict) -> None:
        changes = {key: str(value) for key, value in data.items() if key != "branch"}
        audit.record(self.request, f"cash.{event}", branch, changes)


class ProfitView(APIView):
    permission_classes = [requires(Perm.REPORT_VIEW)]

    @extend_schema(parameters=[PeriodSerializer], responses=ProfitSerializer)
    def get(self, request):
        if not request.user.has_grant(Perm.COST_VIEW):
            raise PermissionDenied()
        form = PeriodSerializer(data=request.query_params, context={"request": request})
        form.is_valid(raise_exception=True)
        period = form.validated_data
        branches = request.user.accessible_branches()
        if "branch" in period:
            branches = branches.filter(pk=period["branch"].pk)
        rows = selectors.profit(branches, period["date_from"], period["date_to"])
        report = {**period, "total": selectors.total_of(rows), "branches": rows}
        return Response(ProfitSerializer(report).data)
