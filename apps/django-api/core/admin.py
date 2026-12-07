"""
Django admin for OpsForge data (sign in with an OpsForge ADMIN account).

* Accounts: change roles. Passwords stay with their owners.
* Technologies: change availability (guarded).
* Interview questions: edit, and move through the editorial workflow with the
  same release gate as the web admin.
* Research sources: enable/disable.
* Curriculum (paths, modules, lessons, labs, commands…) is read-only here: it is
  defined in packages/curriculum and `npm run db:seed` would overwrite edits.
* Sessions, progress, validation runs and attempts are read-only records.
"""
from __future__ import annotations

from django.contrib import admin, messages

from . import models as m
from .content import RELEASED, apply_transition, refresh_fingerprint


class ReadOnlyAdmin(admin.ModelAdmin):
    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


class CurriculumAdmin(ReadOnlyAdmin):
    """Curriculum is code (packages/curriculum); change it there and run npm run db:seed."""


# ─────────────── Accounts ───────────────


class ProfileInline(admin.StackedInline):
    model = m.UserProfile
    fk_name = "user"
    can_delete = False
    fields = ["display_name", "bio", "theme"]
    readonly_fields = ["display_name", "bio", "theme"]
    extra = 0
    max_num = 1


@admin.register(m.AppUser)
class AppUserAdmin(admin.ModelAdmin):
    list_display = ["email", "role", "created_at", "last_login_at"]
    list_filter = ["role"]
    search_fields = ["email", "profile__display_name"]
    fields = ["email", "role", "created_at", "last_login_at"]
    readonly_fields = ["email", "created_at", "last_login_at"]
    inlines = [ProfileInline]
    ordering = ["-created_at"]

    def has_add_permission(self, request):
        return False  # accounts are created by signing up in the web app

    def has_delete_permission(self, request, obj=None):
        return False  # deleting cascades through all learner data; do it deliberately in the database

    def save_model(self, request, obj, form, change):
        if "role" in form.changed_data and obj.role == "LEARNER":
            if m.AppUser.objects.filter(role="ADMIN").exclude(pk=obj.pk).count() == 0:
                messages.error(request, "At least one administrator must remain – role not changed.")
                return
            if obj.email.lower() == request.user.get_username().lower():
                messages.error(request, "You cannot remove your own administrator role.")
                return
        super().save_model(request, obj, form, change)


# ─────────────── Catalog ───────────────


@admin.register(m.TechnologyDomain)
class DomainAdmin(admin.ModelAdmin):
    list_display = ["name", "slug", "status", "provider_key", "sort_order"]
    list_editable = ["status"]
    fields = ["name", "slug", "category", "description", "status", "provider_key", "sort_order"]
    readonly_fields = ["name", "slug", "category", "description", "provider_key", "sort_order"]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    def save_model(self, request, obj, form, change):
        if obj.status == "AVAILABLE" and (not obj.provider_key or not m.LabTemplate.objects.filter(domain=obj, published=True).exists()):
            messages.error(request, f"{obj.name} has no labs or execution provider yet – it stays {m.TechnologyDomain.objects.get(pk=obj.pk).status}.")
            return
        super().save_model(request, obj, form, change)


@admin.register(m.LearningPath)
class PathAdmin(CurriculumAdmin):
    list_display = ["title", "slug", "domain", "published"]
    list_filter = ["domain"]


@admin.register(m.LearningModule)
class ModuleAdmin(CurriculumAdmin):
    list_display = ["level_number", "title", "domain", "stage"]
    list_filter = ["domain", "stage"]
    search_fields = ["title", "slug"]


@admin.register(m.Lesson)
class LessonAdmin(CurriculumAdmin):
    list_display = ["title", "module", "estimated_minutes"]
    list_filter = ["module__domain"]
    search_fields = ["title", "slug"]


class TaskInline(admin.TabularInline):
    model = m.LabTask
    fk_name = "lab"
    fields = ["order", "title", "description", "hint"]
    readonly_fields = fields
    extra = 0
    can_delete = False

    def has_add_permission(self, request, obj=None):
        return False


@admin.register(m.LabTemplate)
class LabAdmin(CurriculumAdmin):
    list_display = ["title", "slug", "kind", "domain", "stage", "difficulty", "published"]
    list_filter = ["domain", "kind", "stage", "difficulty"]
    search_fields = ["title", "slug", "objective"]
    inlines = [TaskInline]


@admin.register(m.Project)
class ProjectAdmin(CurriculumAdmin):
    list_display = ["title", "slug", "domain"]
    list_filter = ["domain"]


@admin.register(m.Assessment)
class AssessmentAdmin(CurriculumAdmin):
    list_display = ["title", "skill_level", "domain"]
    list_filter = ["domain"]


@admin.register(m.Achievement)
class AchievementAdmin(CurriculumAdmin):
    list_display = ["title", "slug", "domain"]
    list_filter = ["domain"]


@admin.register(m.CommandReference)
class CommandAdmin(CurriculumAdmin):
    list_display = ["command", "category", "domain"]
    list_filter = ["domain", "category"]
    search_fields = ["command", "description"]


# ─────────────── Activity records ───────────────


@admin.register(m.LabSession)
class LabSessionAdmin(ReadOnlyAdmin):
    list_display = ["id", "user", "lab", "status", "provider_key", "started_at", "expires_at"]
    list_filter = ["status", "provider_key"]
    search_fields = ["user__email", "lab__slug", "id"]
    list_select_related = ["user", "lab"]
    date_hierarchy = "started_at"


@admin.register(m.UserProgress)
class ProgressAdmin(ReadOnlyAdmin):
    list_display = ["user", "lab", "status", "best_score", "attempts", "hints_used", "completed_at"]
    list_filter = ["status", "lab__domain", "lab__kind"]
    search_fields = ["user__email", "lab__slug"]
    list_select_related = ["user", "lab"]


@admin.register(m.ValidationRun)
class ValidationRunAdmin(ReadOnlyAdmin):
    list_display = ["user", "lab", "passed", "score", "created_at"]
    list_filter = ["passed", "lab__domain"]
    search_fields = ["user__email", "lab__slug"]
    list_select_related = ["user", "lab"]
    date_hierarchy = "created_at"


@admin.register(m.Certificate)
class CertificateAdmin(ReadOnlyAdmin):
    list_display = ["user", "domain", "skill_level", "verification_code", "issued_at"]
    list_filter = ["domain", "skill_level"]
    search_fields = ["user__email", "verification_code"]


@admin.register(m.InterviewAttempt)
class AttemptAdmin(ReadOnlyAdmin):
    list_display = ["user", "question", "mode", "score", "evaluator", "created_at"]
    list_filter = ["mode", "evaluator"]
    search_fields = ["user__email", "question__slug"]
    list_select_related = ["user", "question"]


# ─────────────── Interview content ───────────────


def _transition_action(name: str, label: str):
    def run(modeladmin, request, queryset):
        ok, failed = 0, []
        reviewer = m.AppUser.objects.filter(email__iexact=request.user.get_username()).values_list("id", flat=True).first()
        for q in queryset:
            problems = apply_transition(q, name, reviewer)
            if problems:
                failed.append(f"{q.slug}: {'; '.join(problems)}")
            else:
                q.save()
                ok += 1
        if ok:
            messages.success(request, f"{label}: {ok} question(s).")
        for f in failed:
            messages.error(request, f)

    run.short_description = label
    run.__name__ = f"action_{name}"
    return run


@admin.register(m.InterviewQuestion)
class QuestionAdmin(admin.ModelAdmin):
    list_display = ["title", "domain", "format", "level", "status", "publish_at", "week_key", "docs_verified", "similarity"]
    list_filter = ["status", "domain", "format", "level", "origin", "docs_verified"]
    search_fields = ["title", "slug", "prompt_md"]
    readonly_fields = ["status", "publish_at", "week_key", "content_hash", "similar_to_id", "similarity", "reviewed_by_id", "reviewed_at", "created_at", "updated_at"]
    actions = [
        _transition_action("submit", "Submit for review"),
        _transition_action("approve", "Approve (release gate)"),
        _transition_action("publish", "Publish now (release gate)"),
        _transition_action("reject", "Reject"),
        _transition_action("archive", "Archive"),
    ]
    fieldsets = [
        (None, {"fields": ["slug", "domain", "title", "category", "topics", "format", "difficulty", "level", "time_minutes"]}),
        ("Question", {"fields": ["scenario_md", "prompt_md", "options", "correct_option_id", "hints"]}),
        ("Answer and grading", {"fields": ["reference_answer_md", "explanation_md", "key_points"]}),
        ("Labs", {"fields": ["related_lab_slugs", "practical_lab_slug"]}),
        ("Provenance and review", {"fields": ["origin", "sources", "docs_verified", "review_notes", "status", "publish_at", "week_key", "content_hash", "similar_to_id", "similarity", "reviewed_by_id", "reviewed_at", "created_at", "updated_at"]}),
    ]

    def save_model(self, request, obj, form, change):
        refresh_fingerprint(obj)
        if change and obj.status in RELEASED and set(form.changed_data) - {"review_notes", "docs_verified"}:
            obj.status = "IN_REVIEW"
            messages.warning(request, "Content changed, so the question went back to review.")
        if not change:
            obj.status = "DRAFT"
            obj.created_by_id = m.AppUser.objects.filter(email__iexact=request.user.get_username()).values_list("id", flat=True).first()
        super().save_model(request, obj, form, change)

    def has_delete_permission(self, request, obj=None):
        return obj is None or not obj.attempts.exists()


@admin.register(m.ResearchSource)
class ResearchSourceAdmin(admin.ModelAdmin):
    list_display = ["name", "kind", "domain", "official", "enabled", "last_run_at"]
    list_editable = ["enabled"]
    readonly_fields = ["key", "last_run_at"]


@admin.register(m.ResearchItem)
class ResearchItemAdmin(admin.ModelAdmin):
    list_display = ["title", "source", "published_at", "status"]
    list_filter = ["status", "source"]
    search_fields = ["title"]
    readonly_fields = ["source", "external_id", "title", "url", "published_at", "excerpt", "created_at"]
    actions = ["mark_ignored"]

    def has_add_permission(self, request):
        return False

    @admin.action(description="Ignore selected items")
    def mark_ignored(self, request, queryset):
        n = queryset.update(status="IGNORED")
        messages.success(request, f"Ignored {n} item(s).")


@admin.register(m.ResearchRun)
class ResearchRunAdmin(ReadOnlyAdmin):
    list_display = ["started_at", "trigger", "status", "items_found", "drafts_created", "finished_at"]
