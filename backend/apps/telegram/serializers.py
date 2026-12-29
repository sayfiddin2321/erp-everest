from rest_framework import serializers

from apps.accounts.serializers import MeSerializer

from .models import ChannelPost, Kind


class InitDataSerializer(serializers.Serializer):
    init_data = serializers.CharField(max_length=8192, trim_whitespace=False)


class TelegramSessionSerializer(serializers.Serializer):
    mode = serializers.ChoiceField(choices=[("erp", "ERP"), ("store", "Do'kon")])
    access = serializers.CharField(required=False, help_text="Faqat ERP rejimida")
    user = MeSerializer(required=False, help_text="Faqat ERP rejimida")


class LinkUrlSerializer(serializers.Serializer):
    url = serializers.CharField()


class KindSerializer(serializers.Serializer):
    code = serializers.CharField()
    label = serializers.CharField()
    enabled = serializers.BooleanField()


class LinkStatusSerializer(serializers.Serializer):
    configured = serializers.BooleanField()
    linked = serializers.BooleanField()
    account = serializers.CharField(allow_null=True)
    can_message = serializers.BooleanField()
    kinds = KindSerializer(many=True)


class MuteSerializer(serializers.Serializer):
    muted = serializers.ListField(child=serializers.ChoiceField(choices=Kind.choices))


class ChannelPostSerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(source="product.name", default=None, read_only=True)
    actor_name = serializers.CharField(source="actor.display_name", read_only=True)

    class Meta:
        model = ChannelPost
        fields = ["id", "product", "product_name", "message_id", "actor_name", "created_at"]


class BotStatusSerializer(serializers.Serializer):
    configured = serializers.BooleanField()
    bot = serializers.CharField()
    bot_error = serializers.CharField()
    channel = serializers.CharField()
    channel_title = serializers.CharField()
    channel_error = serializers.CharField()
    app_link = serializers.CharField()


class StorePostSerializer(serializers.Serializer):
    text = serializers.CharField(max_length=1000)


class StorePostedSerializer(serializers.Serializer):
    pinned = serializers.BooleanField()


class TelegramSettingsSerializer(serializers.Serializer):
    bot_token = serializers.CharField(
        max_length=255, required=False, allow_blank=True, write_only=True
    )
    clear_token = serializers.BooleanField(required=False, default=False, write_only=True)
    has_token = serializers.BooleanField(read_only=True)
    token_preview = serializers.CharField(read_only=True)
    bot_username = serializers.CharField(max_length=64, required=False, allow_blank=True)
    app_name = serializers.CharField(max_length=64, required=False, allow_blank=True)
    channel = serializers.CharField(max_length=120, required=False, allow_blank=True)
    site_url = serializers.URLField(required=False, allow_blank=True)
    effective_site_url = serializers.CharField(read_only=True)
