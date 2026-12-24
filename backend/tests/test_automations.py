from datetime import UTC, datetime

import pytest

from automations.engine import in_business_hours, run_automations
from automations.models import Automation
from crm.models import Message

pytestmark = pytest.mark.django_db


def node(id, type, **data):
    return {"id": id, "type": type, "position": {"x": 0, "y": 0}, "data": data}


def edge(a, b, handle=None):
    return {"id": f"{a}-{b}", "source": a, "target": b, "sourceHandle": handle}


def flow(trigger, reply, **kw):
    return {"name": reply, "nodes": [node("t", "trigger", **trigger), node("a", "action", kind="reply", value=reply)], "edges": [edge("t", "a")], **kw}


def test_flows_are_checked(api):
    post = lambda **d: api.post("/api/v1/automations", {"name": "x", "nodes": [], "edges": [], **d}, format="json").status_code  # noqa: E731
    good = flow({"kind": "welcome"}, "Hi")
    assert post(**good) == 201
    assert post(**{**good, "edges": []}) == 400, "nothing is connected"
    assert post(**{**good, "nodes": good["nodes"][1:], "edges": []}) == 400, "no trigger"
    assert post(**{**good, "nodes": [*good["nodes"], node("z", "action", kind="reply", value="lost")]}) == 400, "a loose step"
    assert post(**flow({"kind": "keyword", "keywords": []}, "Hi")) == 400
    assert post(nodes=[node("t", "trigger", kind="welcome"), node("a", "action", kind="assign", value="not-a-user")], edges=[edge("t", "a")]) == 400
    c = [node("t", "trigger", kind="welcome"), node("c", "condition", kind="in_hours"), node("a", "action", kind="reply", value="x")]
    assert post(nodes=c, edges=[edge("t", "c"), edge("c", "a")]) == 400, "a condition needs yes or no"
    assert post(nodes=c, edges=[edge("t", "c"), edge("c", "a", "no")]) == 201


def test_the_most_specific_flow_answers_once(ws, conversation):
    for f in [flow({"kind": "fallback"}, "Fallback"), flow({"kind": "keyword", "keywords": ["PRICE"], "match": "exact"}, "Prices"), flow({"kind": "keyword", "keywords": ["price"], "match": "contains"}, "Off", active=False)]:
        Automation.objects.create(workspace=ws, **{"active": True, **f})
    run_automations(conversation, "price", first=True)
    run_automations(conversation, "what price", first=False)
    assert list(Message.objects.order_by("created_at").values_list("text", flat=True)) == ["Prices", "Fallback"]
    assert Automation.objects.get(name="Prices").runs == 1


def test_branches_and_loops(ws, conversation, contact):
    nodes = [node("t", "trigger", kind="welcome"), node("c", "condition", kind="has_tag", value="vip"), node("y", "action", kind="tag", value="Seen"), node("n", "action", kind="reply", value="No")]
    Automation.objects.create(workspace=ws, name="b", active=True, nodes=nodes, edges=[edge("t", "c"), edge("c", "y", "yes"), edge("c", "n", "no"), edge("y", "c")])
    run_automations(conversation, "hey", first=True)
    contact.refresh_from_db()
    assert contact.tags == ["VIP", "Seen"] and not Message.objects.exists()


def test_business_hours_use_the_workspace_timezone(ws):
    # 04:00 UTC is 09:30 in Kolkata. 24 December 2026 is a Thursday.
    assert in_business_hours(ws, datetime(2026, 12, 24, 4, 0, tzinfo=UTC))
    assert not in_business_hours(ws, datetime(2026, 12, 24, 13, 0, tzinfo=UTC))
    assert not in_business_hours(ws, datetime(2026, 12, 27, 6, 0, tzinfo=UTC)), "Sunday"
