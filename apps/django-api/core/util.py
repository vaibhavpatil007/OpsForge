"""
Python ports of packages/curriculum/src/interview/util.ts. They must produce the
same results as the TypeScript versions (content hashes are stored in the
database and compared by both APIs); core/tests/test_util.py pins this.
"""
from __future__ import annotations

import re
from datetime import date, datetime, timedelta

STOP = {
    "the", "a", "an", "and", "or", "of", "to", "in", "on", "for", "is", "are", "with", "this", "that", "it", "as", "be",
    "by", "your", "you", "what", "how", "why", "which", "do", "does",
}
DUPLICATE_THRESHOLD = 0.55


def week_start(d: datetime) -> datetime:
    """Monday 00:00 UTC of the ISO week containing d (naive UTC)."""
    day = datetime(d.year, d.month, d.day)
    return day - timedelta(days=day.isoweekday() - 1)


def iso_week_key(d: datetime | date) -> str:
    """ISO-8601 week key, e.g. "2026-W49"."""
    year, week, _ = d.isocalendar()
    return f"{year}-W{week:02d}"


def normalize_text(s: str) -> list[str]:
    s = s.lower()
    s = re.sub(r"```[\s\S]*?```", " ", s)
    s = re.sub(r"[^a-z0-9\s-]", " ", s)
    return [w for w in re.split(r"\s+", s) if len(w) > 1 and w not in STOP]


def shingles(s: str, k: int = 3) -> set[str]:
    w = normalize_text(s)
    if len(w) < k:
        return {" ".join(w)} if w else set()
    return {" ".join(w[i : i + k]) for i in range(len(w) - k + 1)}


def jaccard(a: set[str], b: set[str]) -> float:
    if not a and not b:
        return 1.0
    inter = len(a & b)
    return inter / (len(a) + len(b) - inter)


def challenge_similarity(a_title: str, a_prompt: str, b_title: str, b_prompt: str) -> float:
    return jaccard(shingles(f"{a_title} {a_prompt}"), shingles(f"{b_title} {b_prompt}"))


def content_hash(title: str, prompt_md: str) -> str:
    """64-bit FNV-1a of normalized title + prompt, hex (same as the TypeScript contentHash)."""
    text = " ".join(normalize_text(f"{title} {prompt_md}"))
    h = 0xCBF29CE484222325
    for ch in text:
        h ^= ord(ch)
        h = (h * 0x100000001B3) & 0xFFFFFFFFFFFFFFFF
    return format(h, "016x")
