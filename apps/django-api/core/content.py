"""
Interview content rules shared by the admin site and the admin API. They mirror
apps/api/src/admin/content.ts so both APIs enforce the same release gate.
"""
from __future__ import annotations

from django.utils import timezone

from .models import InterviewQuestion
from .util import DUPLICATE_THRESHOLD, challenge_similarity, content_hash, iso_week_key, week_start

RELEASED = {"APPROVED", "SCHEDULED", "PUBLISHED"}


def release_problems(q: InterviewQuestion, acknowledge_duplicate: bool = False) -> list[str]:
    """Reasons a question may not be approved, scheduled or published (empty = OK)."""
    problems: list[str] = []
    if not q.sources:
        problems.append("at least one source reference is required")
    if not q.docs_verified:
        problems.append('the reviewer must confirm "verified against official documentation"')
    if q.options:
        if not q.correct_option_id or not any(o.get("id") == q.correct_option_id for o in q.options if isinstance(o, dict)):
            problems.append("correct option is missing")
    elif not q.key_points:
        problems.append("open questions need rubric key points")
    if q.similar_to_id and (q.similarity or 0) >= DUPLICATE_THRESHOLD and not acknowledge_duplicate:
        problems.append(f"possible duplicate (similarity {q.similarity:.2f}) – acknowledge to continue")
    return problems


def refresh_fingerprint(q: InterviewQuestion) -> None:
    """Recompute contentHash and the closest existing question (near-duplicate detection)."""
    q.content_hash = content_hash(q.title, q.prompt_md)
    best_id, best = None, 0.0
    others = InterviewQuestion.objects.exclude(pk=q.pk).filter(domain_id=q.domain_id).exclude(status="ARCHIVED").only("id", "title", "prompt_md", "content_hash")
    for other in others:
        sim = 1.0 if other.content_hash == q.content_hash else challenge_similarity(q.title, q.prompt_md, other.title, other.prompt_md)
        if sim > best:
            best_id, best = other.id, sim
    q.similar_to_id, q.similarity = (best_id, round(best, 4)) if best_id else (None, None)


TRANSITIONS = {"submit", "approve", "schedule", "publish", "reject", "archive", "unpublish"}


def apply_transition(q: InterviewQuestion, action: str, reviewer_id: str | None, *, publish_at=None, notes: str | None = None, acknowledge_duplicate=False) -> list[str]:
    """Apply an editorial action in place. Returns gate problems (nothing changed if non-empty)."""
    if action not in TRANSITIONS:
        return [f"unknown action {action}"]
    now = timezone.now()
    if action in {"approve", "schedule", "publish"}:
        problems = release_problems(q, acknowledge_duplicate)
        if problems:
            return problems
    if action == "submit":
        q.status = "IN_REVIEW"
    elif action == "approve":
        q.status, q.reviewed_by_id, q.reviewed_at = "APPROVED", reviewer_id, now
        q.review_notes = notes or q.review_notes
    elif action == "schedule":
        if publish_at is None:
            return ["publishAt is required to schedule"]
        if publish_at <= now:
            return ["publishAt must be in the future – use publish instead"]
        q.status, q.publish_at, q.week_key = "SCHEDULED", publish_at, iso_week_key(publish_at)
        q.reviewed_by_id, q.reviewed_at = reviewer_id, now
    elif action == "publish":
        q.status, q.publish_at, q.week_key = "PUBLISHED", now, iso_week_key(week_start(now))
        q.reviewed_by_id, q.reviewed_at = reviewer_id, now
    elif action == "reject":
        q.status, q.reviewed_by_id, q.reviewed_at = "REJECTED", reviewer_id, now
        q.review_notes = notes or q.review_notes
    else:  # archive / unpublish
        q.status = "ARCHIVED"
    return []


def visible_questions(track: str | None = None):
    """Questions learners may see: published (or scheduled and due), in an available technology."""
    qs = InterviewQuestion.objects.filter(status__in=["PUBLISHED", "SCHEDULED"], publish_at__lte=timezone.now(), domain__status="AVAILABLE")
    if track:
        qs = qs.filter(domain__slug=track)
    return qs.select_related("domain")


__all__ = ["RELEASED", "release_problems", "refresh_fingerprint", "apply_transition", "visible_questions"]
