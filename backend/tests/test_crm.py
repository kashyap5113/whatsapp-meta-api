import io

import openpyxl
import pytest
from django.core.files.uploadedfile import SimpleUploadedFile

from crm.models import Contact, normalize_phone

pytestmark = pytest.mark.django_db


@pytest.mark.parametrize("raw,out", [("+44 7700 900-123", "+447700900123"), ("00447700900123", "+447700900123"), ("919876543210.0", "+919876543210"), ("12", None), ("", None), ("abc", None)])
def test_phone(raw, out):
    assert normalize_phone(raw) == out


def test_contact_crud_and_filters(api, ws):
    r = api.post("/api/v1/contacts", {"name": "Jo", "phone": "+1 202 555 0111", "tags": ["A", "A "], "optIn": "opted_in", "customFields": {"Loyalty_ID": "7"}}, format="json")
    assert r.status_code == 201, r.json()
    body = r.json()
    assert body["phone"] == "+12025550111" and body["tags"] == ["A"] and body["customFields"] == {"Loyalty_ID": "7"} and body["optIn"] == "opted_in"
    assert Contact.objects.get().opt_in_at
    assert "phone" in api.post("/api/v1/contacts", {"name": "Dup", "phone": "+12025550111"}, format="json").json()["fields"]
    assert api.patch(f"/api/v1/contacts/{body['id']}", {"name": "Joe"}, format="json").json()["name"] == "Joe"
    for q, n in [("q=joe", 1), ("q=5550111", 1), ("q=zzz", 0), ("tag=A", 1), ("tag=B", 0), ("optIn=opted_out", 0), ("sort=name", 1)]:
        assert api.get(f"/api/v1/contacts?{q}").json()["count"] == n, q


def test_import_previews_then_commits(api, contact):
    text = 'Name,Mobile,Tags,Consent\n"Roe, Al",+12025550101,"A;B",yes\nNoCon,12025550102,,\nBad,12,,\nJane,+12025550100,,yes\nTwice,+12025550101,,\n=cmd,+12025550103,,no\n'
    def send(**extra):
        return api.post("/api/v1/contacts/import", {"file": SimpleUploadedFile("x.csv", text.encode()), **extra}, format="multipart").json()

    p = send()
    assert p["columns"]["phone"] == 1 and (p["new"], p["duplicates"], p["invalid"], p["matched"]) == (3, 2, 1, 1)
    assert Contact.objects.count() == 1
    done = send(commit="1", allOptedIn="1")
    assert len(done["ids"]) == 4
    got = dict(Contact.objects.values_list("name", "opt_in"))
    assert got["Roe, Al"] == got["NoCon"] == "opted_in" and got["=cmd"] == "opted_out"


def test_excel_round_trip(api):
    wb, out = openpyxl.Workbook(), io.BytesIO()
    wb.active.append(["Customer name", "WhatsApp"])
    wb.active.append(["=1+1x", 919876543210])
    wb.active["A2"].data_type = "s"
    wb.save(out)
    r = api.post("/api/v1/contacts/import", {"file": SimpleUploadedFile("x.xlsx", out.getvalue()), "commit": "1"}, format="multipart").json()
    assert r["new"] == 1 and Contact.objects.get().phone == "+919876543210"
    book = openpyxl.load_workbook(io.BytesIO(api.get("/api/v1/contacts/export?type=xlsx").content))
    assert book.active["A2"].value == "'=1+1x" and str(book.active["B2"].value) == "+919876543210"
    assert "'=1+1x" in api.get("/api/v1/contacts/export").content.decode("utf-8-sig")


def test_bulk_respects_filters(api, ws):
    for i in range(3):
        Contact.objects.create(workspace=ws, name=f"C{i}", phone=f"+1202555011{i}", tags=["X"] if i else [])
    assert api.post("/api/v1/contacts/bulk?tag=X", {"action": "tag", "all": True, "tags": ["Y"]}, format="json").json()["count"] == 2
    assert api.get("/api/v1/contacts?tag=Y").json()["count"] == 2
    assert api.post("/api/v1/contacts/bulk?tag=Y", {"action": "delete", "all": True}, format="json").json()["count"] == 2
    assert Contact.objects.count() == 1


def test_uploads_are_checked_and_served_safely(api):
    def up(name, data):
        return api.post("/api/v1/media", {"file": SimpleUploadedFile(name, data)}, format="multipart")

    assert up("x.svg", b"<svg/>").status_code == 400
    assert up("x.png", b"<html>").status_code == 400
    ok = up("x.pdf", b"%PDF-1.4 hi").json()
    r = api.get(ok["url"])
    assert "attachment" in r["Content-Disposition"] and r["X-Content-Type-Options"] == "nosniff"


def test_groups(api, ws, other, contact, login):
    blocked = Contact.objects.create(workspace=ws, name="Bo", phone="+12025550101", opt_in="opted_in", status="blocked")
    foreign = Contact.objects.create(workspace=other, name="Far", phone="+12025550102", opt_in="opted_in")
    r = api.post("/api/v1/groups", {"name": "VIPs", "contactIds": [str(contact.pk), str(blocked.pk), str(foreign.pk)]}, format="json")
    assert r.status_code == 201, r.json()
    url = f"/api/v1/groups/{r.json()['id']}"
    assert (r.json()["contactCount"], r.json()["reachableCount"]) == (2, 1)
    assert set(api.get(url).json()["contactIds"]) == {str(contact.pk), str(blocked.pk)}
    assert "name" in api.post("/api/v1/groups", {"name": "vips"}, format="json").json()["fields"]
    # Renaming keeps the members.
    assert api.patch(url, {"name": "Best"}, format="json").json()["contactCount"] == 2
    assert api.patch(url, {"contactIds": []}, format="json").json()["contactCount"] == 0
    assert api.post("/api/v1/contacts/bulk?q=jane", {"action": "group", "group": r.json()["id"], "all": True}, format="json").json()["count"] == 1
    assert [c["name"] for c in api.get(f"/api/v1/contacts?group={r.json()['id']}").json()["results"]] == ["Jane Roe"]
    assert api.get("/api/v1/contacts?group=nonsense").status_code == 400
    stranger = login(other)
    assert stranger.get(url).status_code == 404 and stranger.get("/api/v1/groups").json() == []
    assert stranger.post("/api/v1/contacts/bulk", {"action": "group", "group": r.json()["id"], "ids": [str(foreign.pk)]}, format="json").status_code == 404
    assert api.delete(url).status_code == 204 and Contact.objects.filter(pk=contact.pk).exists()
