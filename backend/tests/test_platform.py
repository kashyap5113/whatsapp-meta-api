"""Billing, live updates, reports and the demo data."""

import hashlib
import hmac
import json
from datetime import timedelta

import pytest
import respx
from channels.testing import WebsocketCommunicator
from django.core.management import call_command
from django.utils import timezone
from rest_framework.test import APIClient

from billing.models import Subscription
from crm.models import Message

pytestmark = pytest.mark.django_db
R = "https://api.razorpay.com/v1"


def sign(secret, data):
    return hmac.new(secret.encode(), data, hashlib.sha256).hexdigest()


def test_billing(api, ws, login):
    with respx.mock:
        respx.get(f"{R}/plans/plan_1").respond(200, json={"id": "plan_1", "period": "monthly", "interval": 1, "item": {"name": "Pro", "amount": 199900, "currency": "INR"}})
        make = respx.post(f"{R}/subscriptions").respond(200, json={"id": "sub_1", "status": "created"})
        read = respx.get(f"{R}/subscriptions/sub_1").respond(200, json={"id": "sub_1", "status": "active", "current_end": 1800000000})
        respx.post(f"{R}/subscriptions/sub_1/cancel").respond(200, json={"id": "sub_1", "status": "active"})
        assert api.get("/api/v1/billing").json()["plans"][0]["amount"] == 1999
        assert login(ws, "Admin").post("/api/v1/billing", {"planId": "plan_1"}, format="json").status_code == 403
        assert api.post("/api/v1/billing", {"planId": "plan_1"}, format="json").json()["subscriptionId"] == "sub_1"
        assert json.loads(make.calls.last.request.content)["notes"] == {"workspace": str(ws.pk)}
        pay = {"razorpay_payment_id": "pay_1", "razorpay_signature": "forged"}
        assert api.post("/api/v1/billing/verify", pay, format="json").status_code == 400 and Subscription.objects.get().status == "created"
        pay["razorpay_signature"] = sign("rzp-secret", b"pay_1|sub_1")
        assert api.post("/api/v1/billing/verify", pay, format="json").json()["status"] == "active"
        assert api.post("/api/v1/billing", {"planId": "plan_1"}, format="json").status_code == 409
        assert api.delete("/api/v1/billing").status_code == 204
        read.respond(200, json={"id": "sub_1", "status": "cancelled"})
        raw = json.dumps({"payload": {"subscription": {"entity": {"id": "sub_1", "status": "active"}}}}).encode()
        for secret, code in [("wrong", 403), ("rzp-hook", 200)]:
            assert APIClient().generic("POST", "/api/webhooks/razorpay", raw, content_type="application/json", HTTP_X_RAZORPAY_SIGNATURE=sign(secret, raw)).status_code == code
        assert Subscription.objects.get().status == "cancelled", "a stale event cannot reactivate it"
    assert APIClient().post("/api/webhooks/razorpay", b"{}", content_type="application/json").status_code == 403


def test_analytics_add_up(api, ws, conversation, template):
    tz_edge = timezone.now() - timedelta(days=2)
    for state in ["sent", "delivered", "read", "read", "failed", "queued"]:
        m = Message.objects.create(workspace=ws, conversation=conversation, direction="out", status=state, template={"template_id": str(template.pk), "values": []})
        Message.objects.filter(pk=m.pk).update(created_at=tz_edge)
    today = timezone.now().date()
    r = api.get(f"/api/v1/analytics?from={today - timedelta(days=6)}&to={today + timedelta(days=1)}").json()
    assert r["totals"] == {"sent": 5, "delivered": 3, "read": 2, "failed": 1}
    assert sum(d["sent"] for d in r["daily"]) == 5 and len(r["daily"]) == 8
    assert r["templates"][0]["name"] == "hello" and r["growth"][-1]["contacts"] == 1
    assert api.get("/api/v1/analytics?from=x&to=y").status_code == 400
    Message.objects.create(workspace=ws, conversation=conversation, direction="in", type="text", text="ok")
    o = api.get("/api/v1/overview").json()
    assert o["totals"]["sent"] == 5 and sum(d["sent"] for d in o["daily"]) == 5 and sum(d["received"] for d in o["daily"]) == 1
    assert (o["contacts"]["week"], o["campaigns"], o["bots"]) == (1, 0, 0)


def test_demo_data(login):
    call_command("seed_demo", email="d@example.com", password="pw", stdout=open("nul" if __import__("os").name == "nt" else "/dev/null", "w"))
    from core.models import User
    from whatsapp.models import Template, WhatsAppAccount

    c = APIClient()
    c.force_login(User.objects.get(email="d@example.com"))
    assert c.get("/api/v1/auth/session").json()["workspace"]["isDemo"]
    assert not WhatsAppAccount.objects.exists() and set(Template.objects.values_list("source", flat=True)) == {"sample"}
    for path in ["overview", "contacts", "contacts/summary", "conversations", "campaigns", "templates", "automations", "team", "media", "activity", "notifications", "api-keys", "accounts", "webhook-logs", "api-logs"]:
        assert c.get(f"/api/v1/{path}").status_code == 200, path
    # The seeded flows must pass the same checks as ones people build.
    for a in c.get("/api/v1/automations").json():
        r = c.patch(f"/api/v1/automations/{a['id']}", {"nodes": a["nodes"], "edges": a["edges"]}, format="json")
        assert r.status_code == 200, r.json()


@pytest.mark.django_db(transaction=True)
async def test_live_updates_stay_in_their_workspace():
    from asgiref.sync import sync_to_async
    from channels.db import database_sync_to_async
    from django.contrib.auth.models import AnonymousUser

    from core.models import User, Workspace
    from core.realtime import WorkspaceConsumer, broadcast

    async def connect(user):
        c = WebsocketCommunicator(WorkspaceConsumer.as_asgi(), "/ws/")
        c.scope["user"] = user
        return c, (await c.connect())[0]

    def make(name):
        ws = Workspace.objects.create(name=name)
        return ws, User.objects.create_user(f"{name}@x.com", "pw", name=name, workspace=ws, role="Admin")

    (a, ua), (_, ub) = await database_sync_to_async(lambda: (make("a"), make("b")))()
    one, ok = await connect(ua)
    two, _ = await connect(ub)
    assert ok and not (await connect(AnonymousUser()))[1]
    await sync_to_async(broadcast)(a.pk, "messages", conversation="c1")
    assert await one.receive_json_from() == {"topics": ["messages"], "conversation": "c1"}
    assert await two.receive_nothing()
    await one.disconnect()
    await two.disconnect()
