from collections import defaultdict
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from django.db.models import Count, F, Q
from django.db.models.functions import TruncDate
from rest_framework.exceptions import ValidationError

from automations.models import Automation
from crm.models import Contact, Message

from .models import Campaign, Template

OUT = Q(direction="out") & ~Q(status__in=["queued", "sending"])
COUNTS = {
    "sent": Count("pk"),
    "delivered": Count("pk", filter=Q(status__in=["delivered", "read"])),
    "read": Count("pk", filter=Q(status="read")),
    "failed": Count("pk", filter=Q(status="failed")),
}
ZERO = dict.fromkeys(COUNTS, 0)


def zone(workspace) -> ZoneInfo:
    return ZoneInfo(workspace.settings["messages"]["timezone"])


def bounds(start: date, end: date, tz):
    return datetime.combine(start, time.min, tz), datetime.combine(end + timedelta(days=1), time.min, tz)


def totals(workspace, start, end) -> dict:
    a, b = bounds(start, end, zone(workspace))
    return Message.objects.filter(OUT, workspace=workspace, created_at__gte=a, created_at__lt=b).aggregate(**COUNTS)


def report(workspace, start: date, end: date, campaign=None) -> dict:
    if not start <= end or (end - start).days > 366:
        raise ValidationError({"from": "Choose a range of up to one year."})
    tz = zone(workspace)
    a, b = bounds(start, end, tz)
    scope = Message.objects.filter(workspace=workspace, created_at__gte=a, created_at__lt=b)
    out = scope.filter(OUT)
    if campaign:
        out = out.filter(campaign=campaign)
    days = {r["day"]: r for r in out.annotate(day=TruncDate("created_at", tzinfo=tz)).values("day").annotate(**COUNTS)}
    span = [start + timedelta(days=i) for i in range((end - start).days + 1)]
    daily = [{"date": d.isoformat(), **{k: days.get(d, ZERO)[k] for k in ZERO}} for d in span]

    campaigns = [
        {"id": str(r["campaign"]), "name": r["name"], **{k: r[k] for k in ZERO}}
        for r in out.exclude(campaign=None).values("campaign", name=F("campaign__name")).annotate(**COUNTS).order_by("-sent")
    ]
    names = {str(pk): name for pk, name in Template.objects.filter(workspace=workspace).values_list("pk", "name")}
    by_template: dict = defaultdict(lambda: dict(ZERO))
    for r in out.exclude(template=None).values("template__template_id").annotate(**COUNTS):
        for k in ZERO:
            by_template[r["template__template_id"]][k] += r[k]

    contacts = Contact.objects.filter(workspace=workspace)
    total = contacts.filter(created_at__lt=a).count()
    added = {r["day"]: r["n"] for r in contacts.filter(created_at__gte=a, created_at__lt=b).annotate(day=TruncDate("created_at", tzinfo=tz)).values("day").annotate(n=Count("pk"))}
    growth = []
    for d in span:
        total += added.get(d, 0)
        growth.append({"date": d.isoformat(), "contacts": total})
    return {
        "totals": {k: sum(d[k] for d in daily) for k in ZERO},
        "received": 0 if campaign else scope.filter(direction="in").count(),
        "daily": daily,
        "campaigns": campaigns,
        "templates": sorted(({"id": k, "name": names.get(k, "Deleted template"), **v} for k, v in by_template.items()), key=lambda r: -r["sent"]),
        "growth": growth,
    }


def overview(workspace) -> dict:
    today = datetime.now(zone(workspace)).date()
    contacts = Contact.objects.filter(workspace=workspace)
    start, _ = bounds(today - timedelta(days=30), today, zone(workspace))
    active = Campaign.objects.filter(workspace=workspace, status__in=["running", "scheduled"])
    first = today - timedelta(days=29)
    now = report(workspace, first, today)
    tz = zone(workspace)
    a, b = bounds(first, today, tz)
    incoming = Message.objects.filter(workspace=workspace, direction="in", created_at__gte=a, created_at__lt=b)
    received = {r["day"].isoformat(): r["n"] for r in incoming.annotate(day=TruncDate("created_at", tzinfo=tz)).values("day").annotate(n=Count("pk"))}
    week, _ = bounds(today - timedelta(days=6), today, tz)
    campaigns = Campaign.objects.filter(workspace=workspace)
    return {
        "contacts": {"now": contacts.count(), "before": contacts.filter(created_at__lt=start).count(), "week": contacts.filter(created_at__gte=week).count()},
        "totals": now["totals"],
        "previous": totals(workspace, today - timedelta(days=59), today - timedelta(days=30)),
        "daily": [{**d, "received": received.get(d["date"], 0)} for d in now["daily"]],
        "growth": now["growth"],
        "campaigns": campaigns.count(),
        "bots": Automation.objects.filter(workspace=workspace, active=True).count(),
        "active": {"running": active.filter(status="running").count(), "scheduled": active.filter(status="scheduled").count()},
    }
