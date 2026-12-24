from rest_framework import serializers

from apps.finance.serializers import PeriodSerializer
from apps.inventory.models import MONEY

from .export import WRITERS


class ExportSerializer(PeriodSerializer):
    file = serializers.ChoiceField(choices=[(code, code) for code in WRITERS])


class ReportInfoSerializer(serializers.Serializer):
    code = serializers.CharField()
    title = serializers.CharField()
    dated = serializers.BooleanField(help_text="false: hozirgi holat, davr hisobga olinmaydi")
    group = serializers.CharField(help_text="Bo'lim: sales, people, stock, money")


class ReportBranchSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()


class ReportIndexSerializer(serializers.Serializer):
    reports = ReportInfoSerializer(many=True)
    branches = ReportBranchSerializer(many=True)


class ColumnSerializer(serializers.Serializer):
    key = serializers.CharField()
    label = serializers.CharField()
    kind = serializers.ChoiceField(
        choices=["text", "number", "money", "percent", "date", "month", "datetime"]
    )


class ReportTableSerializer(serializers.Serializer):
    title = serializers.CharField()
    note = serializers.CharField()
    columns = ColumnSerializer(many=True)
    rows = serializers.ListField(child=serializers.DictField(), help_text="Birinchi 200 qator")
    total = serializers.DictField(help_text="Barcha qatorlar yig'indisi")
    count = serializers.IntegerField()
    chart = serializers.ListField(
        child=serializers.CharField(), allow_null=True, help_text="Grafik: nomi va qiymati ustuni"
    )


class SummarySerializer(serializers.Serializer):
    revenue = serializers.DecimalField(**MONEY)
    count = serializers.IntegerField()
    average = serializers.DecimalField(**MONEY)
    net_profit = serializers.DecimalField(**MONEY, required=False, help_text="cost.view bilan")


class PointSerializer(serializers.Serializer):
    date = serializers.DateField()
    count = serializers.IntegerField()
    revenue = serializers.DecimalField(**MONEY)


class ShareSerializer(serializers.Serializer):
    name = serializers.CharField()
    revenue = serializers.DecimalField(**MONEY)


class DashboardSerializer(serializers.Serializer):
    days = serializers.IntegerField()
    monthly = serializers.BooleanField()
    current = SummarySerializer()
    previous = SummarySerializer(help_text="Bevosita oldingi, uzunligi teng davr")
    series = PointSerializer(many=True)
    products = ShareSerializer(many=True)
    branches = ShareSerializer(many=True)
    sources = ShareSerializer(many=True)


class BranchActivitySerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()
    is_store = serializers.BooleanField()
    own = serializers.BooleanField(help_text="Hujjatlarini ham ocha oladi")
    revenue = serializers.DecimalField(**MONEY)
    yesterday = serializers.DecimalField(**MONEY)
    week = serializers.ListField(child=serializers.DecimalField(**MONEY))
    sales = serializers.IntegerField()
    last_sale = serializers.DateTimeField(allow_null=True)
    low_stock = serializers.IntegerField()
    orders = serializers.IntegerField(help_text="Bajarilayotgan onlayn buyurtmalar")
    incoming = serializers.IntegerField(help_text="Yo'lda kelayotgan ko'chirishlar")
    staff = serializers.IntegerField()
    online = serializers.IntegerField()


class PersonActivitySerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()
    is_admin = serializers.BooleanField()
    branches = serializers.ListField(child=serializers.CharField())
    last_seen = serializers.DateTimeField(allow_null=True)
    online = serializers.BooleanField()
    sales = serializers.IntegerField()
    revenue = serializers.DecimalField(**MONEY)


class EventSerializer(serializers.Serializer):
    kind = serializers.ChoiceField(
        choices=["sale", "return", "receipt", "writeoff", "transfer", "order"]
    )
    text = serializers.CharField()
    at = serializers.DateTimeField()
    actor = serializers.CharField()
    branch = serializers.IntegerField(allow_null=True)
    branch_name = serializers.CharField()
    number = serializers.CharField()
    path = serializers.CharField(help_text="Boshqa filial hujjatida bo'sh")
    amount = serializers.DecimalField(**MONEY, allow_null=True)


class ActivitySerializer(serializers.Serializer):
    date = serializers.DateField()
    days = serializers.ListField(child=serializers.DateField())
    sees_all = serializers.BooleanField()
    new_orders = serializers.IntegerField()
    branches = BranchActivitySerializer(many=True)
    people = PersonActivitySerializer(many=True)
    feed = EventSerializer(many=True)
