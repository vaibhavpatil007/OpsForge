"""
API representations. Field names are snake_case (Python convention); the Node
API keeps camelCase for the web app.

Learner-facing serializers never expose what would give answers away: lab setup
scripts and validation parameters, scenario solutions, hints (revealed per task
in the lab workspace), and interview reference answers until the learner has
attempted the question.
"""
from __future__ import annotations

from rest_framework import serializers

from . import models as m


class DomainSerializer(serializers.ModelSerializer):
    class Meta:
        model = m.TechnologyDomain
        fields = ["id", "slug", "name", "category", "description", "status", "provider_key", "sort_order"]


class DomainRefSerializer(serializers.ModelSerializer):
    class Meta:
        model = m.TechnologyDomain
        fields = ["slug", "name"]


class LessonSummarySerializer(serializers.ModelSerializer):
    class Meta:
        model = m.Lesson
        fields = ["slug", "title", "estimated_minutes"]


class LessonSerializer(serializers.ModelSerializer):
    module = serializers.SlugRelatedField(slug_field="slug", read_only=True)

    class Meta:
        model = m.Lesson
        fields = ["slug", "title", "estimated_minutes", "module", "content_md"]


class LabSummarySerializer(serializers.ModelSerializer):
    domain = DomainRefSerializer(read_only=True)
    module = serializers.SlugRelatedField(slug_field="slug", read_only=True)

    class Meta:
        model = m.LabTemplate
        fields = ["id", "slug", "title", "kind", "difficulty", "stage", "estimated_minutes", "objective", "domain", "module"]


class ModuleSerializer(serializers.ModelSerializer):
    lessons = LessonSummarySerializer(many=True, read_only=True)
    labs = serializers.SerializerMethodField()

    class Meta:
        model = m.LearningModule
        fields = ["slug", "title", "summary", "stage", "level_number", "topics", "lessons", "labs"]

    def get_labs(self, obj) -> list[dict]:
        labs = [lab for lab in obj.labs.all() if lab.published]
        return [{"slug": lab.slug, "title": lab.title, "difficulty": lab.difficulty, "estimated_minutes": lab.estimated_minutes} for lab in labs]


class PathSummarySerializer(serializers.ModelSerializer):
    domain = DomainRefSerializer(read_only=True)
    module_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = m.LearningPath
        fields = ["slug", "title", "description", "domain", "module_count"]


class PathSerializer(serializers.ModelSerializer):
    domain = DomainRefSerializer(read_only=True)
    modules = ModuleSerializer(many=True, read_only=True)

    class Meta:
        model = m.LearningPath
        fields = ["slug", "title", "description", "domain", "modules"]


class RuleSummarySerializer(serializers.ModelSerializer):
    class Meta:
        model = m.ValidationRule
        fields = ["description", "weight"]


class TaskSerializer(serializers.ModelSerializer):
    checks = RuleSummarySerializer(source="rules", many=True, read_only=True)
    has_hint = serializers.SerializerMethodField()

    class Meta:
        model = m.LabTask
        fields = ["order", "title", "description", "has_hint", "checks"]

    def get_has_hint(self, obj) -> bool:
        return bool(obj.hint)


class LabDetailSerializer(LabSummarySerializer):
    tasks = TaskSerializer(many=True, read_only=True)
    scenario = serializers.SerializerMethodField()
    project = serializers.SerializerMethodField()
    cluster = serializers.SerializerMethodField()

    class Meta(LabSummarySerializer.Meta):
        fields = LabSummarySerializer.Meta.fields + ["concept_md", "instructions_md", "tasks", "scenario", "project", "cluster"]

    def get_scenario(self, obj) -> dict | None:
        s = getattr(obj, "scenario", None)
        if s is None:
            return None
        return {"context": s.context, "problem": s.problem, "resources": s.resources, "time_limit_minutes": s.time_limit_minutes}

    def get_project(self, obj) -> dict | None:
        p = getattr(obj, "project", None)
        if p is None:
            return None
        return {"slug": p.slug, "summary": p.summary, "requirements_md": p.requirements_md, "architecture": p.architecture, "evaluation_md": p.evaluation_md}

    def get_cluster(self, obj) -> dict | None:
        """Kubernetes labs: the cluster profile (no setup scripts are exposed)."""
        env = obj.environment if isinstance(obj.environment, dict) else {}
        return env.get("cluster")


class CommandSerializer(serializers.ModelSerializer):
    domain = DomainRefSerializer(read_only=True)

    class Meta:
        model = m.CommandReference
        fields = ["slug", "domain", "category", "command", "syntax", "description", "parameters", "examples", "expected_output", "related_labs"]


# ── Learner data ──


class ProgressSerializer(serializers.ModelSerializer):
    lab = LabSummarySerializer(read_only=True)

    class Meta:
        model = m.UserProgress
        fields = ["lab", "status", "best_score", "attempts", "hints_used", "time_spent_sec", "started_at", "completed_at"]


class AchievementSerializer(serializers.Serializer):
    slug = serializers.CharField(source="achievement.slug")
    title = serializers.CharField(source="achievement.title")
    description = serializers.CharField(source="achievement.description")
    domain = serializers.CharField(source="achievement.domain.slug", default=None)
    earned_at = serializers.DateTimeField()


class LabSessionSerializer(serializers.ModelSerializer):
    lab = LabSummarySerializer(read_only=True)

    class Meta:
        model = m.LabSession
        fields = ["id", "lab", "status", "provider_key", "status_message", "started_at", "ready_at", "expires_at", "ended_at", "last_activity_at"]


class NoteSerializer(serializers.ModelSerializer):
    lab = serializers.SlugRelatedField(slug_field="slug", queryset=m.LabTemplate.objects.all(), required=False, allow_null=True)
    lesson = serializers.SlugRelatedField(slug_field="slug", queryset=m.Lesson.objects.all(), required=False, allow_null=True)

    class Meta:
        model = m.UserNote
        fields = ["id", "lab", "lesson", "body", "created_at", "updated_at"]
        read_only_fields = ["id", "created_at", "updated_at"]

    def validate_body(self, value: str) -> str:
        if len(value) > 20_000:
            raise serializers.ValidationError("Notes are limited to 20,000 characters.")
        return value


class InterviewAttemptSerializer(serializers.ModelSerializer):
    question = serializers.SlugRelatedField(slug_field="slug", read_only=True)

    class Meta:
        model = m.InterviewAttempt
        fields = ["id", "question", "mode", "score", "evaluator", "created_at"]


# ── Interview questions ──


class QuestionSerializer(serializers.ModelSerializer):
    """Learner view. The solution is included only when context['reveal'] is True."""

    track = serializers.CharField(source="domain.slug", read_only=True)
    options = serializers.SerializerMethodField()
    solution = serializers.SerializerMethodField()

    class Meta:
        model = m.InterviewQuestion
        fields = [
            "slug", "track", "title", "format", "difficulty", "level", "category", "topics", "scenario_md", "prompt_md",
            "options", "hints", "related_lab_slugs", "practical_lab_slug", "time_minutes", "sources", "origin", "week_key", "publish_at", "solution",
        ]

    def get_options(self, obj) -> list | None:
        return [{"id": o.get("id"), "text": o.get("text")} for o in obj.options] if isinstance(obj.options, list) else None

    def get_solution(self, obj) -> dict | None:
        reveal = self.context.get("reveal")
        if callable(reveal):
            reveal = reveal(obj)
        if not reveal:
            return None
        return {"correct_option_id": obj.correct_option_id, "reference_answer_md": obj.reference_answer_md, "explanation_md": obj.explanation_md, "key_points": obj.key_points}


class AdminQuestionSerializer(serializers.ModelSerializer):
    """Full editorial view for administrators. Status changes go through the transition endpoint."""

    domain = serializers.SlugRelatedField(slug_field="slug", queryset=m.TechnologyDomain.objects.all())

    class Meta:
        model = m.InterviewQuestion
        fields = [
            "id", "slug", "domain", "category", "topics", "format", "difficulty", "level", "title", "scenario_md", "prompt_md", "options",
            "correct_option_id", "reference_answer_md", "explanation_md", "key_points", "hints", "related_lab_slugs", "practical_lab_slug",
            "time_minutes", "sources", "origin", "status", "publish_at", "week_key", "content_hash", "similar_to_id", "similarity",
            "review_notes", "docs_verified", "created_by_id", "reviewed_by_id", "reviewed_at", "created_at", "updated_at",
        ]
        read_only_fields = ["id", "status", "publish_at", "week_key", "content_hash", "similar_to_id", "similarity", "created_by_id", "reviewed_by_id", "reviewed_at", "created_at", "updated_at"]

    def validate_options(self, value):
        if value is None:
            return value
        if not isinstance(value, list) or not all(isinstance(o, dict) and o.get("id") and o.get("text") for o in value):
            raise serializers.ValidationError('Options must be a list of {"id": "...", "text": "..."}.')
        return value

    def validate_sources(self, value):
        if not isinstance(value, list) or not all(isinstance(s, dict) and str(s.get("url", "")).startswith("https://") for s in value):
            raise serializers.ValidationError('Sources must be a list of {"title", "url" (https), "publisher"}.')
        return value

    def validate_key_points(self, value):
        if not isinstance(value, list) or not all(isinstance(k, dict) and k.get("point") and isinstance(k.get("keywords"), list) for k in value):
            raise serializers.ValidationError('Key points must be a list of {"point": "...", "keywords": ["..."]}.')
        return [{**k, "keywords": [str(w).lower() for w in k["keywords"]]} for k in value]


class TransitionSerializer(serializers.Serializer):
    action = serializers.ChoiceField(choices=["submit", "approve", "schedule", "publish", "reject", "archive", "unpublish"])
    publish_at = serializers.DateTimeField(required=False)
    notes = serializers.CharField(required=False, allow_blank=True, max_length=4000)
    acknowledge_duplicate = serializers.BooleanField(required=False, default=False)


# ── Admin ──


class AdminUserSerializer(serializers.ModelSerializer):
    display_name = serializers.SerializerMethodField()

    class Meta:
        model = m.AppUser
        fields = ["id", "email", "role", "display_name", "created_at", "last_login_at"]
        read_only_fields = ["id", "email", "display_name", "created_at", "last_login_at"]

    def get_display_name(self, obj) -> str | None:
        profile = getattr(obj, "profile", None)
        return profile.display_name if profile else None


class AdminSessionSerializer(serializers.ModelSerializer):
    user = serializers.CharField(source="user.email", read_only=True)
    lab = serializers.CharField(source="lab.slug", read_only=True)

    class Meta:
        model = m.LabSession
        fields = ["id", "user", "lab", "status", "provider_key", "status_message", "started_at", "expires_at", "ended_at", "last_activity_at"]


class AdminDomainSerializer(serializers.ModelSerializer):
    class Meta:
        model = m.TechnologyDomain
        fields = ["id", "slug", "name", "status", "provider_key", "sort_order"]
        read_only_fields = ["id", "slug", "name", "provider_key", "sort_order"]


class ResearchItemSerializer(serializers.ModelSerializer):
    source = serializers.CharField(source="source.name", read_only=True)

    class Meta:
        model = m.ResearchItem
        fields = ["id", "source", "title", "url", "published_at", "excerpt", "status", "created_at"]


class ResearchRunSerializer(serializers.ModelSerializer):
    class Meta:
        model = m.ResearchRun
        fields = ["id", "trigger", "status", "items_found", "drafts_created", "log", "started_at", "finished_at"]


class TokenRequestSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(max_length=200, style={"input_type": "password"})


class TokenResponseSerializer(serializers.Serializer):
    token = serializers.CharField()
    token_type = serializers.CharField()
    expires_in = serializers.IntegerField()
    user = serializers.DictField()
