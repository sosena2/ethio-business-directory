from django.contrib import admin
from django.db import connection
from django.http import JsonResponse
from django.urls import include, path


def health_check(_request):
    with connection.cursor() as cursor:
        cursor.execute("SELECT 1")
    return JsonResponse({"status": "ok", "component": "core-api"})


urlpatterns = [
    path("health/", health_check, name="core-api-health"),
    path("admin/", admin.site.urls),
    path("api/auth/", include("apps.accounts.urls")),
    path("api/businesses/", include("apps.businesses.urls")),
    path("api/search/", include("apps.search.urls")),
    path("api/reports/", include("apps.reports.urls")),
]
