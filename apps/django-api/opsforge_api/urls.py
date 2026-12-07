from django.conf import settings
from django.contrib import admin
from django.db import connection
from django.http import JsonResponse
from django.urls import include, path
from django.views.generic import RedirectView
from drf_spectacular.views import SpectacularAPIView, SpectacularRedocView, SpectacularSwaggerView

admin.site.site_header = f"{settings.BRAND_NAME} administration"
admin.site.site_title = f"{settings.BRAND_NAME} admin"
admin.site.index_title = "Data management"


def health(_request):
    try:
        with connection.cursor() as c:
            c.execute('SELECT count(*) FROM "TechnologyDomain"')
            domains = c.fetchone()[0]
        return JsonResponse({"ok": True, "database": "up", "domains": domains})
    except Exception as e:  # noqa: BLE001 – report any database problem
        return JsonResponse({"ok": False, "database": str(e)}, status=503)


urlpatterns = [
    path("", RedirectView.as_view(url="/api/docs/", permanent=False)),
    path("admin/", admin.site.urls),
    path("api/health/", health),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="swagger"),
    path("api/redoc/", SpectacularRedocView.as_view(url_name="schema"), name="redoc"),
    path("api/", include("core.urls")),
]
