import { Router } from "express";
import { z } from "zod";
import { prisma, type Prisma } from "@dockerlab/db";
import { currentUser, requireAuth } from "../auth/auth";
import { ah, badRequest, conflict, notFound, parse } from "../lib/http";
import { recordActivity } from "../progress/service";

export const catalogRouter = Router();
catalogRouter.use(requireAuth);

catalogRouter.get(
  "/domains",
  ah(async (req, res) => {
    const domains = await prisma.technologyDomain.findMany({
      orderBy: { sortOrder: "asc" },
      include: { _count: { select: { labs: true, modules: true } }, paths: { where: { published: true }, select: { slug: true, title: true } } },
    });
    const userId = currentUser(req).id;
    const done = await prisma.userProgress.groupBy({ by: ["labId"], where: { userId, status: "COMPLETED" } });
    const doneIds = done.map((d) => d.labId);
    const result = await Promise.all(
      domains.map(async (d) => ({
        slug: d.slug,
        name: d.name,
        category: d.category,
        description: d.description,
        status: d.status,
        paths: d.status === "AVAILABLE" ? d.paths : [],
        // Metrics only for domains that really have content.
        stats:
          d.status === "AVAILABLE"
            ? {
                modules: d._count.modules,
                labs: await prisma.labTemplate.count({ where: { domainId: d.id, published: true, NOT: { kind: "LAB", moduleId: null } } }),
                completed: await prisma.labTemplate.count({ where: { domainId: d.id, id: { in: doneIds }, NOT: { kind: "LAB", moduleId: null } } }),
              }
            : null,
      })),
    );
    res.json(result);
  }),
);

catalogRouter.get(
  "/paths/:slug",
  ah(async (req, res) => {
    const userId = currentUser(req).id;
    const path = await prisma.learningPath.findUnique({
      where: { slug: req.params.slug },
      include: {
        domain: true,
        modules: {
          orderBy: { sortOrder: "asc" },
          include: {
            lessons: { orderBy: { sortOrder: "asc" }, select: { id: true, slug: true, title: true, estimatedMinutes: true } },
            labs: { where: { published: true }, orderBy: { sortOrder: "asc" }, select: { id: true, slug: true, title: true, difficulty: true, estimatedMinutes: true, kind: true } },
          },
        },
      },
    });
    if (!path || path.domain.status !== "AVAILABLE") throw notFound("Learning path not found");
    const [progress, lessonProgress] = await Promise.all([
      prisma.userProgress.findMany({ where: { userId }, select: { labId: true, status: true, bestScore: true } }),
      prisma.lessonProgress.findMany({ where: { userId }, select: { lessonId: true } }),
    ]);
    const p = new Map(progress.map((x) => [x.labId, x]));
    const lessonsDone = new Set(lessonProgress.map((l) => l.lessonId));
    res.json({
      slug: path.slug,
      title: path.title,
      description: path.description,
      domain: { slug: path.domain.slug, name: path.domain.name },
      modules: path.modules.map((m) => ({
        slug: m.slug,
        title: m.title,
        summary: m.summary,
        stage: m.stage,
        levelNumber: m.levelNumber,
        topics: m.topics,
        lessons: m.lessons.map((l) => ({ slug: l.slug, title: l.title, estimatedMinutes: l.estimatedMinutes, completed: lessonsDone.has(l.id) })),
        labs: m.labs.map((l) => ({ slug: l.slug, title: l.title, difficulty: l.difficulty, estimatedMinutes: l.estimatedMinutes, status: p.get(l.id)?.status ?? "NOT_STARTED", bestScore: p.get(l.id)?.bestScore ?? 0 })),
      })),
    });
  }),
);

catalogRouter.get(
  "/lessons/:slug",
  ah(async (req, res) => {
    const userId = currentUser(req).id;
    const lesson = await prisma.lesson.findUnique({
      where: { slug: req.params.slug },
      include: { module: { include: { lessons: { orderBy: { sortOrder: "asc" }, select: { slug: true, title: true } }, labs: { where: { published: true }, orderBy: { sortOrder: "asc" }, select: { slug: true, title: true } }, path: { select: { slug: true } } } } },
    });
    if (!lesson) throw notFound("Lesson not found");
    const done = await prisma.lessonProgress.findUnique({ where: { userId_lessonId: { userId, lessonId: lesson.id } } });
    res.json({
      slug: lesson.slug,
      title: lesson.title,
      contentMd: lesson.contentMd,
      estimatedMinutes: lesson.estimatedMinutes,
      completed: !!done,
      module: { slug: lesson.module.slug, title: lesson.module.title, pathSlug: lesson.module.path.slug, lessons: lesson.module.lessons, labs: lesson.module.labs },
    });
  }),
);

catalogRouter.post(
  "/lessons/:slug/complete",
  ah(async (req, res) => {
    const userId = currentUser(req).id;
    const lesson = await prisma.lesson.findUnique({ where: { slug: req.params.slug } });
    if (!lesson) throw notFound("Lesson not found");
    await prisma.lessonProgress.upsert({ where: { userId_lessonId: { userId, lessonId: lesson.id } }, update: {}, create: { userId, lessonId: lesson.id } });
    await recordActivity(userId, { events: 1 });
    res.json({ ok: true });
  }),
);

const listQuery = z.object({
  kind: z.enum(["LAB", "SCENARIO", "PROJECT", "ASSESSMENT"]).optional(),
  stage: z.enum(["BEGINNER", "INTERMEDIATE", "ADVANCED", "EXPERT"]).optional(),
  domain: z.string().optional(),
});

catalogRouter.get(
  "/labs",
  ah(async (req, res) => {
    const q = parse(listQuery, req.query);
    const userId = currentUser(req).id;
    const where: Prisma.LabTemplateWhereInput = { published: true, kind: q.kind, stage: q.stage, domain: { status: "AVAILABLE", ...(q.domain ? { slug: q.domain } : {}) } };
    const labs = await prisma.labTemplate.findMany({
      where,
      orderBy: [{ module: { sortOrder: "asc" } }, { sortOrder: "asc" }],
      include: { module: { select: { slug: true, title: true, levelNumber: true } }, domain: { select: { slug: true, name: true } }, scenario: { select: { problem: true, timeLimitMinutes: true } }, project: { select: { slug: true, summary: true } }, _count: { select: { tasks: true } } },
    });
    const progress = await prisma.userProgress.findMany({ where: { userId, labId: { in: labs.map((l) => l.id) } } });
    const p = new Map(progress.map((x) => [x.labId, x]));
    res.json(
      labs.map((l) => ({
        slug: l.slug,
        title: l.title,
        kind: l.kind,
        difficulty: l.difficulty,
        stage: l.stage,
        estimatedMinutes: l.estimatedMinutes,
        objective: l.objective,
        module: l.module,
        domain: l.domain,
        tasks: l._count.tasks,
        problem: l.scenario?.problem ?? null,
        timeLimitMinutes: l.scenario?.timeLimitMinutes ?? null,
        project: l.project,
        tier: (l.environment as unknown as { tier?: string }).tier ?? "standard",
        progress: { status: p.get(l.id)?.status ?? "NOT_STARTED", bestScore: p.get(l.id)?.bestScore ?? 0, attempts: p.get(l.id)?.attempts ?? 0 },
      })),
    );
  }),
);

catalogRouter.get(
  "/labs/:slug",
  ah(async (req, res) => {
    const userId = currentUser(req).id;
    const lab = await prisma.labTemplate.findUnique({
      where: { slug: req.params.slug },
      include: {
        domain: true,
        module: { select: { slug: true, title: true, levelNumber: true, path: { select: { slug: true } } } },
        tasks: { orderBy: { order: "asc" }, include: { rules: { orderBy: { order: "asc" }, select: { id: true, description: true } } } },
        scenario: true,
        project: true,
        skills: { include: { skill: true } },
      },
    });
    if (!lab || !lab.published || lab.domain.status !== "AVAILABLE") throw notFound("Lab not found");
    const progress = await prisma.userProgress.findUnique({ where: { userId_labId: { userId, labId: lab.id } } });
    const commands = await prisma.commandReference.findMany({ where: { relatedLabs: { has: lab.slug } }, select: { slug: true, command: true, syntax: true } });
    res.json({
      slug: lab.slug,
      title: lab.title,
      kind: lab.kind,
      difficulty: lab.difficulty,
      stage: lab.stage,
      estimatedMinutes: lab.estimatedMinutes,
      objective: lab.objective,
      conceptMd: lab.conceptMd,
      instructionsMd: lab.instructionsMd,
      tier: (lab.environment as unknown as { tier?: string }).tier ?? "standard",
      domain: { slug: lab.domain.slug, name: lab.domain.name },
      module: lab.module ? { slug: lab.module.slug, title: lab.module.title, levelNumber: lab.module.levelNumber, pathSlug: lab.module.path.slug } : null,
      // Hints are not sent until requested; the checks are listed so learners know the completion criteria.
      tasks: lab.tasks.map((t) => ({ order: t.order, title: t.title, description: t.description, expectedOutcome: t.expectedOutcome, hasHint: !!t.hint, checks: t.rules.map((r) => r.description) })),
      scenario: lab.scenario ? { context: lab.scenario.context, problem: lab.scenario.problem, resources: lab.scenario.resources, timeLimitMinutes: lab.scenario.timeLimitMinutes } : null,
      project: lab.project ? { slug: lab.project.slug, title: lab.project.title, summary: lab.project.summary, requirementsMd: lab.project.requirementsMd, architecture: lab.project.architecture, evaluationMd: lab.project.evaluationMd } : null,
      skills: lab.skills.map((s) => s.skill.name),
      relatedCommands: commands,
      progress: progress
        ? { status: progress.status, bestScore: progress.bestScore, attempts: progress.attempts, hintsUsed: progress.hintsUsed, completedAt: progress.completedAt }
        : { status: "NOT_STARTED", bestScore: 0, attempts: 0, hintsUsed: 0, completedAt: null },
    });
  }),
);

catalogRouter.post(
  "/labs/:slug/hint",
  ah(async (req, res) => {
    const userId = currentUser(req).id;
    const body = parse(z.object({ taskOrder: z.number().int().min(1) }), req.body);
    const lab = await prisma.labTemplate.findUnique({ where: { slug: req.params.slug } });
    if (!lab) throw notFound("Lab not found");
    const task = await prisma.labTask.findUnique({ where: { labId_order: { labId: lab.id, order: body.taskOrder } } });
    if (!task?.hint) throw notFound("No hint for this task");
    await prisma.userProgress.upsert({
      where: { userId_labId: { userId, labId: lab.id } },
      update: { hintsUsed: { increment: 1 } },
      create: { userId, labId: lab.id, status: "IN_PROGRESS", hintsUsed: 1 },
    });
    res.json({ hint: task.hint });
  }),
);

/** Scenario solutions are only revealed after the learner has tried (at least one validation run). */
catalogRouter.post(
  "/labs/:slug/solution",
  ah(async (req, res) => {
    const userId = currentUser(req).id;
    const lab = await prisma.labTemplate.findUnique({ where: { slug: req.params.slug }, include: { scenario: true } });
    if (!lab?.scenario) throw notFound("No solution available");
    const progress = await prisma.userProgress.findUnique({ where: { userId_labId: { userId, labId: lab.id } } });
    if (!progress || progress.attempts < 1) throw conflict("Investigate and run validation at least once before viewing the solution.");
    if (progress.status !== "COMPLETED") await prisma.userProgress.update({ where: { id: progress.id }, data: { hintsUsed: { increment: 1 } } });
    res.json({ solutionMd: lab.scenario.solutionMd });
  }),
);

catalogRouter.get(
  "/commands",
  ah(async (req, res) => {
    const q = parse(z.object({ q: z.string().max(100).optional(), category: z.string().max(40).optional(), bookmarked: z.string().optional() }), req.query);
    const userId = currentUser(req).id;
    const bookmarks = await prisma.commandBookmark.findMany({ where: { userId }, select: { commandId: true } });
    const bm = new Set(bookmarks.map((b) => b.commandId));
    const rows = await prisma.commandReference.findMany({
      where: {
        domain: { status: "AVAILABLE" },
        category: q.category,
        ...(q.bookmarked ? { id: { in: [...bm] } } : {}),
        ...(q.q ? { OR: [{ command: { contains: q.q, mode: "insensitive" } }, { description: { contains: q.q, mode: "insensitive" } }, { syntax: { contains: q.q, mode: "insensitive" } }] } : {}),
      },
      orderBy: [{ domain: { sortOrder: "asc" } }, { sortOrder: "asc" }],
      include: { domain: { select: { slug: true, name: true } } },
    });
    res.json(rows.map((r) => ({ ...r, bookmarked: bm.has(r.id) })));
  }),
);

catalogRouter.post(
  "/commands/:slug/bookmark",
  ah(async (req, res) => {
    const userId = currentUser(req).id;
    const cmd = await prisma.commandReference.findUnique({ where: { slug: req.params.slug } });
    if (!cmd) throw notFound();
    await prisma.commandBookmark.upsert({ where: { userId_commandId: { userId, commandId: cmd.id } }, update: {}, create: { userId, commandId: cmd.id } });
    res.json({ bookmarked: true });
  }),
);

catalogRouter.delete(
  "/commands/:slug/bookmark",
  ah(async (req, res) => {
    const userId = currentUser(req).id;
    const cmd = await prisma.commandReference.findUnique({ where: { slug: req.params.slug } });
    if (!cmd) throw notFound();
    await prisma.commandBookmark.deleteMany({ where: { userId, commandId: cmd.id } });
    res.json({ bookmarked: false });
  }),
);

catalogRouter.get(
  "/search",
  ah(async (req, res) => {
    const q = String(req.query.q ?? "").trim();
    if (q.length < 2) throw badRequest("Query too short");
    const ci = { contains: q, mode: "insensitive" as const };
    const [labs, lessons, commands, modules] = await Promise.all([
      prisma.labTemplate.findMany({ where: { published: true, domain: { status: "AVAILABLE" }, OR: [{ title: ci }, { objective: ci }] }, take: 8, select: { slug: true, title: true, kind: true } }),
      prisma.lesson.findMany({ where: { OR: [{ title: ci }, { contentMd: ci }] }, take: 6, select: { slug: true, title: true } }),
      prisma.commandReference.findMany({ where: { OR: [{ command: ci }, { description: ci }] }, take: 6, select: { slug: true, command: true } }),
      prisma.learningModule.findMany({ where: { OR: [{ title: ci }, { topics: { has: q } }] }, take: 4, select: { slug: true, title: true, path: { select: { slug: true } } } }),
    ]);
    res.json({ labs, lessons, commands, modules });
  }),
);
