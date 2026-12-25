"""The only module that talks to the WhatsApp Cloud API."""

import logging
import re

import httpx
from django.conf import settings

from .models import ApiLog, Template, WhatsAppAccount

log = logging.getLogger(__name__)
TIMEOUT = httpx.Timeout(20, connect=5)
# Rate and throughput limits: Meta asks callers to slow down and try again.
RETRY_CODES = {4, 80007, 130429, 131056}


class MetaError(Exception):
    def __init__(self, message: str, code: int | None = None, status: int | None = None, retryable: bool = False):
        super().__init__(message)
        self.code, self.status, self.retryable = code, status, retryable


class MetaClient:
    def __init__(self, token: str, workspace=None, account: WhatsAppAccount | None = None):
        if not settings.META_GRAPH_VERSION:
            raise MetaError("Set META_GRAPH_VERSION on the server.")
        self.token, self.workspace, self.account = token, workspace, account

    @classmethod
    def for_account(cls, account: WhatsAppAccount):
        return cls(account.token, account.workspace, account)

    def request(self, method: str, path: str, *, auth: bool = True, headers=None, **kwargs) -> dict:
        url = f"https://graph.facebook.com/{settings.META_GRAPH_VERSION}/{path.lstrip('/')}"
        headers = {**({"Authorization": f"Bearer {self.token}"} if auth else {}), **(headers or {})}
        status, error = None, None
        try:
            res = httpx.request(method, url, headers=headers, timeout=TIMEOUT, **kwargs)
            status = res.status_code
            try:
                body = res.json()
            except ValueError:
                body = {}
            if res.is_success and isinstance(body, dict):
                self._health("")
                return body
            info = body.get("error", {}) if isinstance(body, dict) else {}
            detail = (info.get("error_data") or {}).get("details") if isinstance(info.get("error_data"), dict) else None
            message = info.get("error_user_msg") or detail or info.get("message") or f"Meta returned an error ({status})."
            code = info.get("code")
            error = MetaError(message[:300], code, status, status == 429 or code in RETRY_CODES)
            if code == 190:
                self._health("Meta sign-in has expired. Connect the account again.")
        except (httpx.ConnectError, httpx.ConnectTimeout):
            error = MetaError("Could not reach Meta.", retryable=True)
        except httpx.HTTPError:
            # The request may have gone through. Retrying could message a customer twice.
            error = MetaError("Meta did not answer in time.")
        finally:
            self._log(method, path, status, error)
        raise error

    def _health(self, error: str) -> None:
        """Keeps the connection status honest when Meta stops accepting the token."""
        if not self.account or self.account.error == error:
            return
        from core.realtime import broadcast
        from core.services import notify

        self.account.error = error
        WhatsAppAccount.objects.filter(pk=self.account.pk).update(error=error)
        broadcast(self.workspace.pk, "accounts")
        if error:
            notify(self.workspace, "connection", f"{self.account.display_name} needs attention", "/accounts", "integrations")

    def _log(self, method, path, status, error):
        if self.workspace:
            ApiLog.objects.create(
                workspace=self.workspace,
                method=method,
                endpoint="/" + path.lstrip("/").split("?")[0][:199],
                status=status,
                error=str(error)[:300] if error else "",
            )

    # Onboarding

    @classmethod
    def exchange_code(cls, code: str) -> str:
        """Uses a POST body, so the app secret never appears in a URL."""
        data = cls("").request(
            "POST",
            "oauth/access_token",
            auth=False,
            data={"client_id": settings.META_APP_ID, "client_secret": settings.META_APP_SECRET, "code": code},
        )
        return data["access_token"]

    def phone_numbers(self, waba_id: str) -> list[dict]:
        return self.request("GET", f"{waba_id}/phone_numbers", params={"fields": "id,display_phone_number,verified_name,quality_rating"}).get("data", [])

    def is_registered(self, phone_number_id: str) -> bool:
        return self.request("GET", phone_number_id, params={"fields": "status"}).get("status") == "CONNECTED"

    def waba_name(self, waba_id: str) -> str:
        return self.request("GET", waba_id, params={"fields": "name"}).get("name", "")

    def messaging_limit(self, phone_number_id: str) -> str:
        """Best effort: the field depends on the Graph version."""
        try:
            tier = self.request("GET", phone_number_id, params={"fields": "messaging_limit_tier"}).get("messaging_limit_tier", "")
        except MetaError:
            return ""
        size = tier.removeprefix("TIER_")
        return "Unlimited" if size == "UNLIMITED" else f"{size} customers per 24 hours" if size and size != "NOT_SET" else ""

    def subscribe(self, waba_id: str) -> None:
        self.request("POST", f"{waba_id}/subscribed_apps")

    def register(self, phone_number_id: str, pin: str) -> None:
        self.request("POST", f"{phone_number_id}/register", json={"messaging_product": "whatsapp", "pin": pin})

    # Media

    def upload_media(self, media) -> str:
        with media.file.open("rb") as f:
            data = self.request(
                "POST",
                f"{self.account.phone_number_id}/media",
                data={"messaging_product": "whatsapp", "type": media.mime},
                files={"file": (media.name, f, media.mime)},
            )
        return data["id"]

    def download_media(self, media_id: str, max_bytes: int) -> tuple[bytes, str]:
        info = self.request("GET", media_id)
        chunks, size = [], 0
        try:
            with httpx.stream("GET", info["url"], headers={"Authorization": f"Bearer {self.token}"}, timeout=60) as res:
                res.raise_for_status()
                for chunk in res.iter_bytes():
                    size += len(chunk)
                    if size > max_bytes:
                        raise MetaError("The file is too large.")
                    chunks.append(chunk)
        except httpx.HTTPError as e:
            raise MetaError("Could not download the file.", retryable=True) from e
        return b"".join(chunks), info.get("mime_type", "application/octet-stream").split(";")[0]

    def upload_example(self, media) -> str:
        """Template headers need a file handle from the resumable upload API."""
        session = self.request(
            "POST",
            f"{settings.META_APP_ID}/uploads",
            params={"file_name": media.name, "file_length": media.size, "file_type": media.mime},
        )
        with media.file.open("rb") as f:
            done = self.request(
                "POST",
                session["id"],
                auth=False,
                headers={"Authorization": f"OAuth {self.token}", "file_offset": "0"},
                content=f.read(),
            )
        return done["h"]

    # Messages

    def send(self, to: str, payload: dict) -> str:
        data = self.request(
            "POST",
            f"{self.account.phone_number_id}/messages",
            json={"messaging_product": "whatsapp", "recipient_type": "individual", "to": to.lstrip("+"), **payload},
        )
        return data["messages"][0]["id"]

    # Templates

    def list_templates(self) -> list[dict]:
        items, after = [], None
        for _ in range(50):
            params = {"limit": 100, "fields": "id,name,status,category,language,components,rejected_reason"}
            page = self.request("GET", f"{self.account.waba_id}/message_templates", params={**params, **({"after": after} if after else {})})
            items += page.get("data", [])
            after = page.get("paging", {}).get("cursors", {}).get("after") if page.get("paging", {}).get("next") else None
            if not after:
                break
        return items

    def save_template(self, t: Template) -> dict:
        handle = self.upload_example(t.header_media) if t.header_type in MEDIA_HEADERS and t.header_media else None
        body = {"category": t.category.upper(), "components": template_components(t, handle)}
        if t.meta_id:
            return self.request("POST", t.meta_id, json=body)
        return self.request("POST", f"{self.account.waba_id}/message_templates", json={"name": t.name, "language": t.language, **body})


MEDIA_HEADERS = {"image", "video", "document"}
BUTTON_OUT = {"quick_reply": "QUICK_REPLY", "url": "URL", "phone": "PHONE_NUMBER"}


def template_components(t: Template, handle: str | None = None) -> list[dict]:
    """Our template in the shape Meta reviews."""
    if t.category == "authentication":
        # Meta writes the text of login code templates itself.
        return [
            {"type": "BODY", "add_security_recommendation": True},
            {"type": "BUTTONS", "buttons": [{"type": "OTP", "otp_type": "COPY_CODE", "text": "Copy code"}]},
        ]
    parts: list[dict] = []
    if t.header_type == "text":
        parts.append({"type": "HEADER", "format": "TEXT", "text": t.header_text})
    elif t.header_type in MEDIA_HEADERS:
        parts.append({"type": "HEADER", "format": t.header_type.upper(), "example": {"header_handle": [handle]}})
    body = {"type": "BODY", "text": t.body}
    if t.variable_count:
        body["example"] = {"body_text": [t.examples[: t.variable_count]]}
    parts.append(body)
    if t.footer:
        parts.append({"type": "FOOTER", "text": t.footer})
    if t.buttons:
        key = {"url": "url", "phone": "phone_number"}
        parts.append({"type": "BUTTONS", "buttons": [
            {"type": BUTTON_OUT[b["type"]], "text": b["text"], **({key[b["type"]]: b["value"]} if b["type"] in key else {})}
            for b in t.buttons
        ]})
    return parts


STATUS_IN = {"APPROVED": "approved", "REJECTED": "rejected", "PAUSED": "paused", "DISABLED": "paused"}


def parse_template(item: dict) -> dict:
    """A template from Meta as our model fields."""
    out = {
        "name": item["name"],
        "language": item["language"],
        "category": item.get("category", "UTILITY").lower(),
        "status": STATUS_IN.get(item.get("status", ""), "pending"),
        "meta_id": item.get("id", ""),
        "rejection_reason": "" if item.get("rejected_reason") in (None, "NONE") else item["rejected_reason"],
        "header_type": "none", "header_text": "", "body": "", "footer": "", "buttons": [], "examples": [],
    }
    if out["category"] not in {"marketing", "utility", "authentication"}:
        out["category"] = "utility"
    for c in item.get("components", []):
        kind = c.get("type")
        if kind == "HEADER":
            fmt = c.get("format", "").lower()
            out["header_type"] = fmt if fmt in {"text", *MEDIA_HEADERS} else "none"
            out["header_text"] = c.get("text", "")
        elif kind == "BODY":
            out["body"] = c.get("text", "")
            out["examples"] = (c.get("example", {}).get("body_text") or [[]])[0]
        elif kind == "FOOTER":
            out["footer"] = c.get("text", "")
        elif kind == "BUTTONS":
            names = {v: k for k, v in BUTTON_OUT.items()}
            out["buttons"] = [
                {"type": names.get(b["type"], "quick_reply"), "text": b.get("text", ""), "value": b.get("url") or b.get("phone_number") or ""}
                for b in c.get("buttons", [])
            ]
    return out


def template_payload(t: Template, values: list[str], media_id: str | None) -> dict:
    components = []
    if media_id:
        components.append({"type": "header", "parameters": [{"type": t.header_type, t.header_type: {"id": media_id}}]})
    if values:
        # Meta rejects parameters with new lines, tabs or long runs of spaces.
        clean = [re.sub(r"\s+", " ", v).strip() for v in values]
        components.append({"type": "body", "parameters": [{"type": "text", "text": v} for v in clean]})
        if t.category == "authentication":
            components.append({"type": "button", "sub_type": "url", "index": "0", "parameters": [{"type": "text", "text": clean[0]}]})
    return {"type": "template", "template": {"name": t.name, "language": {"code": t.language}, "components": components}}
