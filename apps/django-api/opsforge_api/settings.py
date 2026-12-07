"""
Settings for the OpsForge Python API.

This Django project runs *alongside* the Node API and shares its PostgreSQL
database:

* OpsForge tables live in the ``public`` schema and are owned by Prisma
  (packages/db). Django maps them with ``managed = False`` models and never
  creates, alters or drops them.
* Django's own tables (auth, admin, sessions, contenttypes) go into a separate
  ``django`` schema, so Prisma's migration drift detection on ``public`` is
  unaffected. ``python manage.py bootstrap`` creates that schema and migrates.
* Authentication reuses the Node API's JWT (cookie ``dl_token`` or
  ``Authorization: Bearer``), signed with the same ``JWT_SECRET``.

Configuration comes from the repository's root ``.env`` (same file as Node).
"""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = BASE_DIR.parent.parent
load_dotenv(REPO_ROOT / ".env")
load_dotenv(BASE_DIR / ".env", override=True)  # optional local overrides


def _brand_name() -> str:
    """Instance name from brand.config.json (or BRAND_CONFIG) – see docs/REBRANDING.md."""
    path = Path(os.environ.get("BRAND_CONFIG") or REPO_ROOT / "brand.config.json")
    try:
        return str(json.loads(path.read_text(encoding="utf-8")).get("name") or "").strip() or "OpsForge"
    except (OSError, ValueError):
        return "OpsForge"


BRAND_NAME = _brand_name()


def env(name: str, default: str | None = None) -> str | None:
    value = os.environ.get(name)
    if value is None:
        return default
    return value.strip().strip('"').strip("'")


def env_bool(name: str, default: bool) -> bool:
    value = env(name)
    return default if value is None else value.lower() in {"1", "true", "yes", "on"}


JWT_SECRET = env("JWT_SECRET")
if not JWT_SECRET or len(JWT_SECRET) < 16:
    raise RuntimeError("JWT_SECRET must be set (at least 16 characters) in the root .env – the same value the Node API uses.")
JWT_ISSUER = "dockerlab"
JWT_COOKIE = "dl_token"
JWT_TTL_SECONDS = 60 * 60 * 24 * 7

DEBUG = env_bool("DJANGO_DEBUG", True)
# A dedicated key is recommended; for local development it is derived from JWT_SECRET.
SECRET_KEY = env("DJANGO_SECRET_KEY") or hashlib.sha256(f"django:{JWT_SECRET}".encode()).hexdigest()
ALLOWED_HOSTS = [h.strip() for h in (env("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1") or "").split(",") if h.strip()]

WEB_ORIGIN = env("WEB_ORIGIN", "http://localhost:3100")
CORS_ALLOWED_ORIGINS = [WEB_ORIGIN]
CORS_ALLOW_CREDENTIALS = True
CSRF_TRUSTED_ORIGINS = [WEB_ORIGIN, "http://localhost:8000", "http://127.0.0.1:8000"]

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "django.contrib.postgres",
    "corsheaders",
    "rest_framework",
    "drf_spectacular",
    "core",
]

MIDDLEWARE = [
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "opsforge_api.urls"
WSGI_APPLICATION = "opsforge_api.wsgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]


def database_from_url(url: str) -> dict:
    """postgresql://user:pass@host:port/db?schema=public → Django DATABASES entry."""
    u = urlparse(url)
    if u.scheme not in {"postgres", "postgresql"}:
        raise RuntimeError("DATABASE_URL must be a PostgreSQL URL")
    query = parse_qs(u.query)
    app_schema = (query.get("schema") or ["public"])[0]
    return {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": unquote(u.path.lstrip("/")),
        "USER": unquote(u.username or ""),
        "PASSWORD": unquote(u.password or ""),
        "HOST": u.hostname or "127.0.0.1",
        "PORT": str(u.port or 5432),
        # Django's own tables are created in "django" (first on the path);
        # OpsForge tables are found in the Prisma schema.
        "OPTIONS": {"options": f"-c search_path={DJANGO_SCHEMA},{app_schema}"},
        "CONN_MAX_AGE": 60,
        "CONN_HEALTH_CHECKS": True,
    }


DJANGO_SCHEMA = env("DJANGO_DB_SCHEMA", "django") or "django"
DATABASE_URL = env("DATABASE_URL")
if not DATABASE_URL:
    raise RuntimeError("DATABASE_URL must be set in the root .env")
DATABASES = {"default": database_from_url(DATABASE_URL)}

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
]

# Django admin accepts OpsForge ADMIN accounts (same email + password as the web app).
AUTHENTICATION_BACKENDS = [
    "core.backends.OpsForgeAdminBackend",
    "django.contrib.auth.backends.ModelBackend",
]

LANGUAGE_CODE = "en-us"
# Prisma stores DateTime as UTC in "timestamp without time zone" columns, so the
# Python side works with naive UTC datetimes as well.
TIME_ZONE = "UTC"
USE_TZ = False
USE_I18N = True

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "core.authentication.JWTAuthentication",
        "core.authentication.AdminSessionAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": ["core.permissions.IsOpsForgeUser"],
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "DEFAULT_PAGINATION_CLASS": "rest_framework.pagination.LimitOffsetPagination",
    "PAGE_SIZE": 50,
    "DATETIME_FORMAT": "%Y-%m-%dT%H:%M:%S.%fZ",
    "DEFAULT_RENDERER_CLASSES": [
        "rest_framework.renderers.JSONRenderer",
        "rest_framework.renderers.BrowsableAPIRenderer",
    ],
    "DEFAULT_THROTTLE_CLASSES": ["rest_framework.throttling.ScopedRateThrottle"],
    "DEFAULT_THROTTLE_RATES": {"token": "10/min"},
}

SPECTACULAR_SETTINGS = {
    "TITLE": f"{BRAND_NAME} Python API",
    "DESCRIPTION": (
        f"Read and manage {BRAND_NAME} data from Python. Runs next to the Node API on the same database.\n\n"
        "**Authentication**: sign in on the web app (the `dl_token` cookie is shared), or call "
        "`POST /api/auth/token` and send `Authorization: Bearer <token>` – the token also works with the Node API.\n\n"
        "Lab sessions, the terminal and validation stay in the Node API (port 4000)."
    ),
    "VERSION": "1.0.0",
    "SERVE_INCLUDE_SCHEMA": False,
    "SERVE_PERMISSIONS": ["rest_framework.permissions.AllowAny"],  # docs are public; the endpoints are not
    "COMPONENT_SPLIT_REQUEST": True,
    "APPEND_COMPONENTS": {"securitySchemes": {"bearerAuth": {"type": "http", "scheme": "bearer", "bearerFormat": "JWT"}}},
    "SECURITY": [{"bearerAuth": []}],
}

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "root": {"handlers": ["console"], "level": "INFO"},
}
