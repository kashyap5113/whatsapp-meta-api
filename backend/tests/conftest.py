import pytest
from django.core.cache import cache
from rest_framework.test import APIClient

from core.models import User, Workspace
from crm.models import Contact, Conversation
from whatsapp.models import Template, WhatsAppAccount


@pytest.fixture(autouse=True)
def clean(settings, tmp_path):
    settings.MEDIA_ROOT = str(tmp_path)
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
    cache.clear()


@pytest.fixture
def ws(db):
    return Workspace.objects.create(name="Acme")


@pytest.fixture
def other(db):
    return Workspace.objects.create(name="Other")


@pytest.fixture
def login():
    def make(workspace, role="Super Admin", name="Ana"):
        user = User.objects.create_user(f"{name}{User.objects.count()}@x.com".lower(), "correct-horse-battery", name=name, workspace=workspace, role=role)
        client = APIClient()
        client.force_login(user)
        client.user = user
        return client

    return make


@pytest.fixture
def api(ws, login):
    return login(ws)


@pytest.fixture
def account(ws):
    a = WhatsAppAccount(workspace=ws, business_name="Acme", display_name="Acme", phone="+1", waba_id="100", phone_number_id="200")
    a.token = "secret-token"
    a.save()
    return a


@pytest.fixture
def template(ws):
    return Template.objects.create(workspace=ws, name="hello", category="marketing", language="en", status="approved", source="meta", body="Hi {{1}}, {{2}}", examples=["A", "B"])


@pytest.fixture
def contact(ws):
    return Contact.objects.create(workspace=ws, name="Jane Roe", phone="+12025550100", opt_in="opted_in", tags=["VIP"])


@pytest.fixture
def conversation(ws, contact):
    return Conversation.objects.create(workspace=ws, contact=contact)
