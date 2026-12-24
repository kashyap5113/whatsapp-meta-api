from dataclasses import dataclass
from datetime import timedelta

from django.utils import timezone
from drf_spectacular.extensions import OpenApiAuthenticationExtension
from rest_framework.authentication import BaseAuthentication, SessionAuthentication, get_authorization_header
from rest_framework.exceptions import AuthenticationFailed

from .models import ApiKey


class SessionAuth(SessionAuthentication):
    # Gives anonymous requests a 401, so the app knows to show the sign-in page.
    def authenticate_header(self, request):
        return "Session"


@dataclass
class ApiPrincipal:
    """An external system. It only has access to the external endpoints."""

    key: ApiKey
    is_authenticated = True
    is_active = True
    permissions = ()

    @property
    def workspace(self):
        return self.key.workspace

    @property
    def pk(self):
        return self.key.pk


class ApiKeyAuth(BaseAuthentication):
    def authenticate(self, request):
        scheme, _, raw = get_authorization_header(request).decode("latin-1").partition(" ")
        if scheme.lower() != "bearer" or not raw:
            return None
        key = ApiKey.objects.select_related("workspace").filter(key_hash=ApiKey.digest(raw.strip())).first()
        if not key:
            raise AuthenticationFailed("This API key is not valid.")
        now = timezone.now()
        if not key.last_used_at or now - key.last_used_at > timedelta(minutes=1):
            ApiKey.objects.filter(pk=key.pk).update(last_used_at=now)
        return ApiPrincipal(key), key

    def authenticate_header(self, request):
        return "Bearer"


class ApiKeyScheme(OpenApiAuthenticationExtension):
    target_class = "core.auth.ApiKeyAuth"
    name = "ApiKey"

    def get_security_definition(self, auto_schema):
        return {"type": "http", "scheme": "bearer"}


class SessionScheme(OpenApiAuthenticationExtension):
    target_class = "core.auth.SessionAuth"
    name = "Session"

    def get_security_definition(self, auto_schema):
        return {"type": "apiKey", "in": "cookie", "name": "sessionid"}
