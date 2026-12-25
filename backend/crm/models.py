import re

from django.contrib.postgres.fields import ArrayField
from django.contrib.postgres.indexes import GinIndex
from django.db import models

from core.models import User, WorkspaceModel


def normalize_phone(value) -> str | None:
    """Returns an E.164 number, or None when the input cannot be one."""
    text = str(value or "").strip()
    text = re.sub(r"\.0$", "", text)  # spreadsheets turn numbers into 919876543210.0
    digits = re.sub(r"[^\d+]", "", text)
    if digits.startswith("00"):
        digits = "+" + digits[2:]
    if not digits.startswith("+"):
        digits = "+" + digits
    return digits if re.fullmatch(r"\+[1-9]\d{7,14}", digits) else None


class Contact(WorkspaceModel):
    class OptIn(models.TextChoices):
        OPTED_IN = "opted_in"
        NO_RECORD = "no_record"
        OPTED_OUT = "opted_out"

    class Status(models.TextChoices):
        ACTIVE = "active"
        BLOCKED = "blocked"

    name = models.CharField(max_length=120)
    phone = models.CharField(max_length=16)
    email = models.EmailField(blank=True)
    tags = ArrayField(models.CharField(max_length=40), default=list, blank=True)
    opt_in = models.CharField(max_length=12, choices=OptIn.choices, default=OptIn.NO_RECORD)
    opt_in_at = models.DateTimeField(null=True, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.ACTIVE)
    custom_fields = models.JSONField(default=dict, blank=True)
    last_message_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["workspace", "phone"], name="contact_phone_unique")]
        indexes = [GinIndex(fields=["tags"]), models.Index(fields=["workspace", "-created_at"])]


class Group(WorkspaceModel):
    """A saved list of contacts. Campaigns look up its members when they start."""

    name = models.CharField(max_length=80)
    description = models.CharField(max_length=300, blank=True)
    contacts = models.ManyToManyField(Contact, blank=True, related_name="groups")

    class Meta:
        constraints = [models.UniqueConstraint(fields=["workspace", "name"], name="group_name_unique")]


class MediaFile(WorkspaceModel):
    name = models.CharField(max_length=200)
    kind = models.CharField(max_length=10)  # image, video, audio, document
    mime = models.CharField(max_length=120)
    size = models.PositiveBigIntegerField()
    file = models.FileField(upload_to="media/%Y/%m/")
    # Library files are managed by the team. Chat attachments stay out of the library.
    in_library = models.BooleanField(default=True)


class Conversation(WorkspaceModel):
    contact = models.OneToOneField(Contact, on_delete=models.CASCADE, related_name="conversation")
    assigned_to = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    unread = models.PositiveIntegerField(default=0)
    last_inbound_at = models.DateTimeField(null=True, blank=True)
    last_message_at = models.DateTimeField(null=True, blank=True)
    preview = models.CharField(max_length=160, blank=True)

    class Meta:
        indexes = [models.Index(fields=["workspace", "-last_message_at"])]


class Message(WorkspaceModel):
    class Status(models.TextChoices):
        QUEUED = "queued"
        SENDING = "sending"
        SENT = "sent"
        DELIVERED = "delivered"
        READ = "read"
        FAILED = "failed"

    conversation = models.ForeignKey(Conversation, on_delete=models.CASCADE, related_name="messages")
    direction = models.CharField(max_length=3, choices=[("in", "in"), ("out", "out")])
    type = models.CharField(max_length=10)  # text, image, video, audio, document, template
    text = models.TextField(blank=True)
    media = models.ForeignKey(MediaFile, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    status = models.CharField(max_length=10, choices=Status.choices, blank=True)
    error = models.CharField(max_length=300, blank=True)
    # What Meta needs to send a template: {"template_id", "values", "media_id"}
    template = models.JSONField(null=True, blank=True)
    campaign = models.ForeignKey("whatsapp.Campaign", null=True, blank=True, on_delete=models.SET_NULL, related_name="messages")
    wamid = models.CharField(max_length=200, null=True, blank=True, unique=True)
    sent_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    status_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        indexes = [
            models.Index(fields=["conversation", "created_at"]),
            models.Index(fields=["workspace", "direction", "created_at"]),
        ]
