import { Router } from "express";
import { z } from "zod";
import { prisma, Prisma } from "@dockerlab/db";
import { contentHash, DUPLICATE_THRESHOLD, isoWeekKey, weekStart } from "@dockerlab/curriculum";
import { currentUser, requireAdmin } from "../auth/auth";
import { ah, badRequest, conflict, notFound, parse } from "../lib/http";
import { mostSimilar, runResearch } from "../research/pipeline";

/**
 * Editorial workflow for interview challenges:
 *   DRAFT → IN_REVIEW → APPROVED → SCHEDULED/PUBLISHED   (REJECTED / ARCHIVED at any point)
 * Publishing gates: sources present, answer key complete, reviewer confirmed the
 * content against official docs, and explicit acknowledgement for near-duplicates.
 */
export const contentRouter = Router();
contentRouter.use(requireAdmin);

const FORMATS = ["MULTIPLE_CHOICE", "EXPLAIN_OUTPUT", "TROUBLESHOOTING", "SCENARIO", "COMMAND_LINE", "CONFIG_DEBUG", "ARCHITECTURE", "PERFORMANCE", "SECURITY", "INCIDENT"] as const;
const STATUSES = ["DRAFT", "IN_REVIEW", "APPROVED", "SCHEDULED", "PUBLISHED", "REJECTED", "ARCHIVED"] as const;

const editable = z.object({
  title: z.string().trim().min(5).max(160),
  format: z.enum(FORMATS),
  difficulty: z.enum(["EASY", "MEDIUM", "HARD", "EXPERT"]),
  level: z.enum(["BEGINNER", "INTERMEDIATE", "ADVANCED", "SENIOR"]),
  category: z.string().trim().min(2).max(40),
  topics: z.array(z.string().trim().min(1).max(40)).max(8),
  scenarioMd: z.string().max(20_000).default(""),
  promptMd: z.string().trim().min(10).max(20_000),
  options: z.array(z.object({ id: z.string().min(1).max(4), text: z.string().min(1).max(500) })).max(6).nullable(),
  correctOptionId: z.string().max(4).nullable(),
  referenceAnswerMd: z.string().trim().min(10).max(30_000),
  explanationMd: z.string().max(20_000).default(""),
  keyPoints: z.array(z.object({ point: z.string().min(3).max(300), keywords: z.array(z.string().min(1).max(60)).min(1).max(12) })).max(10),
  hints: z.array(z.string().max(300)).max(6),
  relatedLabSlugs: z.array(z.string()).max(10),
  practicalLabSlug: z.string().nullable(),
  timeMinutes: z.number().int().min(1).max(60),
  sources: z.array(z.object({ title: z.string().min(1).max(200), url: z.string().url().startsWith("https://"), publisher: z.string().max(100).default(""), role: z.string().optional() })).max(10),
  origin: z.enum(["ORIGINAL", "ADAPTED_FROM_SOURCE", "AI_DRAFT"]),
  reviewNotes: z.string().max(5000).nullable().optional(),
  docsVerified: z.boolean().optional(),
});

async function withSimilarity(data: { title: string; promptMd: string }, id?: string) {
  const sim = await mostSimilar(data, id);
  return { contentHash: contentHash(data.title, data.promptMd), similarToId: sim && sim.similarity >= DUPLICATE_THRESHOLD ? sim.id : null, similarity: sim?.similarity ?? null };
}

async function validateLabs(slugs: string[]) {
  if (!slugs.length) return;
  const found = await prisma.labTemplate.findMany({ where: { slug: { in: slugs } }, select: { slug: true } });
  const missing = slugs.filter((s) => !found.some((f) => f.slug === s));
  if (missing.length) throw badRequest(`Unknown lab slugs: ${missing.join(", ")}`);
}

contentRouter.get(
  "/questions",
  ah(async (req, res) => {
    const status = typeof req.query.status === "string" && (STATUSES as readonly string[]).includes(req.query.status) ? (req.query.status as (typeof STATUSES)[number]) : undefined;
    const rows = await prisma.interviewQuestion.findMany({ where: status ? { status } : {}, orderBy: [{ updatedAt: "desc" }], take: 300, select: { id: true, slug: true, title: true, format: true, difficulty: true, level: true, status: true, origin: true, publishAt: true, weekKey: true, similarity: true, similarToId: true, docsVerified: true, updatedAt: true, _count: { select: { attempts: true } } } });
    const counts = await prisma.interviewQuestion.groupBy({ by: ["status"], _count: true });
    res.json({ rows, counts: Object.fromEntries(counts.map((c) => [c.status, c._count])) });
  }),
);

contentRouter.get(
  "/questions/:id",
  ah(async (req, res) => {
    const q = await prisma.interviewQuestion.findUnique({ where: { id: req.params.id } });
    if (!q) throw notFound();
    const similar = q.similarToId ? await prisma.interviewQuestion.findUnique({ where: { id: q.similarToId }, select: { id: true, slug: true, title: true, promptMd: true, status: true } }) : null;
    const item = q.researchItemId ? await prisma.researchItem.findUnique({ where: { id: q.researchItemId }, include: { source: { select: { name: true, official: true } } } }) : null;
    res.json({ question: q, similar, researchItem: item });
  }),
);

contentRouter.post(
  "/questions",
  ah(async (req, res) => {
    const body = parse(editable.extend({ researchItemId: z.string().optional() }), req.body);
    await validateLabs([...body.relatedLabSlugs, ...(body.practicalLabSlug ? [body.practicalLabSlug] : [])]);
    const docker = await prisma.technologyDomain.findFirstOrThrow({ where: { slug: body.category.startsWith("kubernetes") ? "kubernetes" : "docker" } });
    const slug = `q-${body.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 50).replace(/-+$/, "")}-${Date.now().toString(36)}`;
    const { researchItemId, ...rest } = body;
    const q = await prisma.interviewQuestion.create({
      data: {
        ...rest,
        slug,
        domainId: docker.id,
        options: rest.options ? (rest.options as unknown as Prisma.InputJsonValue) : undefined,
        keyPoints: rest.keyPoints as unknown as Prisma.InputJsonValue,
        sources: rest.sources.map((s) => ({ ...s, retrievedAt: new Date().toISOString().slice(0, 10) })) as unknown as Prisma.InputJsonValue,
        status: "DRAFT",
        createdById: currentUser(req).id,
        researchItemId: researchItemId ?? null,
        ...(await withSimilarity(rest)),
      },
    });
    if (researchItemId) await prisma.researchItem.update({ where: { id: researchItemId }, data: { status: "DRAFTED" } }).catch(() => {});
    res.status(201).json(q);
  }),
);

contentRouter.patch(
  "/questions/:id",
  ah(async (req, res) => {
    const body = parse(editable.partial(), req.body);
    const q = await prisma.interviewQuestion.findUnique({ where: { id: req.params.id } });
    if (!q) throw notFound();
    await validateLabs([...(body.relatedLabSlugs ?? []), ...(body.practicalLabSlug ? [body.practicalLabSlug] : [])]);
    const merged = { title: body.title ?? q.title, promptMd: body.promptMd ?? q.promptMd };
    const contentChanged = body.title !== undefined || body.promptMd !== undefined || body.referenceAnswerMd !== undefined || body.options !== undefined;
    const updated = await prisma.interviewQuestion.update({
      where: { id: q.id },
      data: {
        ...body,
        options: body.options === undefined ? undefined : body.options ? (body.options as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
        keyPoints: body.keyPoints ? (body.keyPoints as unknown as Prisma.InputJsonValue) : undefined,
        sources: body.sources ? (body.sources as unknown as Prisma.InputJsonValue) : undefined,
        // Editing reviewed content sends it back for review and clears the verification.
        ...(contentChanged && ["APPROVED", "SCHEDULED", "PUBLISHED"].includes(q.status) ? { status: "IN_REVIEW", docsVerified: false } : {}),
        ...(await withSimilarity(merged, q.id)),
      },
    });
    res.json(updated);
  }),
);

const transition = z.object({
  action: z.enum(["submit", "approve", "schedule", "publish", "reject", "archive", "unpublish"]),
  publishAt: z.string().datetime().optional(),
  notes: z.string().max(5000).optional(),
  acknowledgeDuplicate: z.boolean().optional(),
});

contentRouter.post(
  "/questions/:id/transition",
  ah(async (req, res) => {
    const body = parse(transition, req.body);
    const q = await prisma.interviewQuestion.findUnique({ where: { id: req.params.id } });
    if (!q) throw notFound();
    const reviewer = currentUser(req).id;

    const releaseGate = () => {
      const problems: string[] = [];
      const sources = (q.sources as { url?: string }[]) ?? [];
      if (!sources.length) problems.push("at least one source reference is required");
      if (!q.docsVerified) problems.push('the reviewer must confirm "verified against official documentation"');
      const options = (q.options as { id: string }[] | null) ?? null;
      if (options?.length) {
        if (!q.correctOptionId || !options.some((o) => o.id === q.correctOptionId)) problems.push("correct option is missing");
      } else if (!((q.keyPoints as unknown[]) ?? []).length) problems.push("open questions need rubric key points");
      if (q.similarToId && (q.similarity ?? 0) >= DUPLICATE_THRESHOLD && !body.acknowledgeDuplicate) problems.push(`possible duplicate (similarity ${(q.similarity ?? 0).toFixed(2)}) – acknowledge to continue`);
      if (problems.length) throw conflict(`Cannot release: ${problems.join("; ")}`, problems);
    };

    let data: Prisma.InterviewQuestionUpdateInput;
    switch (body.action) {
      case "submit":
        data = { status: "IN_REVIEW" };
        break;
      case "approve":
        releaseGate();
        data = { status: "APPROVED", reviewedById: reviewer, reviewedAt: new Date(), reviewNotes: body.notes ?? q.reviewNotes };
        break;
      case "schedule": {
        releaseGate();
        if (!body.publishAt) throw badRequest("publishAt is required to schedule");
        const at = new Date(body.publishAt);
        if (at.getTime() <= Date.now()) throw badRequest("publishAt must be in the future – use publish instead");
        data = { status: "SCHEDULED", publishAt: at, weekKey: isoWeekKey(at), reviewedById: reviewer, reviewedAt: new Date() };
        break;
      }
      case "publish": {
        releaseGate();
        const now = new Date();
        data = { status: "PUBLISHED", publishAt: now, weekKey: isoWeekKey(weekStart(now)), reviewedById: reviewer, reviewedAt: now };
        break;
      }
      case "reject":
        data = { status: "REJECTED", reviewNotes: body.notes ?? q.reviewNotes, reviewedById: reviewer, reviewedAt: new Date() };
        break;
      case "archive":
      case "unpublish":
        data = { status: "ARCHIVED" };
        break;
    }
    res.json(await prisma.interviewQuestion.update({ where: { id: q.id }, data }));
  }),
);

// ── Research inbox & runs ──

contentRouter.get(
  "/research/items",
  ah(async (req, res) => {
    const status = typeof req.query.status === "string" ? req.query.status : "NEW";
    res.json(await prisma.researchItem.findMany({ where: { status }, include: { source: { select: { name: true, domain: true, official: true } } }, orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }], take: 100 }));
  }),
);

contentRouter.patch(
  "/research/items/:id",
  ah(async (req, res) => {
    const body = parse(z.object({ status: z.enum(["NEW", "IGNORED", "DRAFTED"]) }), req.body);
    res.json(await prisma.researchItem.update({ where: { id: req.params.id }, data: body }));
  }),
);

contentRouter.get("/research/sources", ah(async (_req, res) => res.json(await prisma.researchSource.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { items: true } } } }))));

contentRouter.patch(
  "/research/sources/:id",
  ah(async (req, res) => {
    const body = parse(z.object({ enabled: z.boolean() }), req.body);
    res.json(await prisma.researchSource.update({ where: { id: req.params.id }, data: body }));
  }),
);

contentRouter.get("/research/runs", ah(async (_req, res) => res.json(await prisma.researchRun.findMany({ orderBy: { startedAt: "desc" }, take: 20 }))));

contentRouter.post(
  "/research/run",
  ah(async (_req, res) => {
    try {
      res.json(await runResearch("manual"));
    } catch (e) {
      throw conflict((e as Error).message);
    }
  }),
);
