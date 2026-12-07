import { Router } from "express";
import { z } from "zod";
import { prisma } from "@dockerlab/db";
import { currentUser, requireAuth } from "../auth/auth";
import { ah, parse, rateLimit } from "../lib/http";
import { getAi } from "../ai/provider";
import { answerInSession, createSession, getVisibleQuestion, hasAttempted, interviewProgress, questionDto, sessionState, submitAttempt, visibleWhere, weekly } from "./service";

export const interviewRouter = Router();
interviewRouter.use(requireAuth);

const answerLimiter = rateLimit({ windowMs: 60_000, max: 20, key: (req) => `iv:${req.user?.id}` });

const FORMATS = ["MULTIPLE_CHOICE", "EXPLAIN_OUTPUT", "TROUBLESHOOTING", "SCENARIO", "COMMAND_LINE", "CONFIG_DEBUG", "ARCHITECTURE", "PERFORMANCE", "SECURITY", "INCIDENT"] as const;
const LEVELS = ["BEGINNER", "INTERMEDIATE", "ADVANCED", "SENIOR"] as const;

interviewRouter.get(
  "/meta",
  ah(async (_req, res) => {
    const qs = await prisma.interviewQuestion.findMany({ where: visibleWhere(), select: { topics: true, category: true, domain: { select: { slug: true, name: true } } } });
    const tracks = new Map(qs.map((q) => [q.domain.slug, q.domain.name]));
    res.json({
      tracks: [...tracks].map(([slug, name]) => ({ slug, name, count: qs.filter((q) => q.domain.slug === slug).length })),
      formats: FORMATS,
      levels: LEVELS,
      topics: [...new Set(qs.flatMap((q) => q.topics))].sort(),
      categories: [...new Set(qs.map((q) => q.category))].sort(),
      total: qs.length,
      aiEvaluation: !!getAi(),
    });
  }),
);

interviewRouter.get(
  "/questions",
  ah(async (req, res) => {
    const q = parse(
      z.object({ format: z.enum(FORMATS).optional(), level: z.enum(LEVELS).optional(), topic: z.string().max(60).optional(), q: z.string().max(100).optional(), track: z.string().max(40).optional() }),
      req.query,
    );
    const userId = currentUser(req).id;
    const rows = await prisma.interviewQuestion.findMany({
      where: {
        ...visibleWhere(q.track),
        format: q.format,
        level: q.level,
        ...(q.topic ? { topics: { has: q.topic } } : {}),
        ...(q.q ? { OR: [{ title: { contains: q.q, mode: "insensitive" } }, { promptMd: { contains: q.q, mode: "insensitive" } }] } : {}),
      },
      orderBy: [{ publishAt: "desc" }, { title: "asc" }],
      include: { domain: { select: { slug: true } } },
    });
    const attempts = await prisma.interviewAttempt.groupBy({ by: ["questionId"], where: { userId }, _max: { score: true } });
    const best = new Map(attempts.map((a) => [a.questionId, a._max.score]));
    res.json(rows.map((r) => ({ ...questionDto(r), attempted: best.has(r.id), bestScore: best.get(r.id) ?? null })));
  }),
);

interviewRouter.get(
  "/questions/:slug",
  ah(async (req, res) => {
    const q = await getVisibleQuestion(req.params.slug);
    // The solution becomes visible once the learner has made an attempt.
    res.json(questionDto(q, { reveal: await hasAttempted(currentUser(req).id, q.id) }));
  }),
);

const answerBody = z.object({ answer: z.string().max(10_000).default(""), selectedOptionId: z.string().max(10).nullish(), mode: z.enum(["practice", "weekly"]).default("practice") });

interviewRouter.post(
  "/questions/:slug/attempt",
  answerLimiter,
  ah(async (req, res) => {
    const body = parse(answerBody, req.body);
    const q = await getVisibleQuestion(req.params.slug);
    res.json(await submitAttempt(currentUser(req).id, q, body));
  }),
);

interviewRouter.get(
  "/weekly",
  ah(async (req, res) => {
    const week = typeof req.query.week === "string" && /^\d{4}-W\d{2}$/.test(req.query.week) ? req.query.week : undefined;
    res.json(await weekly(currentUser(req).id, week));
  }),
);

interviewRouter.get("/progress", ah(async (req, res) => res.json(await interviewProgress(currentUser(req).id))));

interviewRouter.post(
  "/sessions",
  ah(async (req, res) => {
    const body = parse(z.object({ level: z.enum(LEVELS), count: z.number().int().min(3).max(15).default(6), focus: z.string().max(60).optional(), track: z.string().max(40).optional() }), req.body);
    res.status(201).json(await createSession(currentUser(req).id, body));
  }),
);

interviewRouter.get("/sessions/:id", ah(async (req, res) => res.json(await sessionState(currentUser(req).id, req.params.id))));

interviewRouter.post(
  "/sessions/:id/answer",
  answerLimiter,
  ah(async (req, res) => {
    const body = parse(answerBody.omit({ mode: true }), req.body);
    res.json(await answerInSession(currentUser(req).id, req.params.id, body));
  }),
);

interviewRouter.post(
  "/sessions/:id/abandon",
  ah(async (req, res) => {
    await prisma.interviewSession.updateMany({ where: { id: req.params.id, userId: currentUser(req).id, status: "ACTIVE" }, data: { status: "ABANDONED", completedAt: new Date() } });
    res.json({ ok: true });
  }),
);
