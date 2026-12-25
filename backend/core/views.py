from django.conf import settings
from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.tokens import default_token_generator
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.mail import send_mail
from django.db import connection, transaction
from django.http import JsonResponse
from django.utils.decorators import method_decorator
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from drf_spectacular.utils import extend_schema
from rest_framework import mixins, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from .api import WorkspaceMixin
from .models import Activity, ApiKey, Notification, Role, User, Workspace
from .permissions import IsMember
from .realtime import broadcast
from .serializers import (
    ActivitySerializer,
    ApiKeySerializer,
    EmailSerializer,
    LoginSerializer,
    NotificationSerializer,
    PermissionMatrixSerializer,
    RegisterSerializer,
    SetPasswordSerializer,
    SettingsSerializer,
    TeamSerializer,
)


def check_password_rules(password, user=None):
    try:
        validate_password(password, user)
    except DjangoValidationError as e:
        raise ValidationError({"password": e.messages}) from e


def start_session(request, user):
    login(request, user)
    minutes = user.workspace.settings.get("security", {}).get("sessionTimeout", 480)
    request.session.set_expiry(minutes * 60)


def me(user):
    ws = user.workspace
    return {
        "user": TeamSerializer(user).data,
        "permissions": user.permissions,
        "workspace": {"id": str(ws.pk), "name": ws.name, "isDemo": ws.is_demo, "settings": ws.settings, "permissions": ws.permissions},
        "meta": {"appId": settings.META_APP_ID, "configId": settings.META_CONFIG_ID, "graphVersion": settings.META_GRAPH_VERSION},
    }


def send_password_link(user, subject, intro):
    uid = urlsafe_base64_encode(force_bytes(user.pk))
    link = f"{settings.APP_URL}/set-password?uid={uid}&token={default_token_generator.make_token(user)}"
    send_mail(subject, f"{intro}\n\n{link}\n\nIf you did not expect this email, you can ignore it.", None, [user.email])


class PublicAuthView(APIView):
    """Open to visitors, so it is rate limited and checks CSRF itself."""

    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    @method_decorator(csrf_protect)
    def dispatch(self, *args, **kwargs):
        return super().dispatch(*args, **kwargs)

    def read(self, request, serializer):
        s = serializer(data=request.data)
        s.is_valid(raise_exception=True)
        return s.validated_data


@method_decorator(ensure_csrf_cookie, name="dispatch")
class SessionView(APIView):
    """Who is signed in. Also sets the CSRF cookie."""

    permission_classes = [AllowAny]

    @extend_schema(responses=dict)
    def get(self, request):
        return Response(me(request.user) if isinstance(request.user, User) else {"user": None, "allowSignup": settings.ALLOW_SIGNUP})


class LoginView(PublicAuthView):
    @extend_schema(request=LoginSerializer, responses=dict)
    def post(self, request):
        data = self.read(request, LoginSerializer)
        user = authenticate(request, username=data["login"].lower(), password=data["password"])
        if not user:
            raise ValidationError({"password": "The sign-in details are not right."})
        start_session(request._request, user)
        return Response(me(user))


class RegisterView(PublicAuthView):
    @extend_schema(request=RegisterSerializer, responses=dict)
    def post(self, request):
        if not settings.ALLOW_SIGNUP:
            raise PermissionDenied("Sign-up is closed. Ask an admin for an invite.")
        data = self.read(request, RegisterSerializer)
        email = data["email"].lower()
        if User.objects.filter(email__iexact=email).exists():
            raise ValidationError({"email": "This email already has an account."})
        check_password_rules(data["password"], User(email=email, name=data["name"]))
        with transaction.atomic():
            ws = Workspace.objects.create(name=data["businessName"])
            user = User.objects.create_user(email, data["password"], name=data["name"], workspace=ws, role=Role.SUPER_ADMIN)
        start_session(request._request, user)
        return Response(me(user), status=201)


class ForgotPasswordView(PublicAuthView):
    @extend_schema(request=EmailSerializer, responses={204: None})
    def post(self, request):
        user = User.objects.filter(email__iexact=self.read(request, EmailSerializer)["email"], is_active=True).first()
        if user:
            send_password_link(user, "Reset your SkyERP password", "Choose a new password with this link:")
        return Response(status=204)  # the same answer either way, so accounts cannot be guessed


class SetPasswordView(PublicAuthView):
    """Finishes both invites and password resets."""

    @extend_schema(request=SetPasswordSerializer, responses=dict)
    def post(self, request):
        data = self.read(request, SetPasswordSerializer)
        try:
            user = User.objects.get(pk=force_str(urlsafe_base64_decode(data["uid"])), is_active=True)
        except (User.DoesNotExist, ValueError, DjangoValidationError):
            user = None
        if not user or not default_token_generator.check_token(user, data["token"]):
            raise ValidationError({"token": "This link has expired. Ask for a new one."})
        check_password_rules(data["password"], user)
        user.set_password(data["password"])
        user.save()
        start_session(request._request, user)
        return Response(me(user))


class LogoutView(APIView):
    permission_classes = [IsMember]

    @extend_schema(request=None, responses={204: None})
    def post(self, request):
        logout(request._request)
        return Response(status=204)


class SettingsView(APIView):
    write_permission = "integrations"

    def get_permissions(self):
        # Rates and business hours are day-to-day choices for campaign managers too.
        if set(self.request.data) <= {"messages"} and isinstance(self.request.user, User):
            self.write_permission = "campaigns"
        return super().get_permissions()

    @extend_schema(request=SettingsSerializer, responses=dict)
    def patch(self, request):
        s = SettingsSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        with transaction.atomic():
            ws = Workspace.objects.select_for_update().get(pk=request.user.workspace_id)
            data = dict(s.validated_data)
            ws.name = data.pop("name", ws.name)
            ws.settings = {**ws.settings, **data}
            ws.save()
        broadcast(ws.pk, "session")
        return Response({"name": ws.name, "settings": ws.settings})


class PermissionsView(APIView):
    write_permission = "team"

    @extend_schema(request=PermissionMatrixSerializer, responses=dict)
    def put(self, request):
        if request.user.role != Role.SUPER_ADMIN:
            raise PermissionDenied("Only a Super Admin can change role permissions.")
        s = PermissionMatrixSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        with transaction.atomic():
            ws = Workspace.objects.select_for_update().get(pk=request.user.workspace_id)
            ws.permissions = {**ws.permissions, s.validated_data["role"]: s.validated_data["permissions"]}
            ws.save()
        broadcast(ws.pk, "session")
        return Response(ws.permissions)


class TeamViewSet(WorkspaceMixin, viewsets.ModelViewSet):
    model = User
    serializer_class = TeamSerializer
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]
    read_permissions = ()
    write_permission = "team"

    def get_queryset(self):
        return super().get_queryset().select_related("workspace").order_by("name")

    def guard(self, target=None, role=None):
        """Only a Super Admin may create, change or remove a Super Admin."""
        mine = self.request.user.role == Role.SUPER_ADMIN
        if not mine and (role == Role.SUPER_ADMIN or (target and target.role == Role.SUPER_ADMIN)):
            raise PermissionDenied("Only a Super Admin can do this.")

    def perform_create(self, serializer):
        self.guard(role=serializer.validated_data.get("role"))
        user = User(workspace=self.workspace, **serializer.validated_data)
        user.set_unusable_password()
        user.save()
        serializer.instance = user
        self.send_invite(user)

    def send_invite(self, user):
        send_password_link(user, f"Join {self.workspace.name} on SkyERP", f"{self.request.user.name} invited you. Set your password to join:")

    def perform_update(self, serializer):
        target, data = serializer.instance, serializer.validated_data
        self.guard(target, data.get("role"))
        if target.pk == self.request.user.pk and data.get("role", target.role) != target.role:
            raise PermissionDenied("You cannot change your own role.")
        serializer.save()
        broadcast(self.workspace.pk, "team")

    def perform_destroy(self, instance):
        self.guard(instance)
        if instance.pk == self.request.user.pk:
            raise PermissionDenied("You cannot remove yourself.")
        instance.delete()
        broadcast(self.workspace.pk, "team")

    @extend_schema(request=None)
    @action(detail=True, methods=["post"])
    def invite(self, request, pk=None):
        user = self.get_object()
        if user.has_usable_password():
            raise ValidationError("This person has already joined.")
        self.send_invite(user)
        return Response(status=204)

    @action(detail=True, methods=["post"])
    def activate(self, request, pk=None):
        return self.set_active(True)

    @action(detail=True, methods=["post"])
    def deactivate(self, request, pk=None):
        return self.set_active(False)

    def set_active(self, on):
        user = self.get_object()
        self.guard(user)
        if user.pk == self.request.user.pk:
            raise PermissionDenied("You cannot deactivate yourself.")
        user.is_active = on
        user.save(update_fields=["is_active"])
        if not on:
            from crm.models import Conversation

            Conversation.objects.filter(assigned_to=user).update(assigned_to=None)
        broadcast(self.workspace.pk, "team", "conversations")
        return Response(TeamSerializer(user).data)


class ApiKeyViewSet(WorkspaceMixin, mixins.ListModelMixin, mixins.DestroyModelMixin, viewsets.GenericViewSet):
    model = ApiKey
    serializer_class = ApiKeySerializer
    read_permissions = ("integrations",)
    write_permission = "integrations"

    def get_queryset(self):
        return super().get_queryset().order_by("-created_at")

    def create(self, request):
        s = self.get_serializer(data=request.data)
        s.is_valid(raise_exception=True)
        key, raw = ApiKey.issue(self.workspace, s.validated_data["name"])
        return Response({**self.get_serializer(key).data, "key": raw}, status=201)


class ActivityViewSet(WorkspaceMixin, mixins.ListModelMixin, viewsets.GenericViewSet):
    model = Activity
    serializer_class = ActivitySerializer
    read_permissions = ()

    def get_queryset(self):
        return super().get_queryset()[:20]


class NotificationViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    serializer_class = NotificationSerializer
    permission_classes = [IsMember]
    queryset = Notification.objects.none()

    def get_queryset(self):
        return Notification.objects.filter(user=self.request.user)[:30]

    @extend_schema(request=None, responses={204: None})
    @action(detail=False, methods=["post"])
    def read(self, request):
        unread = Notification.objects.filter(user=request.user, read=False)
        if request.data.get("id"):
            unread = unread.filter(pk=request.data["id"])
        unread.update(read=True)
        return Response(status=204)


def health(request):
    with connection.cursor() as cursor:
        cursor.execute("select 1")
    return JsonResponse({"status": "ok"})


def metrics(request):
    """Scraped by Prometheus inside the Docker network. Nginx does not expose it."""
    from django_prometheus.exports import ExportToDjangoView

    return ExportToDjangoView(request)

