import hashlib
import hmac
import json
from datetime import timedelta

import httpx
import pytest
import respx
from django.db import connection
from django.utils import timezone
from rest_framework.test import APIClient

from core.models import ApiKey, Notification
from crm.models import Contact, Conversation, Group, MediaFile, Message
from whatsapp import tasks
from whatsapp.meta import MetaClient, MetaError, parse_template, template_components
from whatsapp.models import ApiLog, Campaign, Template, WebhookEvent, WhatsAppAccount

pytestmark = pytest.mark.django_db
G = "https://graph.facebook.com/v99.0"


@pytest.fixture
def meta():
    with respx.mock(assert_all_called=False) as mock:
        n = iter(range(1, 1000))
        mock.post(f"{G}/200/messages").mock(side_effect=lambda r: httpx.Response(200, json={"messages": [{"id": f"wamid.{next(n)}"}]}))
        yield mock


@pytest.fixture
def commit(django_capture_on_commit_callbacks):
    return lambda: django_capture_on_commit_callbacks(execute=True)


def hook(body, secret="app-secret"):
    raw = json.dumps(body).encode()
    return APIClient().generic("POST", "/api/webhooks/whatsapp", raw, content_type="application/json", HTTP_X_HUB_SIGNATURE_256="sha256=" + hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest())


def change(**value):
    return {"entry": [{"id": "100", "changes": [{"field": "messages", "value": {"metadata": {"phone_number_id": "200"}, **value}}]}]}


def incoming(text, id="in.1", sender="12025550100", at=None):
    return change(contacts=[{"wa_id": sender, "profile": {"name": "Jane"}}], messages=[{"id": id, "from": sender, "type": "text", "timestamp": str(int((at or timezone.now()).timestamp())), "text": {"body": text}}])


def status(state, id="wamid.1", **extra):
    return change(statuses=[{"id": id, "status": state, "timestamp": "1700000000", **extra}])


def open_window(conversation):
    Conversation.objects.filter(pk=conversation.pk).update(last_inbound_at=timezone.now())


# Webhook security


def test_webhook_verification():
    c = APIClient()
    url = "/api/webhooks/whatsapp?hub.mode=subscribe&hub.challenge=42&hub.verify_token="
    assert c.get(url + "verify-me").content == b"42"
    assert c.get(url + "wrong").status_code == 403


def test_webhook_rejects_bad_signatures(account, settings):
    assert hook(incoming("hi"), secret="wrong").status_code == 403
    settings.META_APP_SECRET = ""
    assert hook(incoming("hi"), secret="").status_code == 403, "an unset secret must not open the endpoint"
    assert not WebhookEvent.objects.exists()


def test_incoming_message_is_stored_once(account, ws, commit):
    for _ in range(2):
        with commit():
            assert hook(incoming("Hello")).status_code == 200
    c = Conversation.objects.get()
    assert (c.contact.name, c.contact.phone, c.unread, c.preview) == ("Jane", "+12025550100", 1, "Hello")
    assert Message.objects.count() == 1 and c.contact.opt_in == "no_record"


def test_unknown_number_goes_nowhere(ws, commit):
    with commit():
        assert hook(incoming("Hello")).status_code == 200
    assert not Message.objects.exists() and WebhookEvent.objects.get().workspace is None


def test_statuses_never_go_backwards(account, conversation, ws, commit):
    m = Message.objects.create(workspace=ws, conversation=conversation, direction="out", status="sent", wamid="wamid.1")
    for state, want in [("read", "read"), ("delivered", "read"), ("failed", "read")]:
        with commit():
            hook(status(state))
        m.refresh_from_db()
        assert m.status == want
    Message.objects.update(status="sent")
    for state, want in [("failed", "failed"), ("sent", "failed"), ("delivered", "delivered")]:
        with commit():
            hook(status(state, errors=[{"title": "Undeliverable"}]))
        m.refresh_from_db()
        assert m.status == want


def test_opt_out_keyword(account, contact, commit, meta):
    with commit():
        hook(incoming(" stop "))
    contact.refresh_from_db()
    assert contact.opt_in == "opted_out"


def test_template_status_comes_from_meta(account, template, api, commit):
    Template.objects.update(status="pending", meta_id="77")
    value = {"event": "REJECTED", "message_template_id": 77, "message_template_name": "hello", "reason": "SCAM"}
    with commit():
        hook({"entry": [{"id": "100", "changes": [{"field": "message_template_status_update", "value": value}]}]})
    template.refresh_from_db()
    assert (template.status, template.rejection_reason) == ("rejected", "SCAM")
    assert Notification.objects.filter(user=api.user).count() == 1


# Sending


def test_nothing_is_sent_without_an_account(api, conversation):
    open_window(conversation)
    r = api.post(f"/api/v1/conversations/{conversation.pk}/messages", {"text": "Hi"}, format="json")
    assert r.status_code == 409 and r.json()["code"] == "not_connected" and not Message.objects.exists()


def test_reply_needs_the_24_hour_window(api, account, conversation, meta, commit):
    url = f"/api/v1/conversations/{conversation.pk}/messages"
    assert api.post(url, {"text": "Hi"}, format="json").status_code == 409
    open_window(conversation)
    with commit():
        assert api.post(url, {"text": "Hi"}, format="json").status_code == 201
    m = Message.objects.get()
    assert (m.status, m.wamid) == ("sent", "wamid.1")
    call = meta.calls.last.request
    assert json.loads(call.content)["to"] == "12025550100" and call.headers["authorization"] == "Bearer secret-token"


def test_a_task_that_runs_twice_sends_once(account, conversation, ws, meta):
    m = Message.objects.create(workspace=ws, conversation=conversation, direction="out", text="x", status="queued")
    tasks.deliver_message(str(m.pk))
    tasks.deliver_message(str(m.pk))
    assert len(meta.calls) == 1


def test_a_timeout_is_not_retried(account, conversation, ws):
    from whatsapp.services import deliver

    m = Message.objects.create(workspace=ws, conversation=conversation, direction="out", text="x", status="queued")
    with respx.mock:
        respx.post(f"{G}/200/messages").mock(side_effect=httpx.ReadTimeout("slow"))
        assert deliver(str(m.pk)) is False
    m.refresh_from_db()
    assert m.status == "failed"
    Message.objects.update(status="queued")
    with respx.mock:
        respx.post(f"{G}/200/messages").respond(429, json={"error": {"message": "slow down", "code": 130429}})
        assert deliver(str(m.pk)) is True, "a rate limit is safe to retry"
    m.refresh_from_db()
    assert m.status == "queued"


def test_template_with_image(api, account, template, conversation, ws, meta, commit):
    from django.core.files.base import ContentFile

    image = MediaFile.objects.create(workspace=ws, name="a.png", kind="image", mime="image/png", size=3, file=ContentFile(b"abc", "a.png"))
    Template.objects.update(header_type="image")
    meta.post(f"{G}/200/media").respond(200, json={"id": "m1"})
    url = f"/api/v1/conversations/{conversation.pk}/messages"
    body = {"templateId": str(template.pk), "values": ["Jane", "two\nlines"]}
    assert "mediaId" in api.post(url, body, format="json").json()["fields"]
    with commit():
        r = api.post(url, {**body, "mediaId": str(image.pk)}, format="json")
    assert r.status_code == 201 and r.json()["text"] == "Hi Jane, two\nlines"
    sent = json.loads(meta.calls.last.request.content)["template"]["components"]
    assert sent[0]["parameters"][0]["image"] == {"id": "m1"} and sent[1]["parameters"][1]["text"] == "two lines"


def test_unapproved_templates_cannot_be_sent(api, account, template, conversation):
    url, body = f"/api/v1/conversations/{conversation.pk}/messages", {"templateId": str(template.pk), "values": ["a", "b"]}
    for fields in [{"status": "pending"}, {"status": "approved", "source": "sample"}]:
        Template.objects.update(**fields)
        assert api.post(url, body, format="json").status_code == 400


# Templates


def test_template_life_cycle(api, account):
    assert "name" in api.post("/api/v1/templates", {"name": "Bad Name", "category": "utility", "language": "en", "body": "x"}, format="json").json()["fields"]
    r = api.post("/api/v1/templates", {"name": "t1", "category": "utility", "language": "en", "body": "Hi {{1}}", "status": "approved", "source": "meta"}, format="json")
    t = r.json()
    assert (t["status"], t["source"]) == ("draft", "local"), "a client cannot approve its own template"
    url = f"/api/v1/templates/{t['id']}"
    assert "examples" in api.post(f"{url}/submit").json()["fields"]
    api.patch(url, {"examples": ["Jo"]}, format="json")
    with respx.mock:
        route = respx.post(f"{G}/100/message_templates").respond(200, json={"id": "9", "status": "PENDING"})
        assert api.post(f"{url}/submit").json()["status"] == "pending"
    assert json.loads(route.calls.last.request.content)["components"][0]["example"] == {"body_text": [["Jo"]]}
    assert api.patch(url, {"body": "x"}, format="json").status_code == 409
    Template.objects.update(status="approved")
    assert api.patch(url, {"body": "New"}, format="json").json()["status"] == "draft", "edits lose the approval"


def test_submit_reports_what_meta_said(api, account, template):
    Template.objects.update(status="draft")
    with respx.mock:
        respx.post(f"{G}/100/message_templates").respond(400, json={"error": {"message": "x", "error_user_msg": "Name is taken"}})
        r = api.post(f"/api/v1/templates/{template.pk}/submit")
    assert r.status_code == 502 and r.json()["message"] == "Name is taken" and Template.objects.get().status == "draft"
    assert ApiLog.objects.get().error == "Name is taken"


def test_sync_follows_pages_and_retires_deleted(api, account, template):
    Template.objects.update(waba_id="100")
    item = {"id": "5", "language": "en", "status": "APPROVED", "category": "MARKETING", "components": [{"type": "BODY", "text": "Yo"}]}
    with respx.mock:
        respx.get(f"{G}/100/message_templates").mock(side_effect=[
            httpx.Response(200, json={"data": [{**item, "name": "a"}], "paging": {"cursors": {"after": "x"}, "next": "..."}}),
            httpx.Response(200, json={"data": [{**item, "name": "b"}]}),
        ])
        assert api.post("/api/v1/templates/sync").json() == {"count": 2}
    assert dict(Template.objects.values_list("name", "status")) == {"a": "approved", "b": "approved", "hello": "draft"}


def test_template_round_trip(template):
    template.header_type, template.header_text, template.footer = "text", "Head", "Foot"
    template.buttons = [{"type": "url", "text": "Go", "value": "https://x.com"}, {"type": "phone", "text": "Call", "value": "+12025550100"}]
    got = parse_template({"id": "1", "name": "hello", "language": "en", "status": "APPROVED", "category": "MARKETING", "components": template_components(template)})
    assert all(got[k] == getattr(template, k) for k in ("header_text", "footer", "buttons", "body", "examples", "category"))


# Campaigns


def body(template, **extra):
    return {"name": "C", "template": str(template.pk), "audience": {"type": "all"}, "variables": [{"source": "first_name"}, {"source": "text", "value": "sale"}], **extra}


def test_campaign_only_reaches_people_who_agreed(api, account, template, contact, ws, meta, commit):
    for i, (opt, state) in enumerate([("no_record", "active"), ("opted_out", "active"), ("opted_in", "blocked"), ("opted_in", "active")]):
        Contact.objects.create(workspace=ws, name=f"P{i}", phone=f"+1202555020{i}", opt_in=opt, status=state)
    preview = api.post("/api/v1/campaigns/audience", {"type": "all"}, format="json").json()
    assert (preview["recipients"], preview["excluded"]) == (2, 3)
    assert [p["name"] for p in preview["people"]] == ["Jane Roe", "P3"] and preview["people"][1]["phone"] == "+12025550203"
    with commit():
        r = api.post("/api/v1/campaigns", body(template), format="json")
    assert r.status_code == 201, r.json()
    got = api.get(f"/api/v1/campaigns/{r.json()['id']}").json()
    assert (got["status"], got["recipientCount"], got["stats"]["sent"]) == ("completed", 2, 2)
    assert len(meta.calls) == 2 and set(Message.objects.values_list("text", flat=True)) == {"Hi Jane, sale", "Hi P3, sale"}


def test_campaign_validation(api, template, contact, account):
    past = (timezone.now() - timedelta(hours=1)).isoformat()
    for change, field in [({"scheduledAt": past}, "scheduledAt"), ({"variables": []}, "variables"), ({"timezone": "Mars"}, "timezone"), ({"audience": {"type": "tags", "tags": []}}, "audience"), ({"audience": {"type": "tags", "tags": ["none"]}}, "audience")]:
        r = api.post("/api/v1/campaigns", body(template, **change), format="json")
        assert r.status_code == 400 and field in r.json()["fields"], (change, r.json())


def test_campaign_without_account(api, template, contact):
    assert api.post("/api/v1/campaigns", body(template), format="json").status_code == 409
    soon = (timezone.now() + timedelta(hours=1)).isoformat()
    r = api.post("/api/v1/campaigns", body(template, scheduledAt=soon, timezone="Asia/Kolkata"), format="json")
    assert r.status_code == 201 and r.json()["status"] == "scheduled"
    Campaign.objects.update(scheduled_at=timezone.now())
    tasks.launch_due_campaigns()
    c = Campaign.objects.get()
    assert c.status == "failed" and "No WhatsApp account" in c.error


def test_schedule_pause_resume_cancel(api, account, template, contact, ws, meta, commit):
    soon = (timezone.now() + timedelta(hours=1)).isoformat()
    pk = api.post("/api/v1/campaigns", body(template, scheduledAt=soon), format="json").json()["id"]
    url = f"/api/v1/campaigns/{pk}"
    tasks.launch_due_campaigns()
    assert Campaign.objects.get().status == "scheduled", "not due yet"
    later = (timezone.now() + timedelta(hours=5)).isoformat()
    r = api.patch(url, {"scheduledAt": later, "name": "ignored"}, format="json")
    assert r.status_code == 200 and r.json()["name"] == "C"
    assert api.post(f"{url}/pause").json()["status"] == "paused"
    assert api.post(f"{url}/resume").json()["status"] == "scheduled"
    assert api.delete(url).status_code == 409
    # Paused half way: nobody who already got it gets it again.
    from whatsapp.models import CampaignRecipient

    second = Contact.objects.create(workspace=ws, name="Two", phone="+12025550199", opt_in="opted_in")
    Campaign.objects.update(status="paused", started_at=timezone.now())
    CampaignRecipient.objects.create(campaign_id=pk, contact=contact, status="done")
    pending = CampaignRecipient.objects.create(campaign_id=pk, contact=second)
    tasks.send_recipient(str(pending.pk))
    assert not Message.objects.exists()
    with commit():
        api.post(f"{url}/resume")
    assert Message.objects.count() == 1 and Campaign.objects.get().status == "completed"
    assert api.post(f"{url}/cancel").status_code == 409


def test_consent_withdrawn_after_launch(account, template, contact, ws, meta):
    from whatsapp.models import CampaignRecipient

    c = Campaign.objects.create(workspace=ws, name="c", template=template, audience={"type": "all"}, variables=[], status="running", started_at=timezone.now())
    r = CampaignRecipient.objects.create(campaign=c, contact=contact)
    Contact.objects.update(opt_in="opted_out")
    tasks.send_recipient(str(r.pk))
    c.refresh_from_db()
    assert not meta.calls and c.status == "completed"


def test_requeue_stuck_never_resends_an_unknown_outcome(account, conversation, ws, meta):
    old = timezone.now() - timedelta(hours=1)
    kw = {"workspace": ws, "conversation": conversation, "direction": "out", "text": "x"}
    sending = Message.objects.create(status="sending", status_at=old, **kw)
    queued = Message.objects.create(status="queued", **kw)
    Message.objects.update(created_at=old)
    tasks.requeue_stuck()
    sending.refresh_from_db(), queued.refresh_from_db()
    assert (sending.status, queued.status, len(meta.calls)) == ("failed", "sent", 1)


# Onboarding


def signup(api, waba="100", phone="200", owned="200"):
    with respx.mock(assert_all_called=False) as mock:
        mock.post(f"{G}/oauth/access_token").respond(200, json={"access_token": "new-token"})
        mock.get(f"{G}/{waba}/phone_numbers").respond(200, json={"data": [{"id": owned, "display_phone_number": "+1 202", "verified_name": "Acme", "quality_rating": "GREEN"}]})
        mock.post(f"{G}/{waba}/subscribed_apps").respond(200, json={"success": True})
        reg = mock.post(f"{G}/{phone}/register").respond(200, json={"success": True})
        mock.get(f"{G}/{waba}").respond(200, json={"name": "Acme Ltd"})
        mock.get(f"{G}/{phone}").respond(200, json={"messaging_limit_tier": "TIER_1K"})
        mock.get(f"{G}/{waba}/message_templates").respond(200, json={"data": []})
        return api.post("/api/v1/accounts/signup", {"code": "c", "wabaId": waba, "phoneNumberId": phone}, format="json"), reg


def test_signup_connects_and_hides_the_token(api, ws):
    r, reg = signup(api)
    assert r.status_code == 201 and r.json()["quality"] == "high" and r.json()["messagingLimit"] == "1K customers per 24 hours"
    assert "new-token" not in json.dumps(r.json()) + json.dumps(api.get("/api/v1/accounts").json())
    a = WhatsAppAccount.objects.get()
    assert a.token == "new-token" and "new-token" not in a.token_encrypted
    assert len(json.loads(reg.calls.last.request.content)["pin"]) == 6
    with connection.cursor() as cur:
        cur.execute("select string_agg(t::text, '') from whatsapp_apilog t")
        assert "new-token" not in cur.fetchone()[0]


def test_expired_sign_in_is_shown(api, account):
    with respx.mock:
        route = respx.get(f"{G}/100/phone_numbers").respond(401, json={"error": {"message": "Session expired", "code": 190}})
        assert api.post(f"/api/v1/accounts/{account.pk}/check").status_code == 502
        assert "expired" in api.get("/api/v1/accounts").json()[0]["error"]
        assert Notification.objects.count() == 1
        route.respond(200, json={"data": [{"id": "200", "quality_rating": "YELLOW"}]})
        respx.get(f"{G}/200").respond(200, json={})
        r = api.post(f"/api/v1/accounts/{account.pk}/check").json()
    assert (r["error"], r["quality"]) == ("", "medium")


def test_signup_checks_ownership(api, account, other, login):
    r, _ = signup(login(ws := other), phone="300", owned="999")
    assert r.status_code == 400
    r, _ = signup(login(ws, name="Bo"))
    assert r.status_code == 409 and WhatsAppAccount.objects.count() == 1


def test_graph_version_is_required(settings):
    settings.META_GRAPH_VERSION = ""
    with pytest.raises(MetaError):
        MetaClient("x")


# External API


def test_external_api(account, template, contact, ws, other, meta, commit, api):
    _, raw = ApiKey.issue(ws, "ERP")
    c = APIClient(HTTP_AUTHORIZATION=f"Bearer {raw}")
    send = {"to": "+1 202 555 0100", "template": "hello", "language": "en", "values": ["Jane", "x"]}
    with commit():
        r = c.post("/api/v1/external/messages", send, format="json")
    assert r.status_code == 202 and c.get(f"/api/v1/external/messages/{r.json()['id']}").json()["status"] == "sent"
    assert c.post("/api/v1/external/messages", {**send, "to": "+12025550177"}, format="json").status_code == 409, "no consent on record"
    new = c.post("/api/v1/external/contacts", {"phone": "+12025550188", "name": "N", "opt_in": True, "tags": ["ERP"]}, format="json")
    assert new.status_code == 201
    Contact.objects.filter(pk=contact.pk).update(opt_in="opted_out")
    c.post("/api/v1/external/contacts", {"phone": contact.phone, "name": "J", "opt_in": True}, format="json")
    contact.refresh_from_db()
    assert contact.opt_in == "opted_out"
    assert c.get("/api/v1/contacts").status_code in (401, 403), "keys only open the external API"
    assert APIClient(HTTP_AUTHORIZATION="Bearer rk_nope").post("/api/v1/external/messages", send, format="json").status_code == 401
    assert api.post("/api/v1/external/messages", send, format="json").status_code == 401


# Connecting your own number with a token


def connect(api, status="CONNECTED", **extra):
    with respx.mock(assert_all_called=False) as mock:
        mock.get(f"{G}/100/phone_numbers").respond(200, json={"data": [{"id": "200", "display_phone_number": "+1 202", "verified_name": "Acme", "quality_rating": "GREEN"}]})
        sub = mock.post(f"{G}/100/subscribed_apps").respond(200, json={"success": True})
        reg = mock.post(f"{G}/200/register").respond(200, json={"success": True})
        mock.get(f"{G}/200", params={"fields": "status"}).respond(200, json={"status": status})
        mock.get(f"{G}/200", params={"fields": "messaging_limit_tier"}).respond(200, json={})
        mock.get(f"{G}/100").respond(200, json={"name": "Acme Ltd"})
        mock.get(f"{G}/100/message_templates").respond(200, json={"data": []})
        return api.post("/api/v1/accounts/token", {"wabaId": "100", "phoneNumberId": "200", "token": "own-token", **extra}, format="json"), sub, reg


def test_connect_with_own_token(api, ws):
    r, sub, reg = connect(api)
    assert r.status_code == 201 and "own-token" not in r.content.decode()
    assert WhatsAppAccount.objects.get().token == "own-token"
    assert sub.called and not reg.called, "a working number keeps its PIN"
    assert connect(api)[0].status_code == 201 and WhatsAppAccount.objects.count() == 1


def test_new_number_is_registered_with_the_given_pin(api):
    _, _, reg = connect(api, status="PENDING", pin="123456")
    assert json.loads(reg.calls.last.request.content)["pin"] == "123456"


def test_bad_token_is_not_saved(api, login, ws):
    with respx.mock:
        respx.get(f"{G}/100/phone_numbers").respond(401, json={"error": {"message": "Invalid OAuth access token", "code": 190}})
        r = api.post("/api/v1/accounts/token", {"wabaId": "100", "phoneNumberId": "200", "token": "bad"}, format="json")
    assert r.status_code == 502 and "Invalid OAuth" in r.json()["message"] and not WhatsAppAccount.objects.exists()
    assert connect(api, phoneNumberId="999")[0].status_code == 400
    assert connect(login(ws, "Viewer"))[0].status_code == 403


def test_campaign_to_groups_and_results(api, account, template, contact, ws, other, meta, commit):
    second = Contact.objects.create(workspace=ws, name="Al", phone="+12025550101", opt_in="opted_in")
    Contact.objects.create(workspace=ws, name="Not in it", phone="+12025550102", opt_in="opted_in")
    a, b = Group.objects.create(workspace=ws, name="A"), Group.objects.create(workspace=ws, name="B")
    a.contacts.set([contact, second])
    b.contacts.set([contact])
    foreign = Group.objects.create(workspace=other, name="F")
    foreign.contacts.set([contact])
    audience = {"type": "groups", "groups": [str(a.pk), str(b.pk)]}
    count = lambda v: api.post("/api/v1/campaigns/audience", v, format="json").json()["recipients"]  # noqa: E731
    assert count(audience) == 2 and count({"type": "groups", "groups": [str(foreign.pk)]}) == 0
    assert count({"type": "contacts", "ids": [str(second.pk)], "picked": True}) == 1
    assert api.post("/api/v1/campaigns/audience", {"type": "groups", "groups": []}, format="json").status_code == 400

    # A group cannot disappear under a campaign that still needs it.
    later = (timezone.now() + timedelta(days=1)).isoformat()
    waiting = api.post("/api/v1/campaigns", body(template, audience=audience, scheduledAt=later), format="json").json()
    assert waiting["audience"]["groups"] == audience["groups"]
    assert api.delete(f"/api/v1/groups/{b.pk}").status_code == 409
    api.post(f"/api/v1/campaigns/{waiting['id']}/cancel")
    assert api.delete(f"/api/v1/groups/{b.pk}").status_code == 204

    with commit():
        pk = api.post("/api/v1/campaigns", body(template, audience={"type": "groups", "groups": [str(a.pk)]}), format="json").json()["id"]
    read = Message.objects.get(campaign=pk, conversation__contact=contact)
    failed = Message.objects.get(campaign=pk, conversation__contact=second)
    with commit():
        hook(status("read", id=read.wamid))
        hook(status("failed", id=failed.wamid, errors=[{"title": "Undeliverable"}]))
        hook(incoming("ok", at=timezone.now() + timedelta(seconds=5)))
    url = f"/api/v1/campaigns/{pk}"
    got = api.get(url).json()
    assert got["stats"] == {"sent": 2, "delivered": 1, "read": 1, "failed": 1} and got["results"] == {"replied": 1, "waiting": 0, "skipped": 0}
    rows = api.get(f"{url}/recipients").json()
    assert [(r["name"], r["status"], r["replied"], r["error"]) for r in rows["results"]] == [("Al", "failed", False, "Undeliverable"), ("Jane Roe", "read", True, "")]
    for query, n in [("status=read", 1), ("status=delivered", 1), ("status=sent", 0), ("status=replied", 1), ("status=failed", 1), ("q=al", 1), ("q=0100", 1)]:
        assert api.get(f"{url}/recipients?{query}").json()["count"] == n, query


def test_campaign_recipients_are_private(login, other, ws, template):
    c = Campaign.objects.create(workspace=ws, name="C", template=template, audience={"type": "all"}, status="completed")
    assert login(other).get(f"/api/v1/campaigns/{c.pk}/recipients").status_code == 404
