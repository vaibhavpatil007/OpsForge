"""
Django admin login with OpsForge accounts.

An OpsForge user with role ADMIN can sign in to /admin with the same email and
password as the web app. The password is checked against the bcrypt hash the
Node API stored; a matching Django staff user (in the separate "django" schema)
is created or updated on each successful login. Learners cannot sign in here.
"""
from __future__ import annotations

import bcrypt
from django.contrib.auth import get_user_model
from django.contrib.auth.backends import BaseBackend

from .models import AppUser


class OpsForgeAdminBackend(BaseBackend):
    def authenticate(self, request, username=None, password=None, **kwargs):
        if not username or not password:
            return None
        account = AppUser.objects.filter(email__iexact=username.strip()).first()
        if account is None or account.role != "ADMIN":
            return None
        try:
            ok = bcrypt.checkpw(password.encode(), account.password_hash.encode())
        except ValueError:
            return None
        if not ok:
            return None
        User = get_user_model()
        user, _ = User.objects.get_or_create(username=account.email.lower(), defaults={"email": account.email})
        changed = False
        for attr, value in (("is_staff", True), ("is_superuser", True), ("is_active", True), ("email", account.email)):
            if getattr(user, attr) != value:
                setattr(user, attr, value)
                changed = True
        if user.has_usable_password():
            user.set_unusable_password()  # the OpsForge password stays the only one
            changed = True
        if changed:
            user.save()
        return user

    def get_user(self, user_id):
        User = get_user_model()
        try:
            user = User.objects.get(pk=user_id)
        except User.DoesNotExist:
            return None
        # Demoted or deleted in OpsForge → the Django session stops working too.
        if not user.has_usable_password() and not AppUser.objects.filter(email__iexact=user.username, role="ADMIN").exists():
            return None
        return user
