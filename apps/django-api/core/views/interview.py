"""Published interview questions and the weekly challenge calendar (read-only).

Answering and grading stay in the Node API (POST /api/interview/questions/:slug/attempts),
which applies the AI or rubric evaluation.
"""
from __future__ import annotations

from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_view
from rest_framework import viewsets
from rest_framework.response import Response
from rest_framework.views import APIView

from .. import models as m
from ..content import visible_questions
from ..serializers import QuestionSerializer
from ..util import iso_week_key


def attempted_ids(user_id: str) -> set[str]:
    return set(m.InterviewAttempt.objects.filter(user_id=user_id).values_list("question_id", flat=True))


@extend_schema_view(
    list=extend_schema(
        tags=["interview"],
        parameters=[
            OpenApiParameter("track", str, description="docker, kubernetes"),
            OpenApiParameter("format", str),
            OpenApiParameter("level", str, enum=["BEGINNER", "INTERMEDIATE", "ADVANCED", "SENIOR"]),
            OpenApiParameter("topic", str),
        ],
    ),
    retrieve=extend_schema(tags=["interview"]),
)
class QuestionViewSet(viewsets.ReadOnlyModelViewSet):
    """Published questions. `solution` is filled in only for questions you have already attempted."""

    serializer_class = QuestionSerializer
    lookup_field = "slug"

    def get_queryset(self):
        p = self.request.query_params
        qs = visible_questions(p.get("track"))
        if p.get("format"):
            qs = qs.filter(format=p["format"])
        if p.get("level"):
            qs = qs.filter(level=p["level"])
        if p.get("topic"):
            qs = qs.filter(topics__contains=[p["topic"]])
        return qs.order_by("-publish_at", "title")

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        if getattr(self.request, "user", None) is not None and self.request.user.is_authenticated:
            done = attempted_ids(self.request.user.id)
            ctx["reveal"] = lambda q: q.id in done
        return ctx


class WeeklyView(APIView):
    """One ISO week of challenges (default: the current week) and the list of published weeks."""

    @extend_schema(tags=["interview"], parameters=[OpenApiParameter("week", str, description='e.g. "2026-W49"')], responses={200: dict})
    def get(self, request):
        key = request.query_params.get("week") or iso_week_key(timezone.now())
        visible = visible_questions()
        weeks = sorted({k for k in visible.values_list("week_key", flat=True) if k}, reverse=True)
        questions = list(visible.filter(week_key=key).order_by("difficulty", "title"))
        done = attempted_ids(request.user.id)
        data = QuestionSerializer(questions, many=True, context={"request": request, "reveal": lambda q: q.id in done}).data
        return Response({"week": key, "weeks": weeks, "questions": data, "attempted": sum(1 for q in questions if q.id in done)})


__all__ = ["QuestionViewSet", "WeeklyView"]
