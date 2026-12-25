import re

import pytest
from django.core import mail
from rest_framework.test import APIClient

from core.models import ApiKey, User
from core.permissions import HasWorkspacePermission
from crm.models import Contact, Conversation, MediaFile
from whatsapp.models import Campaign, Template

pytestmark = pytest.mark.django_db
PW = "correct-horse-battery"


def test_login_needs_csrf_and_right_password(ws):
    User.objects.create_user("a@x.com", PW, name="A", workspace=ws)
    c = APIClient(enforce_csrf_checks=True)
    assert c.post("/api/v1/auth/login", {"login": "a@x.com", "password": PW}, format="json").status_code == 403
    assert c.get("/api/v1/auth/session").json()["user"] is None
    head = {"HTTP_X_CSRFTOKEN": c.cookies["csrftoken"].value}
    bad = c.post("/api/v1/auth/login", {"login": "a@x.com", "password": "nope"}, format="json", **head)
    assert bad.status_code == 400 and "password" in bad.json()["fields"]
    ok = c.post("/api/v1/auth/login", {"login": "A@X.com", "password": PW}, format="json", **head)
    assert ok.status_code == 200 and ok.cookies["sessionid"]["httponly"]
    assert c.get("/api/v1/auth/session").json()["user"]["email"] == "a@x.com"


def test_login_with_username(ws):
    User.objects.create_user("a@x.com", PW, name="A", workspace=ws, username="ann")
    User.objects.create_user("b@x.com", PW, name="B", workspace=ws)

    def sign_in(name, password=PW):
        return APIClient().post("/api/v1/auth/login", {"login": name, "password": password}, format="json")

    assert sign_in("Ann").json()["user"]["email"] == "a@x.com"
    assert sign_in("a@x.com").status_code == 200
    assert [sign_in("ann", "nope").status_code, sign_in("nobody").status_code] == [400, 400]


def test_login_is_rate_limited(ws):
    codes = [APIClient().post("/api/v1/auth/login", {"login": "a@x.com", "password": "x"}, format="json").status_code for _ in range(12)]
    assert codes[-1] == 429


def test_register_makes_an_isolated_workspace(db):
    r = APIClient().post("/api/v1/auth/register", {"name": "Z", "email": "z@x.com", "password": PW, "businessName": "Zed"}, format="json")
    assert r.status_code == 201 and r.json()["user"]["role"] == "Super Admin" and not r.json()["workspace"]["isDemo"]
    weak = APIClient().post("/api/v1/auth/register", {"name": "Y", "email": "y@x.com", "password": "password12", "businessName": "Y"}, format="json")
    assert "password" in weak.json()["fields"]


def test_invite_then_set_password(api):
    r = api.post("/api/v1/team", {"name": "Bo", "email": "bo@x.com", "role": "Support Agent"}, format="json")
    assert r.status_code == 201 and r.json()["status"] == "invited"
    uid, token = re.search(r"uid=(\S+)&token=(\S+)", mail.outbox[0].body).groups()
    c, body = APIClient(), {"uid": uid, "token": token, "password": PW}
    assert c.post("/api/v1/auth/set-password", body, format="json").json()["user"]["status"] == "active"
    assert APIClient().post("/api/v1/auth/set-password", body, format="json").status_code == 400, "a link works once"


def test_roles_are_enforced_on_the_server(ws, login, template, contact):
    viewer, agent, manager = login(ws, "Viewer"), login(ws, "Support Agent"), login(ws, "Campaign Manager")
    assert viewer.get("/api/v1/contacts").status_code == 403
    assert viewer.get("/api/v1/analytics?from=2026-01-01&to=2026-01-31").status_code == 200
    assert agent.get("/api/v1/conversations").status_code == 200
    assert agent.post("/api/v1/campaigns", {}, format="json").status_code == 403
    assert manager.get("/api/v1/conversations").status_code == 403
    assert manager.post("/api/v1/api-keys", {"name": "x"}, format="json").status_code == 403
    assert APIClient().get("/api/v1/contacts").status_code == 401


def test_admin_cannot_escalate(ws, login, api):
    admin = login(ws, "Admin")
    assert admin.post("/api/v1/team", {"name": "X", "email": "x@x.com", "role": "Super Admin"}, format="json").status_code == 403
    assert admin.patch(f"/api/v1/team/{admin.user.pk}", {"role": "Viewer"}, format="json").status_code == 403
    assert admin.delete(f"/api/v1/team/{api.user.pk}").status_code == 403
    assert admin.patch(f"/api/v1/team/{api.user.pk}", {"email": "stolen@x.com"}, format="json").status_code == 403
    assert admin.put("/api/v1/permissions", {"role": "Admin", "permissions": ["integrations"]}, format="json").status_code == 403


def test_deactivated_user_is_signed_out(ws, login, api):
    agent = login(ws, "Support Agent")
    api.post(f"/api/v1/team/{agent.user.pk}/deactivate")
    assert agent.get("/api/v1/conversations").status_code == 401


def test_nothing_leaks_between_workspaces(other, api, login, ws, contact, conversation, template):
    stranger = login(other)
    media = MediaFile.objects.create(workspace=ws, name="a", kind="image", mime="image/png", size=1, file="a.png")
    campaign = Campaign.objects.create(workspace=ws, name="c", template=template, audience={"type": "all"}, status="scheduled")
    _, raw = ApiKey.issue(ws, "k")
    key = ApiKey.objects.get()
    for path in [f"contacts/{contact.pk}", f"conversations/{conversation.pk}", f"conversations/{conversation.pk}/messages", f"templates/{template.pk}", f"campaigns/{campaign.pk}", f"media/{media.pk}/content", f"team/{api.user.pk}"]:
        assert stranger.get(f"/api/v1/{path}").status_code == 404, path
    assert stranger.patch(f"/api/v1/campaigns/{campaign.pk}", {}, format="json").status_code == 404
    assert stranger.post(f"/api/v1/campaigns/{campaign.pk}/cancel").status_code == 404
    assert stranger.delete(f"/api/v1/api-keys/{key.pk}").status_code == 404
    assert stranger.get("/api/v1/contacts").json()["count"] == 0
    # Foreign keys cannot reach across either.
    r = stranger.post("/api/v1/campaigns", {"name": "x", "template": str(template.pk), "audience": {"type": "all"}}, format="json")
    assert "template" in r.json()["fields"]
    assert stranger.post("/api/v1/contacts/bulk", {"action": "delete", "ids": [str(contact.pk)]}, format="json").json()["count"] == 0
    assert Contact.objects.filter(pk=contact.pk).exists() and Conversation.objects.exists() and Template.objects.exists()


def test_every_view_declares_who_may_use_it():
    """A view without permissions is closed, which would be a silent bug."""
    from config.urls import v1

    for p in v1:
        view = getattr(p.callback, "cls", None) or p.callback.view_class
        if HasWorkspacePermission in view.permission_classes:
            assert hasattr(view, "read_permissions") or hasattr(view, "write_permission"), view


def test_api_docs_build(db):
    r = APIClient().get("/api/schema")
    assert r.status_code == 200 and b"external/messages" in r.content
