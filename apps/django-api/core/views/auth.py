from __future__ import annotations

import bcrypt
from django.conf import settings
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from ..authentication import sign_token
from ..models import AppUser
from ..serializers import TokenRequestSerializer, TokenResponseSerializer

# Compared against when the email is unknown, so response time doesn't reveal which emails exist.
_DUMMY_HASH = bcrypt.hashpw(b"not-a-real-password", bcrypt.gensalt(rounds=12))


class TokenView(APIView):
    """Exchange email + password for a bearer token (same JWT as the web app's cookie)."""

    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_scope = "token"

    @extend_schema(request=TokenRequestSerializer, responses={200: TokenResponseSerializer}, tags=["auth"])
    def post(self, request):
        body = TokenRequestSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        email = body.validated_data["email"].strip().lower()
        password = body.validated_data["password"].encode()
        user = AppUser.objects.filter(email=email).first()
        stored = user.password_hash.encode() if user else _DUMMY_HASH
        try:
            ok = bcrypt.checkpw(password, stored)
        except ValueError:
            ok = False
        if not user or not ok:
            return Response({"error": "Invalid email or password"}, status=status.HTTP_401_UNAUTHORIZED)
        return Response(
            {
                "token": sign_token(user),
                "token_type": "Bearer",
                "expires_in": settings.JWT_TTL_SECONDS,
                "user": {"id": user.id, "email": user.email, "role": user.role},
            }
        )


class MeView(APIView):
    @extend_schema(tags=["auth"], responses={200: dict})
    def get(self, request):
        user = AppUser.objects.select_related("profile").filter(pk=request.user.id).first()
        if user is None:
            return Response({"error": "Account no longer exists"}, status=status.HTTP_401_UNAUTHORIZED)
        profile = getattr(user, "profile", None)
        return Response(
            {
                "id": user.id,
                "email": user.email,
                "role": user.role,
                "display_name": profile.display_name if profile else None,
                "created_at": user.created_at,
                "last_login_at": user.last_login_at,
            }
        )
