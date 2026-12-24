from datetime import datetime
from zoneinfo import ZoneInfo

from django.db.models import F

from core.models import User
from core.realtime import broadcast
from crm.models import Contact, Conversation
from whatsapp.services import queue_message

from .models import Automation

# Specific triggers win over general ones.
PRIORITY = ["keyword", "faq", "welcome", "business_hours", "fallback"]
MAX_STEPS = 30


def trigger_of(automation) -> dict:
    return next(n for n in automation.nodes if n["type"] == "trigger")


def matches(data: dict, text: str, first: bool) -> bool:
    kind = data["kind"]
    if kind in {"keyword", "faq"}:
        said = text.strip().lower()
        words = [k.lower() for k in data["keywords"]]
        return said in words if data["match"] == "exact" else any(w in said for w in words)
    return first if kind == "welcome" else True


def in_business_hours(workspace, now: datetime | None = None) -> bool:
    s = workspace.settings["messages"]
    local = (now or datetime.now(ZoneInfo("UTC"))).astimezone(ZoneInfo(s["timezone"]))
    day = (local.weekday() + 1) % 7  # Sunday is 0
    return day in s["openDays"] and s["opensAt"] <= local.strftime("%H:%M") < s["closesAt"]


def check(data: dict, conversation) -> bool:
    kind = data["kind"]
    if kind == "in_hours":
        return in_business_hours(conversation.workspace)
    if kind == "out_of_hours":
        return not in_business_hours(conversation.workspace)
    return data["value"].lower() in {t.lower() for t in conversation.contact.tags}


def act(data: dict, conversation) -> None:
    kind, value = data["kind"], data["value"]
    if kind == "reply":
        queue_message(conversation, text=value)
    elif kind == "tag":
        contact = conversation.contact
        if value not in contact.tags:
            contact.tags = [*contact.tags, value]
            Contact.objects.filter(pk=contact.pk).update(tags=contact.tags)
            broadcast(conversation.workspace_id, "contacts")
    elif kind == "assign":
        user = User.objects.filter(pk=value, workspace=conversation.workspace, is_active=True).first()
        if user:
            Conversation.objects.filter(pk=conversation.pk).update(assigned_to=user)


def run_flow(automation, conversation) -> bool:
    """Walks the flow from its trigger. Returns True if any action ran."""
    nodes = {n["id"]: n for n in automation.nodes}
    queue, seen, acted = [trigger_of(automation)["id"]], set(), False
    while queue and len(seen) < MAX_STEPS:
        node_id = queue.pop(0)
        if node_id in seen:
            continue
        seen.add(node_id)
        node, branch = nodes[node_id], None
        if node["type"] == "condition":
            branch = "yes" if check(node["data"], conversation) else "no"
        elif node["type"] == "action":
            act(node["data"], conversation)
            acted = True
        queue += [e["target"] for e in automation.edges if e["source"] == node_id and (branch is None or e.get("sourceHandle") == branch)]
    return acted


def run_automations(conversation, text: str, first: bool) -> Automation | None:
    """At most one flow answers each message."""
    flows = Automation.objects.filter(workspace=conversation.workspace, active=True)
    for flow in sorted(flows, key=lambda a: PRIORITY.index(trigger_of(a)["data"]["kind"])):
        if matches(trigger_of(flow)["data"], text, first) and run_flow(flow, conversation):
            Automation.objects.filter(pk=flow.pk).update(runs=F("runs") + 1)
            return flow
    return None
