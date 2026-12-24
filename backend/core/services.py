from .models import Activity, Notification, User
from .realtime import broadcast


def log_activity(workspace, type_: str, title: str, href: str = "/") -> None:
    Activity.objects.create(workspace=workspace, type=type_, title=title[:200], href=href)
    broadcast(workspace.pk, "activity")


def notify(workspace, setting: str, title: str, href: str = "/", permission: str | None = None, only: User | None = None):
    """Notifies members who can act on it, if this kind of notification is on."""
    if not workspace.settings.get("notifications", {}).get(setting, True):
        return
    users = [only] if only else User.objects.filter(workspace=workspace, is_active=True).select_related("workspace")
    Notification.objects.bulk_create(
        Notification(workspace=workspace, user=u, title=title[:200], href=href)
        for u in users
        if permission is None or permission in u.permissions
    )
    broadcast(workspace.pk, "notifications")
