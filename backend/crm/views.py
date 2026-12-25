import json

from django.core.exceptions import ValidationError as InvalidValue
from django.db import transaction
from django.db.models import Count, F, Q
from django.http import FileResponse, HttpResponse, HttpResponseRedirect
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import mixins, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.generics import get_object_or_404
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response

from core.api import Pagination, WorkspaceMixin, WorkspaceViewSet
from core.errors import Conflict
from core.realtime import broadcast
from core.services import log_activity

from . import spreadsheets
from .media import INLINE, check_upload
from .models import Contact, Conversation, Group, MediaFile, Message
from .serializers import BulkSerializer, ContactSerializer, ConversationDetailSerializer, ConversationSerializer, GroupSerializer, MediaSerializer, MessageSerializer, SendSerializer

SORTS = {"name": "name", "optIn": "opt_in", "last": "last_message_at", "created": "created_at"}


class ContactViewSet(WorkspaceViewSet):
    model = Contact
    serializer_class = ContactSerializer
    pagination_class = Pagination
    read_permissions = ("contacts", "inbox", "campaigns")
    write_permission = "contacts"

    def get_queryset(self):
        qs, p = super().get_queryset(), self.request.query_params if self.request else {}
        if self.detail:
            return qs
        if q := p.get("q", "").strip():
            digits = "".join(c for c in q if c.isdigit())
            match = Q(name__icontains=q) | Q(email__icontains=q)
            qs = qs.filter(match | Q(phone__contains=digits) if len(digits) > 2 else match)
        if p.get("tag"):
            qs = qs.filter(tags__contains=[p["tag"]])
        if p.get("group"):
            try:
                qs = qs.filter(groups=p["group"])
            except InvalidValue as e:
                raise ValidationError({"group": "Unknown group."}) from e
        if p.get("optIn"):
            qs = qs.filter(opt_in=p["optIn"])
        if p.get("status"):
            qs = qs.filter(status=p["status"])
        sort = p.get("sort", "-last")
        field = SORTS.get(sort.lstrip("-"), "created_at")
        order = F(field).desc(nulls_last=True) if sort.startswith("-") else F(field).asc(nulls_last=True)
        return qs.order_by(order, "pk")

    def perform_create(self, serializer):
        super().perform_create(serializer)
        log_activity(self.workspace, "contact", f"{serializer.instance.name} added", "/contacts")
        broadcast(self.workspace.pk, "contacts")

    def perform_update(self, serializer):
        serializer.save()
        broadcast(self.workspace.pk, "contacts", "conversations")

    def perform_destroy(self, instance):
        instance.delete()
        broadcast(self.workspace.pk, "contacts", "conversations", "groups")

    @extend_schema(responses=dict)
    @action(detail=False)
    def summary(self, request):
        """Counts and tags for filters."""
        qs = Contact.objects.filter(workspace=self.workspace)
        tags = sorted({t for row in qs.values_list("tags", flat=True).distinct() for t in row}, key=str.lower)
        return Response({**qs.aggregate(total=Count("pk"), optedIn=Count("pk", filter=Q(opt_in="opted_in"))), "tags": tags})

    @extend_schema(request=BulkSerializer, responses=dict)
    @action(detail=False, methods=["post"])
    def bulk(self, request):
        """Tags, groups or deletes chosen contacts, or everyone matching the filters in the query string."""
        s = BulkSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        qs = self.get_queryset() if d["all"] else Contact.objects.filter(workspace=self.workspace, pk__in=d["ids"])
        count = qs.count()
        if d["action"] == "delete":
            qs.order_by().delete()
        elif d["action"] == "group":
            group = get_object_or_404(Group, workspace=self.workspace, pk=d["group"])
            group.contacts.add(*qs.order_by().values_list("pk", flat=True))
        else:
            changed = []
            for c in qs.only("pk", "tags"):
                c.tags = list(dict.fromkeys([*c.tags, *(t.strip() for t in d["tags"] if t.strip())]))
                changed.append(c)
            Contact.objects.bulk_update(changed, ["tags"], batch_size=1000)
        broadcast(self.workspace.pk, "contacts", "conversations", "groups")
        return Response({"count": count})

    @extend_schema(request=OpenApiTypes.OBJECT, responses=dict)
    @action(detail=False, methods=["post"], url_path="import", parser_classes=[MultiPartParser])
    def import_file(self, request):
        """Send `commit=1` to save. Without it, the response only describes what would happen."""
        if "file" not in request.FILES:
            raise ValidationError({"file": "Choose a file."})
        df = spreadsheets.read_sheet(request.FILES["file"])
        try:
            columns = {k: int(v) for k, v in json.loads(request.data["columns"]).items()} if request.data.get("columns") else spreadsheets.guess(list(df.columns))
        except (ValueError, AttributeError) as e:
            raise ValidationError({"columns": "Choose the columns again."}) from e
        head = {"head": list(df.columns), "columns": columns}
        if columns.get("phone", -1) < 0:
            return Response({**head, "new": 0, "duplicates": 0, "invalid": 0, "matched": 0})
        result = spreadsheets.plan(self.workspace, df, columns, request.data.get("allOptedIn") == "1")
        out = {**head, "new": len(result["new"]), "duplicates": result["duplicates"], "invalid": result["invalid"], "matched": len(result["matched"])}
        if request.data.get("commit") == "1":
            out["ids"] = spreadsheets.save(self.workspace, result)
            if result["new"]:
                log_activity(self.workspace, "contact", f"{len(result['new']):,} contact{'' if len(result['new']) == 1 else 's'} imported", "/contacts")
            broadcast(self.workspace.pk, "contacts")
        return Response(out)

    @extend_schema(responses=OpenApiTypes.BINARY)
    @action(detail=False)
    def export(self, request):
        """The current filters apply. Pass `ids` to export chosen contacts, and `type=xlsx` for Excel."""
        qs = self.get_queryset()
        if request.query_params.get("ids"):
            try:
                qs = Contact.objects.filter(workspace=self.workspace, pk__in=request.query_params["ids"].split(","))
            except Exception as e:
                raise ValidationError({"ids": "Unknown contacts."}) from e
        kind = "xlsx" if request.query_params.get("type") == "xlsx" else "csv"
        content, mime = spreadsheets.export(qs, kind)
        return HttpResponse(content, content_type=mime, headers={"Content-Disposition": f'attachment; filename="contacts.{kind}"'})


class GroupViewSet(WorkspaceViewSet):
    model = Group
    serializer_class = GroupSerializer
    read_permissions = ("contacts", "campaigns")
    write_permission = "contacts"

    def get_queryset(self):
        can_receive = Q(contacts__opt_in=Contact.OptIn.OPTED_IN, contacts__status=Contact.Status.ACTIVE)
        return super().get_queryset().annotate(contact_count=Count("contacts"), reachable_count=Count("contacts", filter=can_receive)).order_by("name")

    def fresh(self, pk):
        return self.get_serializer(self.get_queryset().get(pk=pk)).data

    def retrieve(self, request, *args, **kwargs):
        group = self.get_object()
        return Response({**self.fresh(group.pk), "contactIds": [str(pk) for pk in group.contacts.values_list("pk", flat=True)]})

    def create(self, request, *args, **kwargs):
        s = self.get_serializer(data=request.data)
        s.is_valid(raise_exception=True)
        s.save(workspace=self.workspace)
        broadcast(self.workspace.pk, "groups")
        return Response(self.fresh(s.instance.pk), status=201)

    def update(self, request, *args, **kwargs):
        s = self.get_serializer(self.get_object(), data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        s.save()
        broadcast(self.workspace.pk, "groups", "contacts")
        return Response(self.fresh(s.instance.pk))

    def perform_destroy(self, instance):
        from whatsapp.models import Campaign

        waiting = Campaign.objects.filter(
            workspace=self.workspace, status__in=["scheduled", "paused", "running"], started_at=None, audience__groups__contains=[str(instance.pk)]
        ).first()
        if waiting:
            raise Conflict(f"The campaign {waiting.name} is waiting to send to this group. Cancel it first.")
        instance.delete()
        broadcast(self.workspace.pk, "groups", "contacts")


class ConversationViewSet(WorkspaceMixin, mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.UpdateModelMixin, viewsets.GenericViewSet):
    model = Conversation
    serializer_class = ConversationSerializer
    pagination_class = Pagination
    http_method_names = ["get", "post", "patch", "head", "options"]
    read_permissions = ("inbox",)
    write_permission = "inbox"

    def get_queryset(self):
        qs, p = super().get_queryset().select_related("contact"), self.request.query_params if self.request else {}
        if self.detail:
            return qs
        if q := p.get("q", "").strip():
            qs = qs.filter(Q(contact__name__icontains=q) | Q(contact__phone__contains=q) | Q(messages__text__icontains=q)).distinct()
        if p.get("unread") == "1":
            qs = qs.filter(unread__gt=0)
        if agent := p.get("agent"):
            qs = qs.filter(assigned_to=None) if agent == "none" else qs.filter(assigned_to=agent)
        return qs.order_by(F("last_message_at").desc(nulls_last=True), "pk")

    def get_serializer_class(self):
        return ConversationDetailSerializer if self.action == "retrieve" else ConversationSerializer

    def perform_update(self, serializer):
        serializer.save()
        broadcast(self.workspace.pk, "conversations")

    @extend_schema(request=dict, responses=ConversationSerializer)
    def create(self, request):
        """Opens the conversation with a contact, creating it if needed."""
        contact = get_object_or_404(Contact, workspace=self.workspace, pk=request.data.get("contactId"))
        conversation, _ = Conversation.objects.get_or_create(contact=contact, defaults={"workspace": self.workspace})
        return Response(self.get_serializer(conversation).data)

    @extend_schema(responses=dict)
    @action(detail=False)
    def unread(self, request):
        return Response({"count": Conversation.objects.filter(workspace=self.workspace, unread__gt=0).count()})

    @extend_schema(request=None, responses={204: None})
    @action(detail=True, methods=["post"])
    def read(self, request, pk=None):
        c = self.get_object()
        if c.unread:
            Conversation.objects.filter(pk=c.pk).update(unread=0)
            broadcast(self.workspace.pk, "conversations")
        return Response(status=204)

    @extend_schema(methods=["GET"], responses=MessageSerializer(many=True))
    @extend_schema(methods=["POST"], request=SendSerializer, responses=MessageSerializer)
    @action(detail=True, methods=["get", "post"], parser_classes=[JSONParser, MultiPartParser, FormParser])
    def messages(self, request, pk=None):
        conversation = self.get_object()
        if request.method == "POST":
            return self.send(request, conversation)
        qs = conversation.messages.select_related("media")
        if before := request.query_params.get("before"):
            anchor = get_object_or_404(conversation.messages, pk=before)
            qs = qs.filter(created_at__lt=anchor.created_at)
        page = list(qs.order_by("-created_at")[:51])
        return Response({"hasMore": len(page) > 50, "results": MessageSerializer(page[:50][::-1], many=True).data})

    def send(self, request, conversation):
        from whatsapp.models import Template
        from whatsapp.services import default_account, queue_message, window_open

        s = SendSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        default_account(self.workspace)  # refuses early when nothing is connected
        with transaction.atomic():
            if d.get("templateId"):
                t = get_object_or_404(Template, workspace=self.workspace, pk=d["templateId"])
                media = get_object_or_404(MediaFile, workspace=self.workspace, pk=d["mediaId"]) if d.get("mediaId") else None
                check_template(t, d["values"], media)
                m = queue_message(conversation, type_="template", template=t, values=d["values"], media=media, user=request.user)
            else:
                if not window_open(conversation):
                    raise Conflict("More than 24 hours since their last message. Send a template instead.")
                media, kind = None, "text"
                if d.get("file"):
                    mime, kind = check_upload(d["file"])
                    media = MediaFile.objects.create(workspace=self.workspace, name=d["file"].name[:200], kind=kind, mime=mime, size=d["file"].size, file=d["file"], in_library=False)
                m = queue_message(conversation, type_=kind, text=d["text"].strip(), media=media, user=request.user)
        m.refresh_from_db()
        return Response(MessageSerializer(m).data, status=201)


def check_template(t, values, media=None):
    if t.status != "approved" or t.source != "meta":
        raise ValidationError({"templateId": "Only templates approved by Meta can be sent."})
    if t.unsupported:
        raise ValidationError({"templateId": t.unsupported})
    if len(values) != t.variable_count or not all(v.strip() for v in values):
        raise ValidationError({"values": f"This template needs {t.variable_count} values."})
    if t.header_type in {"image", "video", "document"} and (not media or media.kind != t.header_type):
        raise ValidationError({"mediaId": f"Choose the {t.header_type} to send."})


class MediaViewSet(WorkspaceMixin, mixins.ListModelMixin, mixins.DestroyModelMixin, viewsets.GenericViewSet):
    model = MediaFile
    serializer_class = MediaSerializer
    parser_classes = [MultiPartParser]
    read_permissions = ()
    write_permission = "templates"

    def get_queryset(self):
        qs = super().get_queryset()
        return qs if self.detail else qs.filter(in_library=True).order_by("-created_at")

    @extend_schema(request=OpenApiTypes.OBJECT, responses=MediaSerializer)
    def create(self, request):
        upload = request.FILES.get("file")
        if not upload:
            raise ValidationError({"file": "Choose a file."})
        mime, kind = check_upload(upload)
        m = MediaFile.objects.create(workspace=self.workspace, name=upload.name[:200], kind=kind, mime=mime, size=upload.size, file=upload)
        broadcast(self.workspace.pk, "media")
        return Response(MediaSerializer(m).data, status=201)

    def perform_destroy(self, instance):
        file, name = instance.file, instance.file.name
        if not instance.in_library or Message.objects.filter(media=instance).exists():
            raise Conflict("This file is used in a conversation.")
        instance.delete()
        transaction.on_commit(lambda: file.storage.delete(name))
        broadcast(self.workspace.pk, "media")

    @extend_schema(responses=OpenApiTypes.BINARY)
    @action(detail=True)
    def content(self, request, pk=None):
        m = self.get_object()
        if not m.in_library and "inbox" not in request.user.permissions:
            self.permission_denied(request, "Your role does not allow this.")
        from django.conf import settings

        inline = m.mime in INLINE and "download" not in request.query_params
        if settings.S3_BUCKET:
            from urllib.parse import quote

            kind = "inline" if inline else "attachment"
            url = m.file.storage.url(m.file.name, parameters={"ResponseContentDisposition": f"{kind}; filename*=UTF-8''{quote(m.name)}", "ResponseContentType": m.mime})
            return HttpResponseRedirect(url)
        res = FileResponse(m.file.open("rb"), as_attachment=not inline, filename=m.name, content_type=m.mime)
        res["Content-Security-Policy"] = "sandbox; default-src 'none'"
        res["Cache-Control"] = "private, max-age=3600"
        return res
