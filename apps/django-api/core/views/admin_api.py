"""Administrator API: users, lab sessions, technologies, interview content review and research."""
from __future__ import annotations

from datetime import timedelta

from django.db import transaction
from django.db.models import Count, Q
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_view
from rest_framework import mixins, serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView

from .. import models as m
from ..content import RELEASED, apply_transition, refresh_fingerprint
from ..permissions import IsOpsForgeAdmin
from ..serializers import (
    AdminDomainSerializer,
    AdminQuestionSerializer,
    AdminSessionSerializer,
    AdminUserSerializer,
    ResearchItemSerializer,
    ResearchRunSerializer,
    TransitionSerializer,
)

ACTIVE = ["PROVISIONING", "STARTING", "RUNNING", "STOPPED"]


class AdminMixin:
    permission_classes = [IsOpsForgeAdmin]


@extend_schema_view(list=extend_schema(tags=["admin"], parameters=[OpenApiParameter("search", str), OpenApiParameter("role", str, enum=["LEARNER", "ADMIN"])]))
@extend_schema(tags=["admin"])
class AdminUserViewSet(AdminMixin, mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.UpdateModelMixin, viewsets.GenericViewSet):
    """Accounts. Only the role can be changed here; passwords are managed by the user in the web app."""

    serializer_class = AdminUserSerializer
    http_method_names = ["get", "patch", "head", "options"]

    def get_queryset(self):
        qs = m.AppUser.objects.select_related("profile").order_by("-created_at")
        p = self.request.query_params
        if p.get("search"):
            qs = qs.filter(Q(email__icontains=p["search"]) | Q(profile__display_name__icontains=p["search"]))
        if p.get("role"):
            qs = qs.filter(role=p["role"])
        return qs

    def perform_update(self, serializer):
        user = serializer.instance
        if user.id == self.request.user.id and serializer.validated_data.get("role", user.role) != "ADMIN":
            raise serializers.ValidationError({"role": "You cannot remove your own administrator role."})
        if user.role == "ADMIN" and serializer.validated_data.get("role") == "LEARNER" and m.AppUser.objects.filter(role="ADMIN").count() <= 1:
            raise serializers.ValidationError({"role": "At least one administrator must remain."})
        serializer.save()


@extend_schema_view(list=extend_schema(tags=["admin"], parameters=[OpenApiParameter("active", bool, description="Only sessions that hold an environment")]))
@extend_schema(tags=["admin"])
class AdminSessionViewSet(AdminMixin, mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    """Lab sessions of all users (read-only; ending or resetting sessions is done through the Node API)."""

    serializer_class = AdminSessionSerializer

    def get_queryset(self):
        qs = m.LabSession.objects.select_related("user", "lab").order_by("-started_at")
        if self.request.query_params.get("active") in {"1", "true"}:
            qs = qs.filter(status__in=ACTIVE)
        return qs


@extend_schema(tags=["admin"])
class AdminDomainViewSet(AdminMixin, mixins.ListModelMixin, mixins.UpdateModelMixin, viewsets.GenericViewSet):
    """Technology availability. A track can only become AVAILABLE when it has published labs."""

    serializer_class = AdminDomainSerializer
    lookup_field = "slug"
    pagination_class = None
    http_method_names = ["get", "patch", "head", "options"]
    queryset = m.TechnologyDomain.objects.order_by("sort_order")

    def perform_update(self, serializer):
        d = serializer.instance
        if serializer.validated_data.get("status") == "AVAILABLE" and (not d.provider_key or not m.LabTemplate.objects.filter(domain=d, published=True).exists()):
            raise serializers.ValidationError({"status": f"{d.name} has no labs or execution provider yet – it cannot be made available."})
        serializer.save()


@extend_schema_view(
    list=extend_schema(tags=["admin"], parameters=[OpenApiParameter("status", str), OpenApiParameter("domain", str), OpenApiParameter("search", str)]),
)
@extend_schema(tags=["admin"])
class AdminQuestionViewSet(AdminMixin, viewsets.ModelViewSet):
    """Interview question editing. New questions start as DRAFT; editing a released question sends it back to review."""

    serializer_class = AdminQuestionSerializer

    def get_queryset(self):
        qs = m.InterviewQuestion.objects.select_related("domain").order_by("-updated_at")
        p = self.request.query_params
        if p.get("status"):
            qs = qs.filter(status=p["status"])
        if p.get("domain"):
            qs = qs.filter(domain__slug=p["domain"])
        if p.get("search"):
            qs = qs.filter(Q(title__icontains=p["search"]) | Q(slug__icontains=p["search"]))
        return qs

    def perform_create(self, serializer):
        q = m.InterviewQuestion(**serializer.validated_data, status="DRAFT", created_by_id=self.request.user.id)
        refresh_fingerprint(q)
        q.save(force_insert=True)
        serializer.instance = q

    def perform_update(self, serializer):
        q = serializer.save()
        refresh_fingerprint(q)
        if q.status in RELEASED:
            q.status = "IN_REVIEW"  # edited content must be reviewed again
        q.save()

    def perform_destroy(self, instance):
        if instance.attempts.exists():
            raise serializers.ValidationError("This question has learner attempts – archive it instead of deleting it.")
        instance.delete()

    @extend_schema(request=TransitionSerializer, responses={200: AdminQuestionSerializer})
    @action(detail=True, methods=["post"])
    def transition(self, request, pk=None):
        """Editorial workflow: submit, approve, schedule, publish, reject, archive. Approve/schedule/publish run the release gate."""
        body = TransitionSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        with transaction.atomic():
            q = m.InterviewQuestion.objects.select_for_update().get(pk=self.get_object().pk)
            problems = apply_transition(
                q,
                body.validated_data["action"],
                request.user.id,
                publish_at=body.validated_data.get("publish_at"),
                notes=body.validated_data.get("notes"),
                acknowledge_duplicate=body.validated_data["acknowledge_duplicate"],
            )
            if problems:
                return Response({"error": "Cannot apply this action", "problems": problems}, status=status.HTTP_409_CONFLICT)
            q.save()
        return Response(AdminQuestionSerializer(q).data)


@extend_schema(tags=["admin"])
class AdminResearchItemViewSet(AdminMixin, mixins.ListModelMixin, viewsets.GenericViewSet):
    serializer_class = ResearchItemSerializer

    def get_queryset(self):
        return m.ResearchItem.objects.filter(status=self.request.query_params.get("status", "NEW")).select_related("source")


@extend_schema(tags=["admin"])
class AdminResearchRunViewSet(AdminMixin, mixins.ListModelMixin, viewsets.GenericViewSet):
    serializer_class = ResearchRunSerializer
    queryset = m.ResearchRun.objects.order_by("-started_at")


class AdminStatsView(APIView):
    permission_classes = [IsOpsForgeAdmin]

    @extend_schema(tags=["admin"], responses={200: dict})
    def get(self, request):
        week_ago = timezone.now() - timedelta(days=7)
        return Response(
            {
                "users": m.AppUser.objects.count(),
                "admins": m.AppUser.objects.filter(role="ADMIN").count(),
                "new_users_7d": m.AppUser.objects.filter(created_at__gte=week_ago).count(),
                "active_sessions": dict(m.LabSession.objects.filter(status__in=ACTIVE).values_list("provider_key").annotate(n=Count("id")).values_list("provider_key", "n")),
                "sessions_7d": m.LabSession.objects.filter(started_at__gte=week_ago).count(),
                "validations_7d": m.ValidationRun.objects.filter(created_at__gte=week_ago).count(),
                "labs_completed_7d": m.UserProgress.objects.filter(completed_at__gte=week_ago).count(),
                "questions_by_status": dict(m.InterviewQuestion.objects.values_list("status").annotate(n=Count("id")).values_list("status", "n")),
                "research_items_new": m.ResearchItem.objects.filter(status="NEW").count(),
            }
        )
