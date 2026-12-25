"""Rules for sending, campaigns and incoming webhooks. Views and tasks both call these."""

import mimetypes
from datetime import UTC, datetime, timedelta

from django.core.cache import cache
from django.core.files.base import ContentFile
from django.db import IntegrityError, transaction
from django.db.models import Case, CharField, Count, Exists, F, OuterRef, Q, Subquery, Value, When
from django.db.models.functions import Coalesce
from django.utils import timezone

from core.errors import Conflict, NotConnected
from core.realtime import broadcast
from core.services import log_activity, notify
from crm.media import KIND_BY_MIME, MAX_BYTES, media_kind
from crm.models import Contact, Conversation, Group, MediaFile, Message, normalize_phone

from .meta import MEDIA_HEADERS, MetaClient, MetaError, parse_template, template_payload
from .models import Campaign, CampaignRecipient, Template, WebhookEvent, WhatsAppAccount

WINDOW = timedelta(hours=24)
# A message this soon after a campaign counts as a reply to it.
REPLY_WINDOW = timedelta(days=7)
# A late "sent" must not hide a failure, but "delivered" proves the message arrived.
RANK = {"queued": 0, "sending": 1, "sent": 2, "failed": 2, "delivered": 3, "read": 4}


def default_account(workspace) -> WhatsAppAccount:
    account = WhatsAppAccount.objects.select_related("workspace").filter(workspace=workspace).order_by("-is_default").first()
    if not account:
        raise NotConnected()
    return account


def window_open(conversation) -> bool:
    return bool(conversation.last_inbound_at and timezone.now() - conversation.last_inbound_at < WINDOW)


# Outgoing messages


def queue_message(conversation, *, type_="text", text="", media=None, template=None, values=None, campaign=None, user=None, enqueue=True):
    """Saves an outgoing message and hands it to a worker once the row is committed."""
    from .tasks import deliver_message

    contact = conversation.contact
    if contact.status == Contact.Status.BLOCKED:
        raise Conflict("This contact is blocked.")
    now = timezone.now()
    message = Message.objects.create(
        workspace=conversation.workspace, conversation=conversation, direction="out", type=type_,
        text=template.render(values or []) if template else text, media=media, status=Message.Status.QUEUED, campaign=campaign, sent_by=user,
        template={"template_id": str(template.pk), "values": values or []} if template else None,
    )
    Conversation.objects.filter(pk=conversation.pk).update(last_message_at=now, preview=f"You: {preview(message)}"[:160])
    Contact.objects.filter(pk=contact.pk).update(last_message_at=now)
    broadcast(conversation.workspace_id, "conversations", "messages", conversation=conversation.pk)
    if enqueue:
        transaction.on_commit(lambda: deliver_message.delay(str(message.pk)))
    return message


def preview(m: Message) -> str:
    return m.text or {"image": "Photo", "video": "Video", "audio": "Voice message"}.get(m.type, m.media.name if m.media else "File")


def cached_media_id(client, media) -> str:
    """Meta keeps uploads for 30 days, so a campaign uploads its file once."""
    key = f"wa-media:{client.account.phone_number_id}:{media.pk}"
    media_id = cache.get(key)
    if not media_id:
        media_id = client.upload_media(media)
        cache.set(key, media_id, 60 * 60 * 24 * 25)
    return media_id


def deliver(message_id: str) -> bool:
    """
    Sends one queued message. The status change claims the row, so a task that runs
    twice cannot send twice. Returns True when the caller should try again later.
    """
    if not Message.objects.filter(pk=message_id, status="queued").update(status="sending", status_at=timezone.now()):
        return False
    m = Message.objects.select_related("conversation__contact", "workspace", "media").get(pk=message_id)
    try:
        client = MetaClient.for_account(default_account(m.workspace))
        if m.template:
            t = Template.objects.get(pk=m.template["template_id"], workspace=m.workspace)
            media_id = cached_media_id(client, m.media) if m.media and t.header_type in MEDIA_HEADERS else None
            payload = template_payload(t, m.template["values"], media_id)
        elif m.media:
            body = {"id": cached_media_id(client, m.media)}
            if m.type == "document":
                body["filename"] = m.media.name
            if m.text and m.type != "audio":
                body["caption"] = m.text
            payload = {"type": m.type, m.type: body}
        else:
            payload = {"type": "text", "text": {"body": m.text, "preview_url": True}}
        m.wamid = client.send(m.conversation.contact.phone, payload)
        m.status, m.error = "sent", ""
    except MetaError as e:
        if e.retryable:
            Message.objects.filter(pk=m.pk).update(status="queued")
            return True
        m.status, m.error = "failed", str(e)[:300]
    except (NotConnected, Template.DoesNotExist) as e:
        m.status, m.error = "failed", str(getattr(e, "detail", "The template was deleted."))
    m.status_at = timezone.now()
    m.save(update_fields=["status", "error", "wamid", "status_at"])
    broadcast(m.workspace_id, "messages", conversation=m.conversation_id)
    return False


# Campaigns


def audience_queryset(workspace, audience: dict):
    """Everyone the audience describes, before consent is applied."""
    qs = Contact.objects.filter(workspace=workspace)
    kind, now = audience["type"], timezone.now()
    if kind == "tags":
        return qs.filter(tags__overlap=audience["tags"])
    if kind == "groups":
        # A subquery, so someone in two groups still counts once.
        members = Group.contacts.through.objects.filter(group__workspace=workspace, group_id__in=audience["groups"])
        return qs.filter(pk__in=members.values("contact_id"))
    if kind == "contacts":
        return qs.filter(pk__in=audience["ids"])
    if kind == "filter":
        if days := audience.get("activeWithin"):
            qs = qs.filter(last_message_at__gte=now - timedelta(days=days))
        if days := audience.get("addedWithin"):
            qs = qs.filter(created_at__gte=now - timedelta(days=days))
    return qs


def reachable(qs):
    return qs.filter(opt_in=Contact.OptIn.OPTED_IN, status=Contact.Status.ACTIVE)


def check_sendable(campaign) -> str:
    """Why this campaign cannot go out now, or an empty string."""
    t = campaign.template
    if t.status != "approved":
        return "The template is not approved."
    if t.source != "meta":
        return "This template has not been approved by Meta. Sync your templates first."
    if t.header_type in MEDIA_HEADERS and not campaign.media:
        return "The header file was deleted."
    if not WhatsAppAccount.objects.filter(workspace=campaign.workspace).exists():
        return "No WhatsApp account is connected."
    return t.unsupported


def start_campaign(campaign_id) -> None:
    from .tasks import send_recipients

    with transaction.atomic():
        c = Campaign.objects.select_for_update(of=("self",)).select_related("template", "media", "workspace").filter(pk=campaign_id).first()
        if not c or c.status != Campaign.Status.RUNNING or c.started_at:
            return
        if reason := check_sendable(c):
            c.status, c.error, c.finished_at = Campaign.Status.FAILED, reason, timezone.now()
            c.save()
            notify(c.workspace, "campaignDone", f"{c.name} was not sent: {reason}", "/campaigns", "campaigns")
            broadcast(c.workspace_id, "campaigns")
            return
        CampaignRecipient.objects.bulk_create(
            (CampaignRecipient(campaign=c, contact_id=pk) for pk in reachable(audience_queryset(c.workspace, c.audience)).values_list("pk", flat=True).iterator()),
            batch_size=1000,
            ignore_conflicts=True,
        )
        c.recipient_count, c.started_at = c.recipients.count(), timezone.now()
        c.save()
        log_activity(c.workspace, "campaign", f"{c.name} started", "/campaigns")
    broadcast(c.workspace_id, "campaigns")
    send_recipients(c.pk)
    finish_if_done(c.pk)


def recipient_values(variables: list[dict], contact) -> list[str]:
    pick = {"first_name": (contact.name.split() or [""])[0], "full_name": contact.name}
    return [v["value"] if v["source"] == "text" else pick[v["source"]] for v in variables]


def send_to_recipient(recipient_id) -> str | None:
    """Claims a recipient and creates the message. Returns the message id to deliver."""
    with transaction.atomic():
        r = (
            CampaignRecipient.objects.select_for_update(of=("self",))
            .select_related("campaign__template", "campaign__media", "campaign__workspace", "contact")
            .filter(pk=recipient_id, status=CampaignRecipient.Status.PENDING)
            .first()
        )
        if not r or r.campaign.status != Campaign.Status.RUNNING:
            return None  # a paused campaign keeps its pending recipients
        c, contact = r.campaign, r.contact
        # Consent can change between launch and sending.
        if contact.opt_in != Contact.OptIn.OPTED_IN or contact.status != Contact.Status.ACTIVE:
            r.status = CampaignRecipient.Status.SKIPPED
            r.save(update_fields=["status"])
            return None
        conversation, _ = Conversation.objects.get_or_create(contact=contact, defaults={"workspace": c.workspace})
        m = queue_message(conversation, type_="template", template=c.template, media=c.media, values=recipient_values(c.variables, contact), campaign=c, enqueue=False)
        r.status, r.claimed_at = CampaignRecipient.Status.DONE, timezone.now()
        r.save(update_fields=["status", "claimed_at"])
        return str(m.pk)


def finish_if_done(campaign_id) -> None:
    c = Campaign.objects.select_related("workspace").get(pk=campaign_id)
    if c.recipients.filter(status="pending").exists() or c.messages.filter(status__in=["queued", "sending"]).exists():
        return
    # Only the worker whose update changes the row announces it.
    if Campaign.objects.filter(pk=c.pk, status="running", started_at__isnull=False).update(status="completed", finished_at=timezone.now()):
        log_activity(c.workspace, "campaign", f"{c.name} completed", "/campaigns")
        notify(c.workspace, "campaignDone", f"{c.name} completed", "/campaigns", "campaigns")
        broadcast(c.workspace_id, "campaigns", "analytics")


REACHED = Q(messages__status__in=["sent", "delivered", "read"])


def with_stats(qs):
    return qs.annotate(
        sent=Count("messages", filter=REACHED | Q(messages__status="failed")),
        delivered=Count("messages", filter=Q(messages__status__in=["delivered", "read"])),
        read=Count("messages", filter=Q(messages__status="read")),
        failed=Count("messages", filter=Q(messages__status="failed")),
    )


def recipient_results(campaign):
    """What happened to each person in a campaign. `result` is a message status, "waiting" or "skipped"."""
    message = Message.objects.filter(campaign=campaign, conversation__contact=OuterRef("contact")).order_by("-created_at")
    replies = Message.objects.filter(conversation=OuterRef("chat"), direction="in", created_at__gte=OuterRef("sent_at"), created_at__lt=OuterRef("sent_at") + REPLY_WINDOW)
    return (
        campaign.recipients.select_related("contact")
        .annotate(
            sent_at=Subquery(message.values("created_at")[:1]),
            chat=Subquery(message.values("conversation")[:1]),
            message_status=Subquery(message.values("status")[:1]),
            message_status_at=Subquery(message.values("status_at")[:1]),
            message_error=Coalesce(Subquery(message.values("error")[:1]), Value("")),
        )
        .annotate(
            result=Case(
                When(status="skipped", then=Value("skipped")),
                When(Q(message_status=None) | Q(message_status__in=["queued", "sending"]), then=Value("waiting")),
                default=F("message_status"), output_field=CharField(),
            ),
            replied=Exists(replies),
        )
    )


# Templates


def sync_templates(account: WhatsAppAccount) -> int:
    """Copies names, text and approval status from Meta."""
    ws = account.workspace
    seen = []
    for item in MetaClient.for_account(account).list_templates():
        fields = parse_template(item)
        key = {"workspace": ws, "name": fields.pop("name"), "language": fields.pop("language")}
        before = Template.objects.filter(**key).values_list("status", flat=True).first()
        t, _ = Template.objects.update_or_create(**key, defaults={**fields, "source": "meta", "waba_id": account.waba_id})
        seen.append(t.pk)
        announce_template(ws, t, before)
    # Deleted at Meta: keep the text here as a draft.
    Template.objects.filter(workspace=ws, source="meta", waba_id=account.waba_id).exclude(pk__in=seen).update(status="draft", source="local", meta_id="")
    broadcast(ws.pk, "templates")
    return len(seen)


def announce_template(workspace, t, before):
    if before and before != t.status and t.status in {"approved", "rejected", "paused"}:
        log_activity(workspace, "template", f"{t.name} {t.status}", "/templates")
        notify(workspace, "templateStatus", f"{t.name} was {t.status}", "/templates", "templates")


# Webhooks


def store_webhook(payload: dict) -> list[str]:
    """One row per change, routed to a workspace by phone number or business account."""
    ids = []
    for entry in payload.get("entry", []):
        waba_id = str(entry.get("id", ""))
        for change in entry.get("changes", []):
            value = change.get("value") or {}
            phone_id = (value.get("metadata") or {}).get("phone_number_id")
            accounts = WhatsAppAccount.objects.filter(phone_number_id=phone_id) if phone_id else WhatsAppAccount.objects.filter(waba_id=waba_id)
            account = accounts.first()
            event = WebhookEvent.objects.create(
                workspace_id=account.workspace_id if account else None, waba_id=waba_id,
                field=str(change.get("field", ""))[:60], summary=summarize(change), payload=change,
            )
            ids.append(str(event.pk))
    return ids


def summarize(change: dict) -> str:
    value = change.get("value") or {}
    if value.get("messages"):
        return f"Incoming {value['messages'][0].get('type', 'message')}"
    if value.get("statuses"):
        return f"Status: {value['statuses'][0].get('status', '')}"
    if value.get("message_template_name"):
        return f"{value['message_template_name']}: {value.get('event', '')}".lower()[:200]
    return ""


class UnknownMessage(Exception):
    """A status arrived for a message we do not know yet."""


def process_event(event_id: str, strict: bool = False) -> None:
    with transaction.atomic():
        event = WebhookEvent.objects.select_for_update(of=("self",)).select_related("workspace").filter(pk=event_id, processed_at=None).first()
        if not event:
            return
        event.processed_at = timezone.now()
        if event.workspace:
            value = event.payload.get("value") or {}
            if event.field == "messages":
                account = WhatsAppAccount.objects.get(phone_number_id=value["metadata"]["phone_number_id"])
                names = {c.get("wa_id"): (c.get("profile") or {}).get("name", "") for c in value.get("contacts", [])}
                for item in value.get("messages", []):
                    receive_message(account, item, names)
                for item in value.get("statuses", []):
                    if not apply_status(event.workspace, item) and strict:
                        raise UnknownMessage(item.get("id"))
            elif event.field == "message_template_status_update":
                update_template_status(event.workspace, value)
            elif event.field == "phone_number_quality_update":
                WhatsAppAccount.objects.filter(waba_id=event.waba_id, workspace=event.workspace).update(messaging_limit=str(value.get("current_limit", ""))[:60])
                broadcast(event.workspace_id, "accounts")
        event.save(update_fields=["processed_at"])
    if event.workspace_id:
        broadcast(event.workspace_id, "webhooks")


def update_template_status(workspace, value):
    status = {"APPROVED": "approved", "REJECTED": "rejected", "PAUSED": "paused", "DISABLED": "paused"}.get(value.get("event", ""), "")
    t = Template.objects.filter(workspace=workspace, meta_id=str(value.get("message_template_id", "-"))).first()
    if t and status:
        before, t.status = t.status, status
        reason = value.get("reason")
        t.rejection_reason = str(reason)[:300] if status == "rejected" and reason not in (None, "NONE") else ""
        t.save()
        announce_template(workspace, t, before)
        broadcast(workspace.pk, "templates")


def apply_status(workspace, item: dict) -> bool:
    """Webhooks can arrive out of order, so a message never moves backwards. Returns False if it is unknown."""
    m = Message.objects.select_for_update().filter(workspace=workspace, wamid=item.get("id")).first()
    if not m:
        return False
    status = item.get("status")
    if status == "failed":
        if m.status in {"delivered", "read"}:
            return True
        first = (item.get("errors") or [{}])[0]
        m.error = str((first.get("error_data") or {}).get("details") or first.get("title") or "Not delivered")[:300]
    elif RANK.get(status, -1) <= RANK.get(m.status, -1):
        return True
    m.status, m.status_at = status, stamp(item)
    m.save(update_fields=["status", "status_at", "error"])
    broadcast(workspace.pk, "messages", conversation=m.conversation_id)
    return True


def stamp(item) -> datetime:
    try:
        return datetime.fromtimestamp(int(item["timestamp"]), UTC)
    except (KeyError, ValueError):
        return timezone.now()


TEXT_TYPES = {
    "text": lambda i: i["text"]["body"],
    "button": lambda i: i["button"]["text"],
    "interactive": lambda i: next(iter(v.get("title", "") for v in i["interactive"].values() if isinstance(v, dict)), ""),
    "location": lambda i: f"Location: {i['location'].get('latitude')}, {i['location'].get('longitude')}",
    "reaction": lambda i: f"Reacted {i['reaction'].get('emoji', '')}",
}


def receive_message(account, item: dict, names: dict) -> None:
    from automations.engine import run_automations

    from .tasks import download_media

    ws, wa_id, kind = account.workspace, item.get("from", ""), item.get("type", "")
    phone = normalize_phone(wa_id)
    if not phone or Message.objects.filter(wamid=item["id"]).exists():
        return  # Meta repeats webhooks until it gets a 200
    contact, _ = Contact.objects.get_or_create(workspace=ws, phone=phone, defaults={"name": (names.get(wa_id) or phone)[:120]})
    conversation, _ = Conversation.objects.get_or_create(contact=contact, defaults={"workspace": ws})
    first = not conversation.messages.filter(direction="in").exists()
    media = item.get(kind) if kind in {"image", "video", "audio", "document", "sticker"} else None
    type_ = {"sticker": "image"}.get(kind, kind) if media else "text"
    text = (media or {}).get("caption", "") if media else TEXT_TYPES.get(kind, lambda _: f"[{kind or 'unsupported'} message]")(item)
    try:
        with transaction.atomic():
            m = Message.objects.create(workspace=ws, conversation=conversation, direction="in", type=type_, text=text, wamid=item["id"])
    except IntegrityError:
        return
    at = stamp(item)
    Message.objects.filter(pk=m.pk).update(created_at=at)
    was_read = conversation.unread == 0
    Conversation.objects.filter(pk=conversation.pk).update(unread=F("unread") + 1, last_inbound_at=at, last_message_at=at, preview=preview(m)[:160])
    Contact.objects.filter(pk=contact.pk).update(last_message_at=at)
    conversation.refresh_from_db()
    if media:
        transaction.on_commit(lambda: download_media.delay(str(m.pk), str(account.pk), media["id"], media.get("filename", "")))
    broadcast(ws.pk, "conversations", "messages", conversation=conversation.pk)
    if contact.status == Contact.Status.BLOCKED:
        return
    if was_read:
        notify(ws, "newMessage", f"New message from {contact.name}", f"/inbox/{conversation.pk}", "inbox", only=conversation.assigned_to)
    keyword = ws.settings["messages"]["optOutKeyword"].strip().lower()
    if keyword and text.strip().lower() == keyword:
        Contact.objects.filter(pk=contact.pk).update(opt_in=Contact.OptIn.OPTED_OUT, opt_in_at=None)
        broadcast(ws.pk, "contacts")
        return
    if kind in {"text", "button", "interactive"}:
        run_automations(conversation, text, first)


def attach_media(message_id, account_id, media_id, filename) -> None:
    m = Message.objects.select_related("workspace").get(pk=message_id)
    if m.media_id:
        return
    content, mime = MetaClient.for_account(WhatsAppAccount.objects.select_related("workspace").get(pk=account_id)).download_media(media_id, MAX_BYTES["document"])
    name = (filename or f"{m.type}{mimetypes.guess_extension(mime) or ''}")[:200]
    kind = media_kind(mime) if mime in KIND_BY_MIME else "document"
    media = MediaFile(workspace=m.workspace, name=name, kind=kind, mime=mime, size=len(content), in_library=False)
    media.file.save(name, ContentFile(content), save=True)
    m.media = media
    m.save(update_fields=["media"])
    broadcast(m.workspace_id, "messages", conversation=m.conversation_id)
