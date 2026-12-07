"""The signed-in learner's own data."""
from __future__ import annotations

from datetime import timedelta

from django.db.models import Sum
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import mixins, viewsets
from rest_framework.response import Response
from rest_framework.views import APIView

from .. import models as m
from ..serializers import AchievementSerializer, InterviewAttemptSerializer, LabSessionSerializer, NoteSerializer, ProgressSerializer


@extend_schema(tags=["me"])
class MyProgressViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    """Per-lab progress (filter with ?domain=docker and ?status=COMPLETED)."""

    serializer_class = ProgressSerializer

    def get_queryset(self):
        qs = m.UserProgress.objects.filter(user_id=self.request.user.id).select_related("lab", "lab__domain", "lab__module").order_by("-updated_at")
        p = self.request.query_params
        if p.get("domain"):
            qs = qs.filter(lab__domain__slug=p["domain"])
        if p.get("status"):
            qs = qs.filter(status=p["status"])
        return qs


def _streak(days: set) -> int:
    today = timezone.now().date()
    day = today if today in days else today - timedelta(days=1)
    n = 0
    while day in days:
        n += 1
        day -= timedelta(days=1)
    return n


class MySummaryView(APIView):
    """Totals per technology, lab hours, streak and recent validation runs."""

    @extend_schema(tags=["me"], responses={200: dict})
    def get(self, request):
        uid = request.user.id
        domains = list(m.TechnologyDomain.objects.filter(status="AVAILABLE").order_by("sort_order"))
        labs = list(m.LabTemplate.objects.filter(published=True, domain__status="AVAILABLE").exclude(kind="LAB", module__isnull=True).values("id", "kind", "domain_id"))
        done = set(m.UserProgress.objects.filter(user_id=uid, status="COMPLETED").values_list("lab_id", flat=True))
        tracks = []
        for d in domains:
            mine = [lab for lab in labs if lab["domain_id"] == d.id]
            by_kind = {}
            for kind in ("LAB", "SCENARIO", "PROJECT"):
                of_kind = [lab for lab in mine if lab["kind"] == kind]
                by_kind[kind.lower() + "s"] = {"completed": sum(1 for lab in of_kind if lab["id"] in done), "total": len(of_kind)}
            certs = list(m.Certificate.objects.filter(user_id=uid, domain_id=d.id).values_list("skill_level", flat=True))
            tracks.append({"slug": d.slug, "name": d.name, "completed": sum(1 for lab in mine if lab["id"] in done), "total": len(mine), **by_kind, "certificates": certs})

        activity = m.UserActivity.objects.filter(user_id=uid)
        lab_seconds = activity.aggregate(s=Sum("lab_seconds"))["s"] or 0
        runs = m.ValidationRun.objects.filter(user_id=uid).select_related("lab").order_by("-created_at")[:10]
        return Response(
            {
                "tracks": tracks,
                "lab_hours": round(lab_seconds / 3600, 1),
                "streak_days": _streak(set(activity.values_list("day", flat=True))),
                "achievements": m.UserAchievement.objects.filter(user_id=uid).count(),
                "interview_attempts": m.InterviewAttempt.objects.filter(user_id=uid).count(),
                "recent_validations": [{"lab": r.lab.slug, "title": r.lab.title, "passed": r.passed, "score": r.score, "at": r.created_at} for r in runs],
            }
        )


@extend_schema(tags=["me"])
class MyAchievementsViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    serializer_class = AchievementSerializer
    pagination_class = None

    def get_queryset(self):
        return m.UserAchievement.objects.filter(user_id=self.request.user.id).select_related("achievement", "achievement__domain").order_by("-earned_at")


@extend_schema(tags=["me"])
class MySessionsViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    """Lab session history. Starting and controlling sessions stays in the Node API."""

    serializer_class = LabSessionSerializer

    def get_queryset(self):
        return m.LabSession.objects.filter(user_id=self.request.user.id).select_related("lab", "lab__domain", "lab__module")


@extend_schema(tags=["me"])
class MyInterviewAttemptsViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    serializer_class = InterviewAttemptSerializer

    def get_queryset(self):
        return m.InterviewAttempt.objects.filter(user_id=self.request.user.id).select_related("question")


@extend_schema(tags=["me"])
class MyNotesViewSet(viewsets.ModelViewSet):
    """Your notes, optionally attached to a lab or lesson (by slug). Shared with the web app's Notes panel."""

    serializer_class = NoteSerializer
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        qs = m.UserNote.objects.filter(user_id=self.request.user.id).select_related("lab", "lesson")
        if self.request.query_params.get("lab"):
            qs = qs.filter(lab__slug=self.request.query_params["lab"])
        return qs

    def perform_create(self, serializer):
        serializer.save(user_id=self.request.user.id)
