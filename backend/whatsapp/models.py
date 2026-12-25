import re

from django.db import models

from core.crypto import decrypt, encrypt
from core.models import BaseModel, User, WorkspaceModel


class WhatsAppAccount(WorkspaceModel):
    business_name = models.CharField(max_length=200)
    display_name = models.CharField(max_length=200)
    phone = models.CharField(max_length=30)
    waba_id = models.CharField(max_length=40, db_index=True)
    # Globally unique: a number belongs to one workspace, so webhooks route safely.
    phone_number_id = models.CharField(max_length=40, unique=True)
    quality = models.CharField(max_length=10, blank=True)
    messaging_limit = models.CharField(max_length=60, blank=True)
    token_encrypted = models.TextField()
    pin_encrypted = models.TextField(blank=True)
    is_default = models.BooleanField(default=True)
    # Why Meta refuses this account, for example an expired sign-in. Empty when it works.
    error = models.CharField(max_length=300, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["workspace"], condition=models.Q(is_default=True), name="one_default_account")
        ]

    @property
    def token(self) -> str:
        return decrypt(self.token_encrypted)

    @token.setter
    def token(self, value: str) -> None:
        self.token_encrypted = encrypt(value)


class Template(WorkspaceModel):
    class Status(models.TextChoices):
        DRAFT = "draft"
        PENDING = "pending"
        APPROVED = "approved"
        REJECTED = "rejected"
        PAUSED = "paused"

    name = models.CharField(max_length=512)
    category = models.CharField(max_length=20, choices=[(c, c) for c in ("marketing", "utility", "authentication")])
    language = models.CharField(max_length=10)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.DRAFT)
    header_type = models.CharField(
        max_length=10, choices=[(c, c) for c in ("none", "text", "image", "video", "document")], default="none"
    )
    header_text = models.CharField(max_length=60, blank=True)
    header_media = models.ForeignKey("crm.MediaFile", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    body = models.TextField(max_length=1024)
    footer = models.CharField(max_length=60, blank=True)
    buttons = models.JSONField(default=list, blank=True)
    examples = models.JSONField(default=list, blank=True)
    rejection_reason = models.CharField(max_length=300, blank=True)
    # Where the status came from. Only 'meta' is a real approval.
    source = models.CharField(max_length=10, default="local")  # local, meta, sample
    meta_id = models.CharField(max_length=60, blank=True)
    waba_id = models.CharField(max_length=40, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["workspace", "name", "language"], name="template_name_language_unique")
        ]

    @property
    def variable_count(self) -> int:
        return max((int(n) for n in re.findall(r"\{\{(\d+)\}\}", self.body)), default=0)

    @property
    def unsupported(self) -> str:
        """Why this app cannot send the template, or an empty string."""
        if re.search(r"\{\{(?!\d+\}\})[^}]*\}\}", self.body):
            return "Templates with named variables are not supported yet."
        if "{{" in self.header_text or any("{{" in b.get("value", "") for b in self.buttons):
            return "Templates with variables in the header or buttons are not supported yet."
        return ""

    def render(self, values: list[str]) -> str:
        return re.sub(
            r"\{\{(\d+)\}\}", lambda m: values[int(m[1]) - 1] if int(m[1]) <= len(values) else m[0], self.body
        )


class Campaign(WorkspaceModel):
    class Status(models.TextChoices):
        SCHEDULED = "scheduled"
        RUNNING = "running"
        PAUSED = "paused"
        COMPLETED = "completed"
        CANCELLED = "cancelled"
        FAILED = "failed"

    name = models.CharField(max_length=120)
    description = models.CharField(max_length=300, blank=True)
    template = models.ForeignKey(Template, on_delete=models.PROTECT, related_name="campaigns")
    media = models.ForeignKey("crm.MediaFile", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    # {"type": "all"} | {"type": "tags", "tags": []} | {"type": "filter", "activeWithin", "addedWithin"} | {"type": "contacts", "ids": [], "picked": bool}
    # | {"type": "groups", "groups": []}
    audience = models.JSONField()
    variables = models.JSONField(default=list, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices)
    scheduled_at = models.DateTimeField(null=True, blank=True)
    timezone = models.CharField(max_length=60, default="UTC")
    recipient_count = models.PositiveIntegerField(default=0)
    started_at = models.DateTimeField(null=True, blank=True)
    finished_at = models.DateTimeField(null=True, blank=True)
    error = models.CharField(max_length=300, blank=True)
    created_by = models.ForeignKey(User, null=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        indexes = [models.Index(fields=["status", "scheduled_at"])]


class CampaignRecipient(BaseModel):
    class Status(models.TextChoices):
        PENDING = "pending"
        SENDING = "sending"
        DONE = "done"
        SKIPPED = "skipped"

    campaign = models.ForeignKey(Campaign, on_delete=models.CASCADE, related_name="recipients")
    contact = models.ForeignKey("crm.Contact", on_delete=models.CASCADE, related_name="+")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    claimed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["campaign", "contact"], name="recipient_once")]
        indexes = [models.Index(fields=["campaign", "status"])]


class WebhookEvent(BaseModel):
    """Stored before it is processed, so nothing is lost if a worker is down."""

    workspace = models.ForeignKey("core.Workspace", null=True, on_delete=models.CASCADE, related_name="+")
    field = models.CharField(max_length=60)
    summary = models.CharField(max_length=200, blank=True)
    waba_id = models.CharField(max_length=40, blank=True)
    payload = models.JSONField()
    processed_at = models.DateTimeField(null=True, blank=True)
    error = models.CharField(max_length=300, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["workspace", "-created_at"]), models.Index(fields=["processed_at", "created_at"])]


class ApiLog(WorkspaceModel):
    method = models.CharField(max_length=8)
    endpoint = models.CharField(max_length=200)
    status = models.PositiveSmallIntegerField(null=True)
    error = models.CharField(max_length=300, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["workspace", "-created_at"])]
