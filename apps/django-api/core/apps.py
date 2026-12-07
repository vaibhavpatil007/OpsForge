from django.apps import AppConfig
from django.conf import settings


class CoreConfig(AppConfig):
    name = "core"
    verbose_name = settings.BRAND_NAME
    default_auto_field = "django.db.models.BigAutoField"
