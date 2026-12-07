"""
Django models for the OpsForge database.

The schema is owned by Prisma (packages/db/prisma/schema.prisma) and migrated by
the Node tooling (`npm run db:migrate`). Every model here is ``managed = False``:
Django reads and writes rows but never changes tables. When the Prisma schema
changes, update the matching model here.

Mapping rules (Prisma → Django):
* table name = Prisma model name, e.g. ``"LabTemplate"``; columns keep their
  camelCase names through ``db_column``.
* ids are client-generated cuid strings → ``new_id()``.
* ``@updatedAt`` → ``auto_now=True``; ``@default(now())`` → ``default=now``.
* enums are PostgreSQL enum types; they are read and written as strings.
* ``String[]`` → ArrayField; ``Json`` → JSONField (jsonb).
* composite primary keys use Django 5.2's ``CompositePrimaryKey``.
* foreign keys use ``DO_NOTHING``: the database already cascades deletes.
"""
from __future__ import annotations

import os
import secrets
import time

from django.contrib.postgres.fields import ArrayField
from django.db import models
from django.utils import timezone

_counter = 0


def new_id() -> str:
    """A collision-resistant, cuid-like id (Prisma doesn't validate the format)."""
    global _counter
    _counter = (_counter + 1) % 1_679_616
    ts = _b36(int(time.time() * 1000)).rjust(8, "0")
    count = _b36(_counter).rjust(4, "0")
    fingerprint = _b36(os.getpid()).rjust(4, "0")[-4:]
    rand = _b36(secrets.randbits(64)).rjust(8, "0")[-8:]
    return f"c{ts}{count}{fingerprint}{rand}"


def _b36(n: int) -> str:
    chars = "0123456789abcdefghijklmnopqrstuvwxyz"
    out = ""
    while True:
        n, r = divmod(n, 36)
        out = chars[r] + out
        if n == 0:
            return out


def now():
    return timezone.now()


def choices(*values: str) -> list[tuple[str, str]]:
    return [(v, v.replace("_", " ").title()) for v in values]


USER_ROLES = choices("LEARNER", "ADMIN")
DOMAIN_STATUS = choices("AVAILABLE", "COMING_SOON", "DISABLED")
STAGES = choices("BEGINNER", "INTERMEDIATE", "ADVANCED", "EXPERT")
LAB_KINDS = choices("LAB", "SCENARIO", "PROJECT", "ASSESSMENT")
DIFFICULTIES = choices("EASY", "MEDIUM", "HARD", "EXPERT")
SESSION_STATUS = choices("PROVISIONING", "STARTING", "RUNNING", "STOPPED", "EXPIRED", "FAILED", "DESTROYED")
PROGRESS_STATUS = choices("NOT_STARTED", "IN_PROGRESS", "COMPLETED")
SKILL_LEVELS = choices("BEGINNER", "PRACTITIONER", "DEVELOPER", "ENGINEER", "EXPERT")
QUESTION_FORMATS = choices(
    "MULTIPLE_CHOICE", "EXPLAIN_OUTPUT", "TROUBLESHOOTING", "SCENARIO", "COMMAND_LINE",
    "CONFIG_DEBUG", "ARCHITECTURE", "PERFORMANCE", "SECURITY", "INCIDENT",
)
INTERVIEW_LEVELS = choices("BEGINNER", "INTERMEDIATE", "ADVANCED", "SENIOR")
CONTENT_STATUS = choices("DRAFT", "IN_REVIEW", "APPROVED", "SCHEDULED", "PUBLISHED", "REJECTED", "ARCHIVED")
CONTENT_ORIGINS = choices("ORIGINAL", "ADAPTED_FROM_SOURCE", "AI_DRAFT")


def text_array(**kw):
    return ArrayField(models.TextField(), default=list, blank=True, **kw)


class PrismaModel(models.Model):
    id = models.CharField(primary_key=True, max_length=40, default=new_id, editable=False)

    class Meta:
        abstract = True
        managed = False


def fk(to, column: str, related_name: str, null: bool = False):
    return models.ForeignKey(to, models.DO_NOTHING, db_column=column, related_name=related_name, null=null, blank=null)


# ─────────────────────────── Identity ───────────────────────────


class AppUser(PrismaModel):
    """An OpsForge account (table "User"). Passwords are bcrypt hashes written by the Node API."""

    email = models.CharField(max_length=320, unique=True)
    password_hash = models.TextField(db_column="passwordHash")
    role = models.CharField(max_length=20, choices=USER_ROLES, default="LEARNER")
    created_at = models.DateTimeField(db_column="createdAt", default=now)
    updated_at = models.DateTimeField(db_column="updatedAt", auto_now=True)
    last_login_at = models.DateTimeField(db_column="lastLoginAt", null=True, blank=True)

    class Meta(PrismaModel.Meta):
        db_table = "User"
        verbose_name = "user"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return self.email


class UserProfile(PrismaModel):
    user = models.OneToOneField(AppUser, models.DO_NOTHING, db_column="userId", related_name="profile")
    display_name = models.TextField(db_column="displayName")
    bio = models.TextField(null=True, blank=True)
    theme = models.TextField(default="dark")
    updated_at = models.DateTimeField(db_column="updatedAt", auto_now=True)

    class Meta(PrismaModel.Meta):
        db_table = "UserProfile"


# ─────────────────────────── Catalog ───────────────────────────


class TechnologyDomain(PrismaModel):
    slug = models.CharField(max_length=100, unique=True)
    name = models.TextField()
    category = models.TextField()
    description = models.TextField()
    status = models.CharField(max_length=20, choices=DOMAIN_STATUS, default="COMING_SOON")
    provider_key = models.TextField(db_column="providerKey", null=True, blank=True)
    sort_order = models.IntegerField(db_column="sortOrder", default=0)
    created_at = models.DateTimeField(db_column="createdAt", default=now)
    updated_at = models.DateTimeField(db_column="updatedAt", auto_now=True)

    class Meta(PrismaModel.Meta):
        db_table = "TechnologyDomain"
        ordering = ["sort_order"]

    def __str__(self) -> str:
        return self.name


class LearningPath(PrismaModel):
    domain = fk(TechnologyDomain, "domainId", "paths")
    slug = models.CharField(max_length=200, unique=True)
    title = models.TextField()
    description = models.TextField()
    sort_order = models.IntegerField(db_column="sortOrder", default=0)
    published = models.BooleanField(default=True)
    created_at = models.DateTimeField(db_column="createdAt", default=now)
    updated_at = models.DateTimeField(db_column="updatedAt", auto_now=True)

    class Meta(PrismaModel.Meta):
        db_table = "LearningPath"
        ordering = ["sort_order"]

    def __str__(self) -> str:
        return self.title


class LearningModule(PrismaModel):
    domain = fk(TechnologyDomain, "domainId", "modules")
    path = fk(LearningPath, "pathId", "modules")
    slug = models.CharField(max_length=200, unique=True)
    title = models.TextField()
    summary = models.TextField()
    stage = models.CharField(max_length=20, choices=STAGES)
    level_number = models.IntegerField(db_column="levelNumber")
    topics = text_array()
    sort_order = models.IntegerField(db_column="sortOrder", default=0)
    created_at = models.DateTimeField(db_column="createdAt", default=now)
    updated_at = models.DateTimeField(db_column="updatedAt", auto_now=True)

    class Meta(PrismaModel.Meta):
        db_table = "LearningModule"
        ordering = ["sort_order"]

    def __str__(self) -> str:
        return f"L{self.level_number} {self.title}"


class Lesson(PrismaModel):
    module = fk(LearningModule, "moduleId", "lessons")
    slug = models.CharField(max_length=200, unique=True)
    title = models.TextField()
    content_md = models.TextField(db_column="contentMd")
    estimated_minutes = models.IntegerField(db_column="estimatedMinutes", default=5)
    sort_order = models.IntegerField(db_column="sortOrder", default=0)
    created_at = models.DateTimeField(db_column="createdAt", default=now)
    updated_at = models.DateTimeField(db_column="updatedAt", auto_now=True)

    class Meta(PrismaModel.Meta):
        db_table = "Lesson"
        ordering = ["sort_order"]

    def __str__(self) -> str:
        return self.title


class LabTemplate(PrismaModel):
    """A runnable, validated exercise: lab, scenario, project or assessment."""

    domain = fk(TechnologyDomain, "domainId", "labs")
    module = fk(LearningModule, "moduleId", "labs", null=True)
    slug = models.CharField(max_length=200, unique=True)
    title = models.TextField()
    kind = models.CharField(max_length=20, choices=LAB_KINDS, default="LAB")
    difficulty = models.CharField(max_length=20, choices=DIFFICULTIES, default="EASY")
    stage = models.CharField(max_length=20, choices=STAGES, default="BEGINNER")
    estimated_minutes = models.IntegerField(db_column="estimatedMinutes", default=15)
    objective = models.TextField()
    concept_md = models.TextField(db_column="conceptMd")
    instructions_md = models.TextField(db_column="instructionsMd")
    completion_md = models.TextField(db_column="completionMd", default="", blank=True)
    environment = models.JSONField(default=dict)
    max_score = models.IntegerField(db_column="maxScore", default=100)
    sort_order = models.IntegerField(db_column="sortOrder", default=0)
    published = models.BooleanField(default=True)
    created_at = models.DateTimeField(db_column="createdAt", default=now)
    updated_at = models.DateTimeField(db_column="updatedAt", auto_now=True)

    class Meta(PrismaModel.Meta):
        db_table = "LabTemplate"
        ordering = ["sort_order"]

    def __str__(self) -> str:
        return self.title


class LabTask(PrismaModel):
    lab = fk(LabTemplate, "labId", "tasks")
    order = models.IntegerField()
    title = models.TextField()
    description = models.TextField()
    hint = models.TextField(null=True, blank=True)
    expected_outcome = models.TextField(db_column="expectedOutcome", null=True, blank=True)

    class Meta(PrismaModel.Meta):
        db_table = "LabTask"
        ordering = ["order"]

    def __str__(self) -> str:
        return self.title


class ValidationRule(PrismaModel):
    lab = fk(LabTemplate, "labId", "validation_rules")
    task = fk(LabTask, "taskId", "rules", null=True)
    type = models.TextField()
    params = models.JSONField(default=dict)
    description = models.TextField()
    failure_hint = models.TextField(db_column="failureHint", null=True, blank=True)
    weight = models.IntegerField(default=1)
    order = models.IntegerField(default=0)

    class Meta(PrismaModel.Meta):
        db_table = "ValidationRule"
        ordering = ["order"]


class Scenario(PrismaModel):
    lab = models.OneToOneField(LabTemplate, models.DO_NOTHING, db_column="labId", related_name="scenario")
    context = models.TextField()
    problem = models.TextField()
    resources = text_array()
    solution_md = models.TextField(db_column="solutionMd")
    time_limit_minutes = models.IntegerField(db_column="timeLimitMinutes", default=30)

    class Meta(PrismaModel.Meta):
        db_table = "Scenario"


class Project(PrismaModel):
    domain = fk(TechnologyDomain, "domainId", "projects")
    lab = models.OneToOneField(LabTemplate, models.DO_NOTHING, db_column="labId", related_name="project")
    slug = models.CharField(max_length=200, unique=True)
    title = models.TextField()
    summary = models.TextField()
    requirements_md = models.TextField(db_column="requirementsMd")
    architecture = models.TextField()
    evaluation_md = models.TextField(db_column="evaluationMd")
    sort_order = models.IntegerField(db_column="sortOrder", default=0)

    class Meta(PrismaModel.Meta):
        db_table = "Project"
        ordering = ["sort_order"]

    def __str__(self) -> str:
        return self.title


class ProjectSubmission(PrismaModel):
    user = fk(AppUser, "userId", "project_submissions")
    project = fk(Project, "projectId", "submissions")
    session_id = models.TextField(db_column="sessionId", null=True, blank=True)
    score = models.IntegerField()
    passed = models.BooleanField()
    created_at = models.DateTimeField(db_column="createdAt", default=now)

    class Meta(PrismaModel.Meta):
        db_table = "ProjectSubmission"


class Assessment(PrismaModel):
    domain = fk(TechnologyDomain, "domainId", "assessments")
    slug = models.CharField(max_length=200, unique=True)
    title = models.TextField()
    skill_level = models.CharField(db_column="skillLevel", max_length=20, choices=SKILL_LEVELS)
    description = models.TextField()
    requirements = models.JSONField()
    sort_order = models.IntegerField(db_column="sortOrder", default=0)

    class Meta(PrismaModel.Meta):
        db_table = "Assessment"
        ordering = ["sort_order"]

    def __str__(self) -> str:
        return self.title


class Certificate(PrismaModel):
    user = fk(AppUser, "userId", "certificates")
    domain = fk(TechnologyDomain, "domainId", "certificates")
    skill_level = models.CharField(db_column="skillLevel", max_length=20, choices=SKILL_LEVELS)
    verification_code = models.CharField(db_column="verificationCode", max_length=100, unique=True)
    issued_at = models.DateTimeField(db_column="issuedAt", default=now)

    class Meta(PrismaModel.Meta):
        db_table = "Certificate"


class Skill(PrismaModel):
    domain = fk(TechnologyDomain, "domainId", "skills")
    slug = models.CharField(max_length=200, unique=True)
    name = models.TextField()

    class Meta(PrismaModel.Meta):
        db_table = "Skill"

    def __str__(self) -> str:
        return self.name


class LabSkill(models.Model):
    pk = models.CompositePrimaryKey("lab_id", "skill_id")
    lab = fk(LabTemplate, "labId", "skill_links")
    skill = fk(Skill, "skillId", "lab_links")
    points = models.IntegerField(default=10)

    class Meta:
        managed = False
        db_table = "LabSkill"


class UserSkill(models.Model):
    pk = models.CompositePrimaryKey("user_id", "skill_id")
    user = fk(AppUser, "userId", "skills")
    skill = fk(Skill, "skillId", "user_links")
    points = models.IntegerField(default=0)

    class Meta:
        managed = False
        db_table = "UserSkill"


# ─────────────────────────── Execution ───────────────────────────


class LabSession(PrismaModel):
    """Lab sessions are created and driven by the Node API; Python reads them."""

    user = fk(AppUser, "userId", "lab_sessions")
    lab = fk(LabTemplate, "labId", "sessions")
    status = models.CharField(max_length=20, choices=SESSION_STATUS, default="PROVISIONING")
    provider_key = models.TextField(db_column="providerKey")
    status_message = models.TextField(db_column="statusMessage", null=True, blank=True)
    started_at = models.DateTimeField(db_column="startedAt", default=now)
    ready_at = models.DateTimeField(db_column="readyAt", null=True, blank=True)
    expires_at = models.DateTimeField(db_column="expiresAt")
    ended_at = models.DateTimeField(db_column="endedAt", null=True, blank=True)
    last_activity_at = models.DateTimeField(db_column="lastActivityAt", default=now)

    class Meta(PrismaModel.Meta):
        db_table = "LabSession"
        ordering = ["-started_at"]


class LabEnvironment(PrismaModel):
    session = models.OneToOneField(LabSession, models.DO_NOTHING, db_column="sessionId", related_name="environment")
    provider_key = models.TextField(db_column="providerKey")
    external_id = models.TextField(db_column="externalId")
    worker_host = models.TextField(db_column="workerHost", default="local")
    metadata = models.JSONField(default=dict)
    created_at = models.DateTimeField(db_column="createdAt", default=now)
    destroyed_at = models.DateTimeField(db_column="destroyedAt", null=True, blank=True)

    class Meta(PrismaModel.Meta):
        db_table = "LabEnvironment"


class ValidationRun(PrismaModel):
    session = fk(LabSession, "sessionId", "validation_runs")
    user = fk(AppUser, "userId", "validation_runs")
    lab = fk(LabTemplate, "labId", "validation_runs")
    passed = models.BooleanField()
    score = models.IntegerField()
    results = models.JSONField()
    created_at = models.DateTimeField(db_column="createdAt", default=now)

    class Meta(PrismaModel.Meta):
        db_table = "ValidationRun"
        ordering = ["-created_at"]


# ─────────────────────────── Progress ───────────────────────────


class UserProgress(PrismaModel):
    user = fk(AppUser, "userId", "progress")
    lab = fk(LabTemplate, "labId", "progress")
    status = models.CharField(max_length=20, choices=PROGRESS_STATUS, default="NOT_STARTED")
    best_score = models.IntegerField(db_column="bestScore", default=0)
    attempts = models.IntegerField(default=0)
    hints_used = models.IntegerField(db_column="hintsUsed", default=0)
    time_spent_sec = models.IntegerField(db_column="timeSpentSec", default=0)
    started_at = models.DateTimeField(db_column="startedAt", default=now)
    completed_at = models.DateTimeField(db_column="completedAt", null=True, blank=True)
    updated_at = models.DateTimeField(db_column="updatedAt", auto_now=True)

    class Meta(PrismaModel.Meta):
        db_table = "UserProgress"


class LessonProgress(models.Model):
    pk = models.CompositePrimaryKey("user_id", "lesson_id")
    user = fk(AppUser, "userId", "lesson_progress")
    lesson = fk(Lesson, "lessonId", "progress")
    completed_at = models.DateTimeField(db_column="completedAt", default=now)

    class Meta:
        managed = False
        db_table = "LessonProgress"


class UserActivity(models.Model):
    pk = models.CompositePrimaryKey("user_id", "day")
    user = fk(AppUser, "userId", "activity")
    day = models.DateField()
    lab_seconds = models.IntegerField(db_column="labSeconds", default=0)
    events = models.IntegerField(default=0)

    class Meta:
        managed = False
        db_table = "UserActivity"


class Achievement(PrismaModel):
    domain = fk(TechnologyDomain, "domainId", "achievements", null=True)
    slug = models.CharField(max_length=200, unique=True)
    title = models.TextField()
    description = models.TextField()
    criteria = models.JSONField()

    class Meta(PrismaModel.Meta):
        db_table = "Achievement"

    def __str__(self) -> str:
        return self.title


class UserAchievement(models.Model):
    pk = models.CompositePrimaryKey("user_id", "achievement_id")
    user = fk(AppUser, "userId", "achievements")
    achievement = fk(Achievement, "achievementId", "earned_by")
    earned_at = models.DateTimeField(db_column="earnedAt", default=now)

    class Meta:
        managed = False
        db_table = "UserAchievement"


class UserNote(PrismaModel):
    user = fk(AppUser, "userId", "notes")
    lab = fk(LabTemplate, "labId", "notes", null=True)
    lesson = fk(Lesson, "lessonId", "notes", null=True)
    body = models.TextField()
    created_at = models.DateTimeField(db_column="createdAt", default=now)
    updated_at = models.DateTimeField(db_column="updatedAt", auto_now=True)

    class Meta(PrismaModel.Meta):
        db_table = "UserNote"
        ordering = ["-updated_at"]


# ─────────────────────────── Reference ───────────────────────────


class CommandReference(PrismaModel):
    domain = fk(TechnologyDomain, "domainId", "commands")
    slug = models.CharField(max_length=200, unique=True)
    category = models.TextField()
    command = models.TextField()
    syntax = models.TextField()
    description = models.TextField()
    parameters = models.JSONField(default=list)
    examples = models.JSONField(default=list)
    expected_output = models.TextField(db_column="expectedOutput", null=True, blank=True)
    related_labs = text_array(db_column="relatedLabs")
    sort_order = models.IntegerField(db_column="sortOrder", default=0)

    class Meta(PrismaModel.Meta):
        db_table = "CommandReference"
        ordering = ["sort_order"]

    def __str__(self) -> str:
        return self.command


class CommandBookmark(models.Model):
    pk = models.CompositePrimaryKey("user_id", "command_id")
    user = fk(AppUser, "userId", "bookmarks")
    command = fk(CommandReference, "commandId", "bookmarks")
    created_at = models.DateTimeField(db_column="createdAt", default=now)

    class Meta:
        managed = False
        db_table = "CommandBookmark"


# ─────────────────────────── Interview preparation ───────────────────────────


class InterviewQuestion(PrismaModel):
    slug = models.CharField(max_length=200, unique=True)
    domain = fk(TechnologyDomain, "domainId", "questions")
    category = models.TextField()
    topics = text_array()
    format = models.CharField(max_length=30, choices=QUESTION_FORMATS)
    difficulty = models.CharField(max_length=20, choices=DIFFICULTIES)
    level = models.CharField(max_length=20, choices=INTERVIEW_LEVELS)
    title = models.TextField()
    scenario_md = models.TextField(db_column="scenarioMd", default="", blank=True)
    prompt_md = models.TextField(db_column="promptMd")
    options = models.JSONField(null=True, blank=True)
    correct_option_id = models.TextField(db_column="correctOptionId", null=True, blank=True)
    reference_answer_md = models.TextField(db_column="referenceAnswerMd")
    explanation_md = models.TextField(db_column="explanationMd", default="", blank=True)
    key_points = models.JSONField(db_column="keyPoints", default=list, blank=True)
    hints = text_array()
    related_lab_slugs = text_array(db_column="relatedLabSlugs")
    practical_lab_slug = models.TextField(db_column="practicalLabSlug", null=True, blank=True)
    time_minutes = models.IntegerField(db_column="timeMinutes", default=5)
    sources = models.JSONField(default=list, blank=True)
    origin = models.CharField(max_length=30, choices=CONTENT_ORIGINS, default="ORIGINAL")
    status = models.CharField(max_length=20, choices=CONTENT_STATUS, default="DRAFT")
    publish_at = models.DateTimeField(db_column="publishAt", null=True, blank=True)
    week_key = models.TextField(db_column="weekKey", null=True, blank=True)
    content_hash = models.TextField(db_column="contentHash", editable=False)
    similar_to_id = models.TextField(db_column="similarToId", null=True, blank=True, editable=False)
    similarity = models.FloatField(null=True, blank=True, editable=False)
    research_item_id = models.TextField(db_column="researchItemId", null=True, blank=True, editable=False)
    review_notes = models.TextField(db_column="reviewNotes", null=True, blank=True)
    docs_verified = models.BooleanField(db_column="docsVerified", default=False)
    created_by_id = models.TextField(db_column="createdById", null=True, blank=True, editable=False)
    reviewed_by_id = models.TextField(db_column="reviewedById", null=True, blank=True, editable=False)
    reviewed_at = models.DateTimeField(db_column="reviewedAt", null=True, blank=True, editable=False)
    created_at = models.DateTimeField(db_column="createdAt", default=now, editable=False)
    updated_at = models.DateTimeField(db_column="updatedAt", auto_now=True)

    class Meta(PrismaModel.Meta):
        db_table = "InterviewQuestion"
        ordering = ["-publish_at", "title"]

    def __str__(self) -> str:
        return self.title


class InterviewSession(PrismaModel):
    user = fk(AppUser, "userId", "interview_sessions")
    level = models.CharField(max_length=20, choices=INTERVIEW_LEVELS)
    track = models.TextField()
    question_ids = text_array(db_column="questionIds")
    current_index = models.IntegerField(db_column="currentIndex", default=0)
    status = models.TextField(default="ACTIVE")
    started_at = models.DateTimeField(db_column="startedAt", default=now)
    completed_at = models.DateTimeField(db_column="completedAt", null=True, blank=True)

    class Meta(PrismaModel.Meta):
        db_table = "InterviewSession"
        ordering = ["-started_at"]


class InterviewAttempt(PrismaModel):
    user = fk(AppUser, "userId", "interview_attempts")
    question = fk(InterviewQuestion, "questionId", "attempts")
    session = fk(InterviewSession, "sessionId", "attempts", null=True)
    mode = models.TextField()
    answer = models.TextField()
    selected_option_id = models.TextField(db_column="selectedOptionId", null=True, blank=True)
    score = models.IntegerField()
    evaluator = models.TextField()
    evaluation = models.JSONField()
    created_at = models.DateTimeField(db_column="createdAt", default=now)

    class Meta(PrismaModel.Meta):
        db_table = "InterviewAttempt"
        ordering = ["-created_at"]


# ─────────────────────────── Research pipeline ───────────────────────────


class ResearchSource(PrismaModel):
    key = models.CharField(max_length=100, unique=True)
    name = models.TextField()
    kind = models.TextField()
    url = models.TextField()
    domain = models.TextField()
    official = models.BooleanField(default=True)
    enabled = models.BooleanField(default=True)
    last_run_at = models.DateTimeField(db_column="lastRunAt", null=True, blank=True)

    class Meta(PrismaModel.Meta):
        db_table = "ResearchSource"

    def __str__(self) -> str:
        return self.name


class ResearchItem(PrismaModel):
    source = fk(ResearchSource, "sourceId", "items")
    external_id = models.TextField(db_column="externalId")
    title = models.TextField()
    url = models.TextField()
    published_at = models.DateTimeField(db_column="publishedAt", null=True, blank=True)
    excerpt = models.TextField(default="", blank=True)
    status = models.TextField(default="NEW")
    created_at = models.DateTimeField(db_column="createdAt", default=now)

    class Meta(PrismaModel.Meta):
        db_table = "ResearchItem"
        ordering = ["-published_at"]

    def __str__(self) -> str:
        return self.title


class ResearchRun(PrismaModel):
    trigger = models.TextField()
    status = models.TextField(default="RUNNING")
    items_found = models.IntegerField(db_column="itemsFound", default=0)
    drafts_created = models.IntegerField(db_column="draftsCreated", default=0)
    log = models.TextField(default="", blank=True)
    started_at = models.DateTimeField(db_column="startedAt", default=now)
    finished_at = models.DateTimeField(db_column="finishedAt", null=True, blank=True)

    class Meta(PrismaModel.Meta):
        db_table = "ResearchRun"
        ordering = ["-started_at"]
