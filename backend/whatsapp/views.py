import hashlib
import hmac
import json
import secrets
from datetime import date

from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import ProtectedError, Q
from django.http import HttpResponse, HttpResponseBadRequest, HttpResponseForbidden
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from drf_spectacular.utils import extend_schema
from rest_framework import mixins, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.generics import get_object_or_404
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from core.api import Pagination, ReadOnlyWorkspaceViewSet, WorkspaceMixin, WorkspaceViewSet
from core.auth import ApiKeyAuth
from core.crypto import encrypt
from core.errors import Conflict, UpstreamError
from core.permissions import IsApiClient
from core.realtime import broadcast
from core.services import log_activity
from crm.models import Contact, Conversation, MediaFile, Message, normalize_phone
from crm.views import check_template

from . import analytics, services
from .meta import MetaClient, MetaError
from .models import ApiLog, Campaign, Template, WebhookEvent, WhatsAppAccount
from .serializers import (
    AccountSerializer,
    ApiLogSerializer,
    AudienceSerializer,
    CampaignRecipientSerializer,
    CampaignSerializer,
    ExternalContactSerializer,
    ExternalMessageSerializer,
    RescheduleSerializer,
    SignupSerializer,
    TemplateSerializer,
    TokenConnectSerializer,
    WebhookSerializer,
    check_ready,
)
from .tasks import process_webhook, run_campaign, send_recipients

QUALITY = {"GREEN": "high", "YELLOW": "medium", "RED": "low"}


class AccountViewSet(WorkspaceMixin, mixins.ListModelMixin, mixins.DestroyModelMixin, viewsets.GenericViewSet):
    model = WhatsAppAccount
    serializer_class = AccountSerializer
    read_permissions = ()
    write_permission = "integrations"

    def get_queryset(self):
        return super().get_queryset().order_by("-is_default", "created_at")

    @extend_schema(request=SignupSerializer, responses=AccountSerializer)
    @action(detail=False, methods=["post"])
    def signup(self, request):
        """Finishes Meta Embedded Signup. The token is encrypted and never leaves the server."""
        s = SignupSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        try:
            token = MetaClient.exchange_code(d["code"])
        except MetaError as e:
            raise UpstreamError(str(e)) from e
        return self.save_account(token, d["wabaId"], d["phoneNumberId"])

    @extend_schema(request=TokenConnectSerializer, responses=AccountSerializer)
    @action(detail=False, methods=["post"])
    def token(self, request):
        """Connects your own number with a system user token from Meta. The token is encrypted and never leaves the server."""
        s = TokenConnectSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        return self.save_account(d["token"], d["wabaId"], d["phoneNumberId"], d.get("pin"))

    def save_account(self, token, waba_id, phone_id, pin=None):
        try:
            client = MetaClient(token, self.workspace)
            # The ids come from the browser, so check that this token really controls them.
            number = next((n for n in client.phone_numbers(waba_id) if n["id"] == phone_id), None)
            if not number:
                raise ValidationError({"phoneNumberId": "This number is not part of that WhatsApp Business account."})
            if WhatsAppAccount.objects.filter(phone_number_id=phone_id).exclude(workspace=self.workspace).exists():
                raise Conflict("This number is already connected to another workspace.")
            client.subscribe(waba_id)
            # Meta limits registrations, and a number that already works must keep its PIN.
            registered = client.is_registered(phone_id)
            if not registered:
                pin = pin or f"{secrets.randbelow(10**6):06d}"
                client.register(phone_id, pin)
            name, limit = client.waba_name(waba_id), client.messaging_limit(phone_id)
        except MetaError as e:
            raise UpstreamError(str(e)) from e
        with transaction.atomic():
            WhatsAppAccount.objects.filter(workspace=self.workspace).update(is_default=False)
            account, _ = WhatsAppAccount.objects.update_or_create(
                workspace=self.workspace, phone_number_id=phone_id,
                defaults={
                    "waba_id": waba_id, "business_name": name or number.get("verified_name", ""), "display_name": number.get("verified_name", ""),
                    "phone": number.get("display_phone_number", ""), "quality": QUALITY.get(number.get("quality_rating"), ""),
                    "messaging_limit": limit, "error": "", "token_encrypted": encrypt(token), "is_default": True, **({} if registered else {"pin_encrypted": encrypt(pin)}),
                },
            )
        log_activity(self.workspace, "account", f"{account.display_name} connected", "/accounts")
        broadcast(self.workspace.pk, "accounts")
        from .tasks import sync_account_templates

        try:
            sync_account_templates.delay(str(account.pk))
        except MetaError:
            pass  # the account is connected; templates can be synced again from their page
        return Response(self.get_serializer(account).data, status=201)

    @extend_schema(request=None, responses=AccountSerializer)
    @action(detail=True, methods=["post"])
    def default(self, request, pk=None):
        account = self.get_object()
        with transaction.atomic():
            WhatsAppAccount.objects.filter(workspace=self.workspace).update(is_default=False)
            account.is_default = True
            account.save(update_fields=["is_default"])
        broadcast(self.workspace.pk, "accounts")
        return Response(self.get_serializer(account).data)

    @extend_schema(request=None, responses=AccountSerializer)
    @action(detail=True, methods=["post"])
    def check(self, request, pk=None):
        """Asks Meta for the current state of this number."""
        account = self.get_object()
        client = MetaClient.for_account(account)
        try:
            number = next((n for n in client.phone_numbers(account.waba_id) if n["id"] == account.phone_number_id), {})
            account.quality = QUALITY.get(number.get("quality_rating"), "")
            account.messaging_limit = client.messaging_limit(account.phone_number_id) or account.messaging_limit
            account.save(update_fields=["quality", "messaging_limit"])
        except MetaError as e:
            raise UpstreamError(str(e)) from e
        broadcast(self.workspace.pk, "accounts")
        return Response(self.get_serializer(account).data)

    def perform_destroy(self, instance):
        instance.delete()
        other = WhatsAppAccount.objects.filter(workspace=self.workspace).first()
        if other and instance.is_default:
            other.is_default = True
            other.save(update_fields=["is_default"])
        broadcast(self.workspace.pk, "accounts")


class TemplateViewSet(WorkspaceViewSet):
    model = Template
    serializer_class = TemplateSerializer
    read_permissions = ("templates", "campaigns", "inbox")
    write_permission = "templates"

    def get_queryset(self):
        return super().get_queryset().order_by("-updated_at")

    def perform_update(self, serializer):
        if serializer.instance.status == "pending":
            raise Conflict("Meta is reviewing this template. Wait for the result before you change it.")
        # Edited text has not been approved, so it goes back to draft until Meta reviews it.
        t = serializer.save(status="draft", source="local", rejection_reason="")
        broadcast(t.workspace_id, "templates")

    def perform_destroy(self, instance):
        try:
            instance.delete()
        except ProtectedError as e:
            raise Conflict("A campaign uses this template.") from e
        broadcast(self.workspace.pk, "templates")

    @extend_schema(request=None, responses=TemplateSerializer)
    @action(detail=True, methods=["post"])
    def submit(self, request, pk=None):
        t = self.get_object()
        if t.status in {"pending", "approved"}:
            raise Conflict("This template was already submitted.")
        check_ready(t)
        account = services.default_account(self.workspace)
        try:
            data = MetaClient.for_account(account).save_template(t)
        except MetaError as e:
            raise UpstreamError(str(e)) from e
        t.meta_id = data.get("id") or t.meta_id
        t.waba_id, t.source, t.rejection_reason = account.waba_id, "meta", ""
        t.status = {"APPROVED": "approved", "REJECTED": "rejected"}.get(data.get("status"), "pending")
        t.save()
        log_activity(self.workspace, "template", f"{t.name} submitted to Meta", "/templates")
        broadcast(self.workspace.pk, "templates")
        return Response(self.get_serializer(t).data)

    @extend_schema(request=None, responses=dict)
    @action(detail=False, methods=["post"])
    def sync(self, request):
        try:
            return Response({"count": services.sync_templates(services.default_account(self.workspace))})
        except MetaError as e:
            raise UpstreamError(str(e)) from e


class CampaignViewSet(WorkspaceViewSet):
    model = Campaign
    serializer_class = CampaignSerializer
    read_permissions = ("campaigns", "analytics")
    write_permission = "campaigns"

    def get_queryset(self):
        return services.with_stats(super().get_queryset()).order_by("-created_at")

    def perform_create(self, serializer):
        ws, later = self.workspace, bool(serializer.validated_data.get("scheduled_at"))
        if not later:
            services.default_account(ws)  # sending now needs a connection
        count = services.reachable(services.audience_queryset(ws, serializer.validated_data["audience"])).count()
        if not count:
            raise ValidationError({"audience": "No one in this audience has opted in."})
        with transaction.atomic():
            c = serializer.save(workspace=ws, created_by=self.request.user, status="scheduled" if later else "running", recipient_count=count)
            log_activity(ws, "campaign", f"{c.name} {'scheduled' if later else 'launched'}", "/campaigns")
            if not later:
                transaction.on_commit(lambda: run_campaign.delay(str(c.pk)))
        broadcast(ws.pk, "campaigns")

    def update(self, request, *args, **kwargs):
        """Only the schedule can change, and only before the campaign starts."""
        with transaction.atomic():
            c = get_object_or_404(Campaign.objects.select_for_update(), workspace=self.workspace, pk=kwargs["pk"])
            if c.status != "scheduled":
                raise Conflict("Only scheduled campaigns can be changed.")
            s = RescheduleSerializer(c, data=request.data, partial=True, context=self.get_serializer_context())
            s.is_valid(raise_exception=True)
            s.save()
        broadcast(self.workspace.pk, "campaigns")
        return Response(s.data)

    def perform_destroy(self, instance):
        if instance.status in {"running", "scheduled", "paused"}:
            raise Conflict("Cancel the campaign before you delete it.")
        instance.delete()
        broadcast(self.workspace.pk, "campaigns")

    def move(self, allowed, status):
        with transaction.atomic():
            c = get_object_or_404(Campaign.objects.select_for_update(), workspace=self.workspace, pk=self.kwargs["pk"])
            if c.status not in allowed:
                raise Conflict(f"This campaign is {c.status}.")
            c.status = status(c) if callable(status) else status
            c.finished_at = timezone.now() if c.status == "cancelled" else None
            c.save()
        broadcast(self.workspace.pk, "campaigns")
        return c

    def reply(self, c):
        return Response(self.get_serializer(self.get_queryset().get(pk=c.pk)).data)

    @extend_schema(request=None)
    @action(detail=True, methods=["post"])
    def pause(self, request, pk=None):
        return self.reply(self.move({"running", "scheduled"}, "paused"))

    @extend_schema(request=None)
    @action(detail=True, methods=["post"])
    def resume(self, request, pk=None):
        waiting = lambda c: not c.started_at and c.scheduled_at and c.scheduled_at > timezone.now()  # noqa: E731
        c = self.move({"paused"}, lambda c: "scheduled" if waiting(c) else "running")
        if c.status == "running" and c.started_at:
            send_recipients(c.pk)
            services.finish_if_done(c.pk)
        elif c.status == "running":
            run_campaign.delay(str(c.pk))
        return self.reply(c)

    @extend_schema(request=None)
    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        return self.reply(self.move({"running", "scheduled", "paused"}, "cancelled"))

    def retrieve(self, request, *args, **kwargs):
        c = self.get_object()
        people = services.recipient_results(c)
        counts = {"replied": people.filter(replied=True).count(), **{k: people.filter(result=k).count() for k in ("waiting", "skipped")}}
        return Response({**self.get_serializer(c).data, "results": counts})

    @extend_schema(responses=CampaignRecipientSerializer(many=True))
    @action(detail=True, read_permissions=("campaigns",))
    def recipients(self, request, pk=None):
        """What happened to each person. Filter with `status` (also `replied`) and `q`."""
        p, qs = request.query_params, services.recipient_results(self.get_object())
        if p.get("status") == "replied":
            qs = qs.filter(replied=True)
        elif p.get("status") == "delivered":
            qs = qs.filter(result__in=["delivered", "read"])  # a message that was seen was also delivered
        elif p.get("status"):
            qs = qs.filter(result=p["status"])
        if q := p.get("q", "").strip():
            qs = qs.filter(Q(contact__name__icontains=q) | Q(contact__phone__contains=q.replace(" ", "")))
        pages = Pagination()
        rows = pages.paginate_queryset(qs.order_by("contact__name", "pk"), request, view=self)
        return pages.get_paginated_response(CampaignRecipientSerializer(rows, many=True).data)

    @extend_schema(request=AudienceSerializer, responses=dict)
    @action(detail=False, methods=["post"])
    def audience(self, request):
        """How many people an audience reaches, and the first of them by name."""
        s = AudienceSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        qs = services.audience_queryset(self.workspace, s.validated_data)
        reach = services.reachable(qs)
        total, count = qs.count(), reach.count()
        people = list(reach.order_by("name", "phone").values("id", "name", "phone")[:100])
        return Response({"recipients": count, "excluded": total - count, "sampleName": people[0]["name"] if people else None, "people": people})


class OverviewView(APIView):
    read_permissions = ()

    @extend_schema(responses=dict)
    def get(self, request):
        return Response(analytics.overview(request.user.workspace))


class AnalyticsView(APIView):
    read_permissions = ("analytics",)

    @extend_schema(responses=dict)
    def get(self, request):
        p = request.query_params
        try:
            start, end = date.fromisoformat(p["from"]), date.fromisoformat(p["to"])
        except (KeyError, ValueError) as e:
            raise ValidationError({"from": "Choose a start and end date."}) from e
        campaign = get_object_or_404(Campaign, workspace=request.user.workspace, pk=p["campaign"]) if p.get("campaign") else None
        return Response(analytics.report(request.user.workspace, start, end, campaign))


class WebhookLogViewSet(ReadOnlyWorkspaceViewSet):
    model = WebhookEvent
    serializer_class = WebhookSerializer
    read_permissions = ("integrations",)

    def get_queryset(self):
        return super().get_queryset()[:100]


class ApiLogViewSet(ReadOnlyWorkspaceViewSet):
    model = ApiLog
    serializer_class = ApiLogSerializer
    read_permissions = ("integrations",)

    def get_queryset(self):
        return super().get_queryset()[:200]


# Webhook receiver


@csrf_exempt
def meta_webhook(request):
    """Checks the signature, saves the event, answers at once. A worker does the rest."""
    if request.method == "GET":
        expected = settings.META_WEBHOOK_VERIFY_TOKEN
        given = request.GET.get("hub.verify_token", "")
        if expected and request.GET.get("hub.mode") == "subscribe" and hmac.compare_digest(given.encode(), expected.encode()):
            return HttpResponse(request.GET.get("hub.challenge", ""), content_type="text/plain")
        return HttpResponseForbidden()
    if request.method != "POST":
        return HttpResponse(status=405)
    secret = settings.META_APP_SECRET
    digest = "sha256=" + hmac.new(secret.encode(), request.body, hashlib.sha256).hexdigest()
    if not secret or not hmac.compare_digest(digest.encode(), request.headers.get("X-Hub-Signature-256", "").encode()):
        return HttpResponseForbidden()
    try:
        ids = services.store_webhook(json.loads(request.body))
    except (ValueError, AttributeError, TypeError):
        return HttpResponseBadRequest()
    for event_id in ids:
        try:
            process_webhook.delay(event_id)
        except OSError:
            break  # the broker is down; the scheduler picks saved events up later
    return HttpResponse("ok")


# For ERPNext, POS and other software


class ExternalView(APIView):
    authentication_classes = [ApiKeyAuth]
    permission_classes = [IsApiClient]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "external"


class ExternalMessagesView(ExternalView):
    @extend_schema(request=ExternalMessageSerializer, responses={202: dict}, summary="Send a template message")
    def post(self, request):
        s = ExternalMessageSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        d, ws = s.validated_data, request.user.workspace
        phone = normalize_phone(d["to"])
        if not phone:
            raise ValidationError({"to": "Use a phone number with country code."})
        services.default_account(ws)
        t = Template.objects.filter(workspace=ws, name=d["template"], language=d["language"]).first()
        if not t:
            raise ValidationError({"template": "No template has this name and language."})
        media = get_object_or_404(MediaFile, workspace=ws, pk=d["media_id"]) if d.get("media_id") else None
        check_template(t, d["values"], media)
        with transaction.atomic():
            contact, _ = Contact.objects.get_or_create(workspace=ws, phone=phone, defaults={"name": d.get("name") or phone})
            if contact.opt_in == "opted_out" or (t.category == "marketing" and contact.opt_in != "opted_in"):
                raise Conflict("This contact has not agreed to these messages.")
            conversation, _ = Conversation.objects.get_or_create(contact=contact, defaults={"workspace": ws})
            m = services.queue_message(conversation, type_="template", template=t, values=d["values"], media=media)
        return Response({"id": str(m.pk), "status": "queued"}, status=202)


class ExternalMessageStatusView(ExternalView):
    @extend_schema(responses=dict, summary="Check a message")
    def get(self, request, pk):
        m = get_object_or_404(Message, workspace=request.user.workspace, pk=pk, direction="out")
        return Response({"id": str(m.pk), "status": m.status, "error": m.error})


class ExternalContactsView(ExternalView):
    @extend_schema(request=ExternalContactSerializer, responses=dict, summary="Create or update a contact")
    def post(self, request):
        s = ExternalContactSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        d, ws = dict(s.validated_data), request.user.workspace
        phone = normalize_phone(d.pop("phone"))
        if not phone:
            raise ValidationError({"phone": "Use a phone number with country code."})
        opt_in = d.pop("opt_in", None)
        try:
            with transaction.atomic():
                contact, created = Contact.objects.select_for_update().get_or_create(workspace=ws, phone=phone, defaults={"name": d["name"]})
                # Someone who opted out on WhatsApp cannot be opted back in by another system.
                if opt_in is not None and contact.opt_in != "opted_out":
                    contact.opt_in, contact.opt_in_at = ("opted_in", timezone.now()) if opt_in else ("opted_out", None)
                contact.tags = list(dict.fromkeys([*contact.tags, *d.pop("tags", [])]))
                contact.custom_fields = {**contact.custom_fields, **d.pop("custom_fields", {})}
                for k, v in d.items():
                    setattr(contact, k, v)
                contact.save()
        except IntegrityError as e:
            raise Conflict("This contact is being changed. Try again.") from e
        broadcast(ws.pk, "contacts")
        return Response({"id": str(contact.pk), "created": created}, status=201 if created else 200)
