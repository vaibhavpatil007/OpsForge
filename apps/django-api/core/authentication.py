"""
Authentication shared with the Node API.

* ``JWTAuthentication`` – the web app's ``dl_token`` cookie or an
  ``Authorization: Bearer <token>`` header. Tokens are HS256 JWTs signed with the
  shared ``JWT_SECRET`` (issuer "dockerlab"), so one login works for both APIs.
* ``AdminSessionAuthentication`` – a Django admin session (staff user created by
  ``OpsForgeAdminBackend``) also works in the browsable API.

Both resolve to an ``OpsForgePrincipal`` that carries the OpsForge user id and role.
"""
from __future__ import annotations

import time
from dataclasses import dataclass

import jwt
from django.conf import settings
from rest_framework import authentication, exceptions

from .models import AppUser


@dataclass(frozen=True)
class OpsForgePrincipal:
    id: str
    email: str
    role: str

    is_authenticated = True
    is_anonymous = False

    @property
    def pk(self) -> str:  # used by DRF throttling and logging
        return self.id

    @property
    def is_admin(self) -> bool:
        return self.role == "ADMIN"

    def __str__(self) -> str:
        return self.email


def sign_token(user: AppUser) -> str:
    now = int(time.time())
    payload = {"sub": user.id, "email": user.email, "role": user.role, "iat": now, "exp": now + settings.JWT_TTL_SECONDS, "iss": settings.JWT_ISSUER}
    return jwt.encode(payload, settings.JWT_SECRET, algorithm="HS256")


def verify_token(token: str) -> OpsForgePrincipal | None:
    try:
        p = jwt.decode(token, settings.JWT_SECRET, algorithms=["HS256"], issuer=settings.JWT_ISSUER, options={"require": ["sub", "exp"]})
    except jwt.PyJWTError:
        return None
    return OpsForgePrincipal(id=str(p["sub"]), email=str(p.get("email", "")), role="ADMIN" if p.get("role") == "ADMIN" else "LEARNER")


class JWTAuthentication(authentication.BaseAuthentication):
    keyword = "Bearer"

    def authenticate(self, request):
        header = authentication.get_authorization_header(request).decode("latin-1")
        token = None
        if header:
            parts = header.split()
            if len(parts) != 2 or parts[0] != self.keyword:
                raise exceptions.AuthenticationFailed("Use: Authorization: Bearer <token>")
            token = parts[1]
        else:
            token = request.COOKIES.get(settings.JWT_COOKIE)
        if not token:
            return None
        principal = verify_token(token)
        if principal is None:
            if header:
                raise exceptions.AuthenticationFailed("Invalid or expired token")
            return None  # stale cookie: treat as anonymous
        return principal, token

    def authenticate_header(self, request):
        return self.keyword


class AdminSessionAuthentication(authentication.SessionAuthentication):
    """Lets an admin signed in to /admin use the browsable API as their OpsForge account."""

    def authenticate(self, request):
        result = super().authenticate(request)
        if result is None:
            return None
        django_user, _ = result
        account = AppUser.objects.filter(email__iexact=django_user.get_username()).first()
        if account is None:
            return None
        return OpsForgePrincipal(id=account.id, email=account.email, role=account.role), None
