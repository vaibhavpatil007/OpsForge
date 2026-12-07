# 0004 – Curriculum as code

**Decision.** Lessons, labs, scenarios, projects, commands, competency rules and the original interview bank live in `packages/curriculum` as typed TypeScript, reviewed like code and checked by `npm run lint:content` (unique slugs, known rule types, valid cross references, answer keys, near-duplicate detection). The seed upserts by slug.

**Consequences.** Content changes are versioned and testable. Admin-authored interview challenges live only in the database (they go through the editorial workflow in ADR 0006); seeded questions keep their original publication week on re-seed.
