from datetime import datetime

from django.db import transaction
from django.utils import timezone
from rest_framework import serializers

from core.api import CamelModelSerializer, ScopedPK
from core.models import User

from .models import Contact, Conversation, Group, MediaFile, Message, normalize_phone


class ContactSerializer(CamelModelSerializer):
    phone = serializers.CharField(max_length=40)
    custom_fields = serializers.DictField(child=serializers.CharField(max_length=300, allow_blank=True), required=False)

    class Meta:
        model = Contact
        fields = ["id", "name", "phone", "email", "tags", "opt_in", "status", "custom_fields", "last_message_at", "created_at"]
        read_only_fields = ["last_message_at"]

    def validate_phone(self, value):
        phone = normalize_phone(value)
        if not phone:
            raise serializers.ValidationError("Enter a number with country code, like +91 98765 43210.")
        taken = Contact.objects.filter(workspace=self.context["request"].user.workspace, phone=phone)
        if taken.exclude(pk=getattr(self.instance, "pk", None)).exists():
            raise serializers.ValidationError("This number is already in your contacts.")
        return phone

    def validate_tags(self, value):
        return list(dict.fromkeys(t.strip() for t in value if t.strip()))

    def validate(self, data):
        if "opt_in" in data and data["opt_in"] != getattr(self.instance, "opt_in", None):
            data["opt_in_at"] = timezone.now() if data["opt_in"] == Contact.OptIn.OPTED_IN else None
        return data


class GroupSerializer(CamelModelSerializer):
    """`contactIds` replaces the members. It is only returned for a single group."""

    contact_ids = serializers.ListField(child=serializers.UUIDField(), required=False, write_only=True, max_length=100_000)
    contact_count = serializers.IntegerField(read_only=True, default=0)
    reachable_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Group
        fields = ["id", "name", "description", "contact_ids", "contact_count", "reachable_count", "created_at"]

    def validate_name(self, value):
        taken = Group.objects.filter(workspace=self.context["request"].user.workspace, name__iexact=value)
        if taken.exclude(pk=getattr(self.instance, "pk", None)).exists():
            raise serializers.ValidationError("A group with this name already exists.")
        return value

    def save(self, **kwargs):
        ids = self.validated_data.pop("contact_ids", None)
        with transaction.atomic():
            group = super().save(**kwargs)
            if ids is not None:
                # Ids from another workspace are ignored.
                group.contacts.set(Contact.objects.filter(workspace=group.workspace, pk__in=ids))
        return group


class MediaSerializer(CamelModelSerializer):
    url = serializers.SerializerMethodField()

    class Meta:
        model = MediaFile
        fields = ["id", "name", "kind", "mime", "size", "url", "created_at"]

    def get_url(self, obj) -> str:
        return f"/api/v1/media/{obj.pk}/content"


class MessageSerializer(CamelModelSerializer):
    media = MediaSerializer(read_only=True)

    class Meta:
        model = Message
        fields = ["id", "direction", "type", "text", "media", "status", "error", "created_at"]


class ConversationSerializer(CamelModelSerializer):
    contact = ContactSerializer(read_only=True)
    assigned_to = ScopedPK(queryset=User.objects.filter(is_active=True), allow_null=True, required=False)
    window_open = serializers.SerializerMethodField()

    class Meta:
        model = Conversation
        fields = ["id", "contact", "assigned_to", "unread", "preview", "last_message_at", "window_open"]
        read_only_fields = ["unread", "preview", "last_message_at"]

    def get_window_open(self, obj) -> bool:
        from whatsapp.services import window_open

        return window_open(obj)


class ConversationDetailSerializer(ConversationSerializer):
    message_count = serializers.SerializerMethodField()
    first_message_at = serializers.SerializerMethodField()

    class Meta(ConversationSerializer.Meta):
        fields = [*ConversationSerializer.Meta.fields, "message_count", "first_message_at"]

    def get_message_count(self, obj) -> int:
        return obj.messages.count()

    def get_first_message_at(self, obj) -> datetime | None:
        return obj.messages.order_by("created_at").values_list("created_at", flat=True).first()


class SendSerializer(serializers.Serializer):
    text = serializers.CharField(max_length=4096, required=False, allow_blank=True, default="")
    file = serializers.FileField(required=False)
    templateId = serializers.UUIDField(required=False)
    values = serializers.ListField(child=serializers.CharField(max_length=1000), required=False, default=list)
    mediaId = serializers.UUIDField(required=False, allow_null=True)

    def validate(self, data):
        if not (data["text"].strip() or data.get("file") or data.get("templateId")):
            raise serializers.ValidationError({"text": "Write a message."})
        return data


class BulkSerializer(serializers.Serializer):
    action = serializers.ChoiceField(choices=["tag", "group", "delete"])
    group = serializers.UUIDField(required=False)
    ids = serializers.ListField(child=serializers.UUIDField(), required=False)
    all = serializers.BooleanField(default=False)
    tags = serializers.ListField(child=serializers.CharField(max_length=40), required=False, default=list)

    def validate(self, data):
        if not data["all"] and not data.get("ids"):
            raise serializers.ValidationError({"ids": "Choose contacts first."})
        if data["action"] == "tag" and not data["tags"]:
            raise serializers.ValidationError({"tags": "Enter a tag."})
        if data["action"] == "group" and not data.get("group"):
            raise serializers.ValidationError({"group": "Choose a group."})
        return data
