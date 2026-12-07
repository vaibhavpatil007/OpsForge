# 0006 – Human-gated interview content and research

**Context.** The platform should introduce fresh challenges weekly, including topics discovered from the ecosystem, without publishing inaccurate or copied material.

**Decision.**
- Editorial states: DRAFT → IN_REVIEW → APPROVED → SCHEDULED/PUBLISHED (REJECTED/ARCHIVED). Learners only see PUBLISHED, or SCHEDULED whose `publishAt` has passed.
- Release gates (server-side): ≥1 source reference, complete answer key (correct option or rubric), reviewer confirmation "verified against official documentation", and explicit acknowledgement when similarity to existing content ≥ 0.55. Editing reviewed content returns it to review and clears verification.
- Research job (weekly, in-process): reads only GitHub Releases APIs and RSS/Atom feeds of official sources, stores title/link/date and a ≤400-character excerpt – never full articles. With AI configured it drafts *original* challenges inspired by new items (origin AI_DRAFT, status IN_REVIEW, inspiration link + "suggested – verify" doc links). It never publishes.
- Origin is recorded and shown: ORIGINAL, ADAPTED_FROM_SOURCE, AI_DRAFT ("AI-assisted, human-reviewed" for learners).
- Duplicate detection: FNV-1a fingerprint of normalized text (exact) + word-3-shingle Jaccard similarity (near-duplicates).

**Consequences.** A human reviewer is always in the loop. Weekly cadence depends on reviewers approving drafts; the seeded original bank covers the initial weeks.
