import re

from django.utils import timezone
from rest_framework import serializers

from core.api import CamelModelSerializer, ScopedPK
from core.serializers import TIMEZONES
from crm.models import MediaFile

from .models import ApiLog, Campaign, CampaignRecipient, Template, WebhookEvent, WhatsAppAccount


class AccountSerializer(CamelModelSerializer):
    """Never includes the token."""

    class Meta:
        model = WhatsAppAccount
        fields = ["id", "business_name", "display_name", "phone", "waba_id", "phone_number_id", "quality", "messaging_limit", "is_default", "error"]


class ButtonSerializer(serializers.Serializer):
    type = serializers.ChoiceField(choices=["quick_reply", "url", "phone"])
    text = serializers.CharField(max_length=25)
    value = serializers.CharField(max_length=2000, allow_blank=True, default="")

    def validate(self, b):
        if b["type"] == "url" and not re.match(r"https?://\S+\.\S+", b["value"]):
            raise serializers.ValidationError({"value": "Enter a full link, like https://example.com."})
        if b["type"] == "phone" and not re.fullmatch(r"\+[1-9]\d{7,14}", re.sub(r"[\s()-]", "", b["value"])):
            raise serializers.ValidationError({"value": "Enter a number with country code."})
        return dict(b)


class TemplateSerializer(CamelModelSerializer):
    name = serializers.RegexField(r"^[a-z0-9_]+$", max_length=512, error_messages={"invalid": "Use lowercase letters, numbers and underscores."})
    header_media = ScopedPK(queryset=MediaFile.objects.all(), allow_null=True, required=False)
    buttons = ButtonSerializer(many=True, required=False)
    examples = serializers.ListField(child=serializers.CharField(max_length=300, allow_blank=True), required=False)

    class Meta:
        model = Template
        fields = [
            "id", "name", "category", "language", "status", "header_type", "header_text", "header_media", "body", "footer",
            "buttons", "examples", "rejection_reason", "source", "updated_at",
        ]
        # A status is only ever set by Meta.
        read_only_fields = ["status", "rejection_reason", "source", "updated_at"]

    def validate(self, data):
        key = {k: data.get(k, getattr(self.instance, k, None)) for k in ("name", "language")}
        same = Template.objects.filter(workspace=self.context["request"].user.workspace, **key).exclude(pk=getattr(self.instance, "pk", None))
        if same.exists():
            raise serializers.ValidationError({"name": "You already have a template with this name and language."})
        return data


def check_ready(t: Template) -> None:
    """What Meta needs before it will review a template."""
    used = sorted({int(n) for n in re.findall(r"\{\{(\d+)\}\}", t.body)})
    if used != list(range(1, len(used) + 1)):
        raise serializers.ValidationError({"body": "Number variables in order, starting at {{1}}."})
    if t.category == "authentication":
        return
    if len([e for e in t.examples[: len(used)] if e.strip()]) != len(used):
        raise serializers.ValidationError({"examples": "Add an example for every variable."})
    if t.header_type == "text" and not t.header_text.strip():
        raise serializers.ValidationError({"headerText": "Enter header text."})
    if t.header_type in {"image", "video", "document"} and (not t.header_media or t.header_media.kind != t.header_type):
        raise serializers.ValidationError({"headerMedia": f"Choose an example {t.header_type} for Meta to review."})


class AudienceSerializer(serializers.Serializer):
    type = serializers.ChoiceField(choices=["all", "tags", "filter", "contacts", "groups"])
    tags = serializers.ListField(child=serializers.CharField(max_length=40), required=False)
    ids = serializers.ListField(child=serializers.UUIDField(), required=False, max_length=100_000)
    picked = serializers.BooleanField(required=False)  # chosen by hand, not from a file
    groups = serializers.ListField(child=serializers.UUIDField(), required=False, max_length=200)
    activeWithin = serializers.IntegerField(min_value=1, max_value=3650, required=False, allow_null=True)
    addedWithin = serializers.IntegerField(min_value=1, max_value=3650, required=False, allow_null=True)

    def validate(self, a):
        need = {"tags": "tags", "contacts": "ids", "groups": "groups"}.get(a["type"])
        if need and not a.get(need):
            raise serializers.ValidationError({need: "Choose who gets this campaign."})
        out = dict(a)
        for key in ("ids", "groups"):
            if key in out:
                out[key] = [str(i) for i in out[key]]
        return out


class VariableSerializer(serializers.Serializer):
    source = serializers.ChoiceField(choices=["first_name", "full_name", "text"])
    value = serializers.CharField(max_length=1000, allow_blank=True, default="")

    def validate(self, v):
        if v["source"] == "text" and not v["value"].strip():
            raise serializers.ValidationError({"value": "Enter text."})
        return dict(v)


class CampaignSerializer(CamelModelSerializer):
    template = ScopedPK(queryset=Template.objects.all())
    media = ScopedPK(queryset=MediaFile.objects.all(), allow_null=True, required=False)
    audience = AudienceSerializer()
    variables = VariableSerializer(many=True, required=False)
    stats = serializers.SerializerMethodField()

    class Meta:
        model = Campaign
        fields = [
            "id", "name", "description", "template", "media", "audience", "variables", "status", "scheduled_at", "timezone",
            "recipient_count", "stats", "error", "created_at", "started_at", "finished_at",
        ]
        read_only_fields = ["status", "recipient_count", "error", "started_at", "finished_at"]

    def get_stats(self, obj) -> dict:
        return {k: getattr(obj, k, 0) for k in ("sent", "delivered", "read", "failed")}

    def to_representation(self, obj):
        out = super().to_representation(obj)
        out["audience"].pop("ids", None)  # can hold thousands of ids the app never needs back
        return out

    def validate_timezone(self, value):
        if value not in TIMEZONES:
            raise serializers.ValidationError("Unknown timezone.")
        return value

    def validate_scheduled_at(self, value):
        if value and value <= timezone.now():
            raise serializers.ValidationError("Choose a time in the future.")
        return value

    validate_scheduledAt = validate_scheduled_at

    def validate(self, data):
        t = data.get("template") or getattr(self.instance, "template", None)
        if not self.instance or "template" in data:
            if t.status != "approved":
                raise serializers.ValidationError({"template": "Choose an approved template."})
            if t.category == "authentication":
                raise serializers.ValidationError({"template": "Login code templates cannot be used in campaigns."})
            if t.unsupported:
                raise serializers.ValidationError({"template": t.unsupported})
            if len(data.get("variables", [])) != t.variable_count:
                raise serializers.ValidationError({"variables": f"This template needs {t.variable_count} variables."})
            media = data.get("media")
            if t.header_type in {"image", "video", "document"} and (not media or media.kind != t.header_type):
                raise serializers.ValidationError({"media": f"Choose the {t.header_type} to send."})
        return data


class CampaignRecipientSerializer(CamelModelSerializer):
    name = serializers.CharField(source="contact.name")
    phone = serializers.CharField(source="contact.phone")
    status = serializers.CharField(source="result")
    error = serializers.CharField(source="message_error")
    status_at = serializers.DateTimeField(source="message_status_at", allow_null=True)
    conversation = serializers.UUIDField(source="chat", allow_null=True)
    replied = serializers.BooleanField()

    class Meta:
        model = CampaignRecipient
        fields = ["id", "name", "phone", "status", "error", "status_at", "conversation", "replied"]


class RescheduleSerializer(CampaignSerializer):
    class Meta(CampaignSerializer.Meta):
        fields = ["scheduled_at", "timezone"]

    template = media = audience = variables = stats = None

    def to_representation(self, obj):
        return CampaignSerializer(obj, context=self.context).data


class WebhookSerializer(CamelModelSerializer):
    class Meta:
        model = WebhookEvent
        fields = ["id", "field", "summary", "error", "created_at"]


class ApiLogSerializer(CamelModelSerializer):
    class Meta:
        model = ApiLog
        fields = ["id", "method", "endpoint", "status", "error", "created_at"]


class SignupSerializer(serializers.Serializer):
    code = serializers.CharField(max_length=2000)
    wabaId = serializers.RegexField(r"^\d{1,40}$")
    phoneNumberId = serializers.RegexField(r"^\d{1,40}$")


class TokenConnectSerializer(serializers.Serializer):
    wabaId = serializers.RegexField(r"^\d{1,40}$", error_messages={"invalid": "Use only digits."})
    phoneNumberId = serializers.RegexField(r"^\d{1,40}$", error_messages={"invalid": "Use only digits. This is the ID, not the phone number."})
    token = serializers.CharField(max_length=2000)
    pin = serializers.RegexField(r"^\d{6}$", required=False, allow_blank=True, error_messages={"invalid": "Enter 6 digits."})


class ExternalMessageSerializer(serializers.Serializer):
    to = serializers.CharField(max_length=40, help_text="Phone number with country code")
    name = serializers.CharField(max_length=120, required=False, help_text="Used when the contact is new")
    template = serializers.CharField(max_length=512, help_text="Name of an approved template")
    language = serializers.CharField(max_length=10)
    values = serializers.ListField(child=serializers.CharField(max_length=1000), required=False, default=list)
    media_id = serializers.UUIDField(required=False, help_text="A Media Library file, for templates with a media header")


class ExternalContactSerializer(serializers.Serializer):
    phone = serializers.CharField(max_length=40)
    name = serializers.CharField(max_length=120)
    email = serializers.EmailField(required=False, allow_blank=True)
    tags = serializers.ListField(child=serializers.CharField(max_length=40), required=False)
    opt_in = serializers.BooleanField(required=False, help_text="True only if the customer agreed to marketing")
    custom_fields = serializers.DictField(child=serializers.CharField(max_length=300, allow_blank=True), required=False)
