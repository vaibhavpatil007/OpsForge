"""Read-only catalog: technologies, learning paths, lessons, labs and commands."""
from __future__ import annotations

from django.db.models import Count, Prefetch, Q
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_view
from rest_framework import viewsets
from rest_framework.permissions import AllowAny

from .. import models as m
from ..serializers import (
    CommandSerializer,
    DomainSerializer,
    LabDetailSerializer,
    LabSummarySerializer,
    LessonSerializer,
    ModuleSerializer,
    PathSerializer,
    PathSummarySerializer,
)


def available_labs():
    return m.LabTemplate.objects.filter(published=True, domain__status="AVAILABLE")


@extend_schema(tags=["catalog"])
class DomainViewSet(viewsets.ReadOnlyModelViewSet):
    """Technology tracks, including those marked COMING_SOON (they have no content)."""

    serializer_class = DomainSerializer
    lookup_field = "slug"
    permission_classes = [AllowAny]
    pagination_class = None
    queryset = m.TechnologyDomain.objects.exclude(status="DISABLED").order_by("sort_order")


@extend_schema(tags=["catalog"])
class PathViewSet(viewsets.ReadOnlyModelViewSet):
    lookup_field = "slug"
    pagination_class = None

    def get_queryset(self):
        qs = m.LearningPath.objects.filter(published=True, domain__status="AVAILABLE").select_related("domain").order_by("domain__sort_order", "sort_order")
        if self.action == "retrieve":
            labs = Prefetch("modules__labs", queryset=m.LabTemplate.objects.filter(published=True).order_by("sort_order"))
            return qs.prefetch_related(Prefetch("modules", queryset=m.LearningModule.objects.order_by("sort_order")), "modules__lessons", labs)
        return qs.annotate(module_count=Count("modules"))

    def get_serializer_class(self):
        return PathSerializer if self.action == "retrieve" else PathSummarySerializer


@extend_schema(tags=["catalog"])
class ModuleViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = ModuleSerializer
    lookup_field = "slug"
    pagination_class = None

    def get_queryset(self):
        qs = m.LearningModule.objects.filter(domain__status="AVAILABLE").order_by("domain__sort_order", "sort_order")
        domain = self.request.query_params.get("domain")
        if domain:
            qs = qs.filter(domain__slug=domain)
        return qs.prefetch_related("lessons", Prefetch("labs", queryset=m.LabTemplate.objects.filter(published=True).order_by("sort_order")))


@extend_schema(tags=["catalog"])
class LessonViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = LessonSerializer
    lookup_field = "slug"

    def get_queryset(self):
        return m.Lesson.objects.filter(module__domain__status="AVAILABLE").select_related("module").order_by("module__sort_order", "sort_order")


@extend_schema_view(
    list=extend_schema(
        tags=["catalog"],
        parameters=[
            OpenApiParameter("domain", str, description="docker, kubernetes, …"),
            OpenApiParameter("kind", str, enum=["LAB", "SCENARIO", "PROJECT"]),
            OpenApiParameter("stage", str, enum=["BEGINNER", "INTERMEDIATE", "ADVANCED", "EXPERT"]),
            OpenApiParameter("difficulty", str, enum=["EASY", "MEDIUM", "HARD", "EXPERT"]),
            OpenApiParameter("module", str, description="Module slug"),
            OpenApiParameter("search", str, description="Text in title or objective"),
        ],
    ),
    retrieve=extend_schema(tags=["catalog"]),
)
class LabViewSet(viewsets.ReadOnlyModelViewSet):
    """Labs, scenarios and projects. Setup scripts, check parameters, hints and solutions are not exposed."""

    lookup_field = "slug"

    def get_queryset(self):
        qs = available_labs().select_related("domain", "module").order_by("domain__sort_order", "module__sort_order", "kind", "sort_order")
        p = self.request.query_params
        filters = {"domain__slug": p.get("domain"), "kind": p.get("kind"), "stage": p.get("stage"), "difficulty": p.get("difficulty"), "module__slug": p.get("module")}
        qs = qs.filter(**{k: v for k, v in filters.items() if v})
        if p.get("search"):
            qs = qs.filter(Q(title__icontains=p["search"]) | Q(objective__icontains=p["search"]))
        if self.action == "retrieve":
            qs = qs.select_related("scenario", "project").prefetch_related(Prefetch("tasks", queryset=m.LabTask.objects.order_by("order").prefetch_related("rules")))
        return qs

    def get_serializer_class(self):
        return LabDetailSerializer if self.action == "retrieve" else LabSummarySerializer


@extend_schema_view(
    list=extend_schema(
        tags=["catalog"],
        parameters=[OpenApiParameter("domain", str), OpenApiParameter("category", str), OpenApiParameter("search", str)],
    ),
    retrieve=extend_schema(tags=["catalog"]),
)
class CommandViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = CommandSerializer
    lookup_field = "slug"

    def get_queryset(self):
        qs = m.CommandReference.objects.filter(domain__status="AVAILABLE").select_related("domain").order_by("domain__sort_order", "sort_order")
        p = self.request.query_params
        if p.get("domain"):
            qs = qs.filter(domain__slug=p["domain"])
        if p.get("category"):
            qs = qs.filter(category=p["category"])
        if p.get("search"):
            qs = qs.filter(Q(command__icontains=p["search"]) | Q(description__icontains=p["search"]))
        return qs
