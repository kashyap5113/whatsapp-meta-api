from rest_framework.permissions import SAFE_METHODS, BasePermission

from .models import User


class HasWorkspacePermission(BasePermission):
    """
    Views declare who may use them:
      write_permission  the permission needed to change data
      read_permissions  any one of these allows reading; an empty tuple allows every member
    A view that declares neither is closed.
    """

    message = "Your role does not allow this."

    def has_permission(self, request, view):
        user = request.user
        if not isinstance(user, User) or not user.is_authenticated:
            return False
        write = getattr(view, "write_permission", None)
        read = getattr(view, "read_permissions", None)
        granted = user.permissions
        if request.method in SAFE_METHODS and read is not None:
            return not read or any(p in granted for p in read)
        return write is not None and write in granted


class IsMember(BasePermission):
    """Any signed-in member, for data about themselves."""

    def has_permission(self, request, view):
        return isinstance(request.user, User) and request.user.is_authenticated


class IsApiClient(BasePermission):
    def has_permission(self, request, view):
        from .auth import ApiPrincipal

        return isinstance(request.user, ApiPrincipal)
