import re
from zoneinfo import available_timezones

from rest_framework import serializers

from .api import CamelModelSerializer
from .models import PERMISSIONS, Activity, ApiKey, Notification, Role, User

TIMEZONES = available_timezones()


class TeamSerializer(CamelModelSerializer):
    status = serializers.CharField(read_only=True)
    last_login = serializers.DateTimeField(read_only=True)

    class Meta:
        model = User
        fields = ["id", "name", "email", "role", "team", "status", "last_login"]
        # The model checks uniqueness case-sensitively, so validate_email does it instead.
        extra_kwargs = {"email": {"validators": []}}

    def validate_email(self, value):
        value = value.strip().lower()
        if User.objects.filter(email__iexact=value).exclude(pk=getattr(self.instance, "pk", None)).exists():
            raise serializers.ValidationError("This email already has an account.")
        return value


class ActivitySerializer(CamelModelSerializer):
    class Meta:
        model = Activity
        fields = ["id", "type", "title", "href", "created_at"]


class NotificationSerializer(CamelModelSerializer):
    class Meta:
        model = Notification
        fields = ["id", "title", "href", "read", "created_at"]


class ApiKeySerializer(CamelModelSerializer):
    class Meta:
        model = ApiKey
        fields = ["id", "name", "prefix", "created_at", "last_used_at"]
        read_only_fields = ["prefix", "last_used_at"]


class ClockField(serializers.CharField):
    def to_internal_value(self, data):
        if not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", str(data)):
            raise serializers.ValidationError("Use a time like 09:00.")
        return data


class ProfileSettings(serializers.Serializer):
    category = serializers.CharField(max_length=60)
    email = serializers.EmailField(allow_blank=True)
    website = serializers.URLField(allow_blank=True)
    about = serializers.CharField(max_length=139, allow_blank=True)


class NotificationSettings(serializers.Serializer):
    newMessage = serializers.BooleanField()
    campaignDone = serializers.BooleanField()
    templateStatus = serializers.BooleanField()
    connection = serializers.BooleanField()


class RateSettings(serializers.Serializer):
    marketing = serializers.FloatField(min_value=0)
    utility = serializers.FloatField(min_value=0)
    authentication = serializers.FloatField(min_value=0)


class MessageSettings(serializers.Serializer):
    timezone = serializers.CharField()
    opensAt = ClockField()
    closesAt = ClockField()
    openDays = serializers.ListField(child=serializers.IntegerField(min_value=0, max_value=6))
    currency = serializers.RegexField(r"^[A-Z]{3}$")
    rates = RateSettings()
    optOutKeyword = serializers.CharField(max_length=30)

    def validate_timezone(self, value):
        if value not in TIMEZONES:
            raise serializers.ValidationError("Unknown timezone.")
        return value

    def validate(self, data):
        if data["closesAt"] <= data["opensAt"]:
            raise serializers.ValidationError({"closesAt": "Close after you open."})
        return data


class SecuritySettings(serializers.Serializer):
    sessionTimeout = serializers.IntegerField(min_value=5, max_value=43200)


class SettingsSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=120, required=False)
    profile = ProfileSettings(required=False)
    notifications = NotificationSettings(required=False)
    messages = MessageSettings(required=False)
    security = SecuritySettings(required=False)


class PermissionMatrixSerializer(serializers.Serializer):
    role = serializers.ChoiceField(choices=[r for r in Role.values if r != Role.SUPER_ADMIN])
    permissions = serializers.ListField(child=serializers.ChoiceField(choices=PERMISSIONS))


class LoginSerializer(serializers.Serializer):
    login = serializers.CharField(max_length=254, help_text="Email or username")
    password = serializers.CharField(max_length=256, trim_whitespace=False)


class RegisterSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(max_length=256, trim_whitespace=False)
    name = serializers.CharField(max_length=120)
    businessName = serializers.CharField(max_length=120)


class EmailSerializer(serializers.Serializer):
    email = serializers.EmailField()


class SetPasswordSerializer(serializers.Serializer):
    uid = serializers.CharField()
    token = serializers.CharField()
    password = serializers.CharField(max_length=256, trim_whitespace=False)
