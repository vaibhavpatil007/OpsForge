from rest_framework.permissions import SAFE_METHODS, BasePermission

from .authentication import OpsForgePrincipal


class IsOpsForgeUser(BasePermission):
    """Any signed-in OpsForge user (learner or admin)."""

    message = "Sign in first: use the web app, or POST /api/auth/token and send Authorization: Bearer <token>."

    def has_permission(self, request, view):
        return isinstance(request.user, OpsForgePrincipal)


class IsOpsForgeAdmin(BasePermission):
    message = "Administrator role required."

    def has_permission(self, request, view):
        return isinstance(request.user, OpsForgePrincipal) and request.user.is_admin


class ReadOnly(BasePermission):
    def has_permission(self, request, view):
        return request.method in SAFE_METHODS
