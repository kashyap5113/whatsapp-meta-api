import hashlib
import secrets
import uuid

from django.contrib.auth.models import AbstractBaseUser, BaseUserManager
from django.core.validators import RegexValidator
from django.db import models
from django.db.models.functions import Lower

PERMISSIONS = ["inbox", "contacts", "campaigns", "templates", "automations", "analytics", "team", "integrations"]


class Role(models.TextChoices):
    SUPER_ADMIN = "Super Admin"
    ADMIN = "Admin"
    CAMPAIGN_MANAGER = "Campaign Manager"
    SUPPORT_AGENT = "Support Agent"
    VIEWER = "Viewer"


def default_permissions():
    return {
        Role.SUPER_ADMIN.value: PERMISSIONS,
        Role.ADMIN.value: [p for p in PERMISSIONS if p != "integrations"],
        Role.CAMPAIGN_MANAGER.value: ["contacts", "campaigns", "templates", "analytics"],
        Role.SUPPORT_AGENT.value: ["inbox", "contacts"],
        Role.VIEWER.value: ["analytics"],
    }


def default_settings():
    return {
        "profile": {"category": "Other", "email": "", "website": "", "about": ""},
        "notifications": {"newMessage": True, "campaignDone": True, "templateStatus": True, "connection": True},
        "messages": {
            "timezone": "Asia/Kolkata",
            "opensAt": "09:00",
            "closesAt": "18:00",
            "openDays": [1, 2, 3, 4, 5],
            "currency": "INR",
            "rates": {"marketing": 0, "utility": 0, "authentication": 0},
            "optOutKeyword": "STOP",
        },
        "security": {"sessionTimeout": 480},
    }


class BaseModel(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        abstract = True


class Workspace(BaseModel):
    """One client business. Every other row belongs to exactly one workspace."""

    name = models.CharField(max_length=120)
    settings = models.JSONField(default=default_settings)
    permissions = models.JSONField(default=default_permissions)
    # Demo workspaces hold sample data and are labelled as such in the app.
    is_demo = models.BooleanField(default=False)

    def __str__(self):
        return self.name


class WorkspaceModel(BaseModel):
    workspace = models.ForeignKey(Workspace, on_delete=models.CASCADE, related_name="+")

    class Meta:
        abstract = True


class UserManager(BaseUserManager):
    def create_user(self, email, password=None, **extra):
        user = self.model(email=email.strip().lower(), **extra)
        user.set_password(password)
        user.save()
        return user

    def get_by_natural_key(self, login):
        # Usernames cannot contain @, so the two never clash.
        return self.get(email__iexact=login) if "@" in login else self.get(username=login.lower())


class User(AbstractBaseUser):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workspace = models.ForeignKey(Workspace, on_delete=models.CASCADE, related_name="users")
    email = models.EmailField(unique=True)
    username = models.CharField(max_length=40, unique=True, null=True, blank=True, validators=[RegexValidator(r"^[a-z0-9_.-]+\Z")])  # optional, lower case
    name = models.CharField(max_length=120)
    role = models.CharField(max_length=32, choices=Role.choices, default=Role.VIEWER)
    team = models.CharField(max_length=80, blank=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    USERNAME_FIELD = "email"
    objects = UserManager()

    class Meta:
        constraints = [models.UniqueConstraint(Lower("email"), name="user_email_ci")]

    @property
    def permissions(self) -> list[str]:
        if self.role == Role.SUPER_ADMIN:
            return PERMISSIONS
        return self.workspace.permissions.get(self.role, [])

    @property
    def status(self) -> str:
        if not self.is_active:
            return "inactive"
        return "active" if self.has_usable_password() else "invited"


class ApiKey(WorkspaceModel):
    name = models.CharField(max_length=80)
    prefix = models.CharField(max_length=12)
    key_hash = models.CharField(max_length=64, unique=True)
    last_used_at = models.DateTimeField(null=True, blank=True)

    @staticmethod
    def digest(raw: str) -> str:
        return hashlib.sha256(raw.encode()).hexdigest()

    @classmethod
    def issue(cls, workspace, name):
        """Returns (key, raw). The raw value is shown once and never stored."""
        raw = f"rk_{secrets.token_urlsafe(32)}"
        return cls.objects.create(workspace=workspace, name=name, prefix=raw[:10], key_hash=cls.digest(raw)), raw


class Activity(WorkspaceModel):
    type = models.CharField(max_length=20)
    title = models.CharField(max_length=200)
    href = models.CharField(max_length=200, default="/")

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["workspace", "-created_at"])]


class Notification(WorkspaceModel):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="notifications")
    title = models.CharField(max_length=200)
    href = models.CharField(max_length=200, default="/")
    read = models.BooleanField(default=False)

    class Meta:
        ordering = ["-created_at"]
