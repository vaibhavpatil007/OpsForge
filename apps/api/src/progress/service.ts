import { prisma, type LabTemplate, type Prisma } from "@dockerlab/db";
import type { AchievementSpec, AssessmentSpec } from "@dockerlab/curriculum";
import { logger } from "../lib/logger";

const dayOf = (d = new Date()) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

export async function recordActivity(userId: string, delta: { labSeconds?: number; events?: number }) {
  const day = dayOf();
  await prisma.userActivity.upsert({
    where: { userId_day: { userId, day } },
    update: { labSeconds: { increment: Math.max(0, Math.round(delta.labSeconds ?? 0)) }, events: { increment: delta.events ?? 0 } },
    create: { userId, day, labSeconds: Math.max(0, Math.round(delta.labSeconds ?? 0)), events: delta.events ?? 0 },
  });
}

export async function currentStreak(userId: string): Promise<{ current: number; longest: number; activeDays: string[] }> {
  const rows = await prisma.userActivity.findMany({ where: { userId }, select: { day: true }, orderBy: { day: "desc" }, take: 400 });
  const days = rows.map((r) => r.day.toISOString().slice(0, 10));
  const set = new Set(days);
  const today = dayOf();
  const key = (d: Date) => d.toISOString().slice(0, 10);
  const start = new Date(today);
  if (!set.has(key(start))) start.setUTCDate(start.getUTCDate() - 1); // streak survives until the end of today
  let current = 0;
  for (const d = new Date(start); set.has(key(d)); d.setUTCDate(d.getUTCDate() - 1)) current++;
  let longest = 0;
  let run = 0;
  let prev: Date | null = null;
  for (const s of [...days].reverse()) {
    const d = new Date(s + "T00:00:00Z");
    run = prev && d.getTime() - prev.getTime() === 86_400_000 ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = d;
  }
  return { current, longest, activeDays: days.slice(0, 120) };
}

/** Called after every validation run. Progress only moves forward on real, validated state. */
export async function applyValidationResult(userId: string, lab: LabTemplate, passed: boolean, score: number) {
  const existing = await prisma.userProgress.findUnique({ where: { userId_labId: { userId, labId: lab.id } } });
  const firstCompletion = passed && existing?.status !== "COMPLETED";
  await prisma.userProgress.upsert({
    where: { userId_labId: { userId, labId: lab.id } },
    create: { userId, labId: lab.id, status: passed ? "COMPLETED" : "IN_PROGRESS", bestScore: score, attempts: 1, completedAt: passed ? new Date() : null },
    update: {
      attempts: { increment: 1 },
      bestScore: Math.max(existing?.bestScore ?? 0, score),
      ...(passed ? { status: "COMPLETED", completedAt: existing?.completedAt ?? new Date() } : existing?.status === "COMPLETED" ? {} : { status: "IN_PROGRESS" }),
    },
  });

  if (firstCompletion) {
    const skills = await prisma.labSkill.findMany({ where: { labId: lab.id } });
    for (const s of skills) {
      await prisma.userSkill.upsert({
        where: { userId_skillId: { userId, skillId: s.skillId } },
        update: { points: { increment: s.points } },
        create: { userId, skillId: s.skillId, points: s.points },
      });
    }
    if (lab.kind === "PROJECT") {
      const project = await prisma.project.findUnique({ where: { labId: lab.id } });
      if (project) await prisma.projectSubmission.create({ data: { userId, projectId: project.id, score, passed } });
    }
  }
  await recordActivity(userId, { events: 1 });
  return { firstCompletion, newAchievements: await evaluateAchievements(userId) };
}

export async function markLabStarted(userId: string, labId: string) {
  await prisma.userProgress.upsert({
    where: { userId_labId: { userId, labId } },
    create: { userId, labId, status: "IN_PROGRESS" },
    update: {},
  });
}

async function completedLabs(userId: string) {
  return prisma.userProgress.findMany({
    where: { userId, status: "COMPLETED" },
    select: { bestScore: true, hintsUsed: true, lab: { select: { slug: true, kind: true, moduleId: true, domainId: true } } },
  });
}

export async function evaluateAchievements(userId: string): Promise<{ slug: string; title: string }[]> {
  const [all, owned, done, streak] = await Promise.all([
    prisma.achievement.findMany(),
    prisma.userAchievement.findMany({ where: { userId }, select: { achievementId: true } }),
    completedLabs(userId),
    currentStreak(userId),
  ]);
  const have = new Set(owned.map((o) => o.achievementId));
  const earned: { slug: string; title: string }[] = [];
  // Free-form sandbox labs (kind LAB without a module) never count towards progress.
  // Achievements belong to a technology domain and only count that domain's exercises.
  let scope = done;
  const count = (kind: string) => scope.filter((d) => d.lab.kind === kind && (kind !== "LAB" || d.lab.moduleId !== null)).length;

  for (const a of all) {
    if (have.has(a.id)) continue;
    scope = a.domainId ? done.filter((d) => d.lab.domainId === a.domainId) : done;
    const c = a.criteria as unknown as AchievementSpec["criteria"];
    let ok = false;
    switch (c.type) {
      case "labs_completed":
        ok = count("LAB") >= c.count;
        break;
      case "scenarios_completed":
        ok = count("SCENARIO") >= c.count;
        break;
      case "projects_completed":
        ok = count("PROJECT") >= c.count;
        break;
      case "perfect_score":
        ok = scope.filter((d) => d.bestScore === 100).length >= c.count;
        break;
      case "no_hints":
        ok = scope.filter((d) => d.hintsUsed === 0).length >= c.count;
        break;
      case "streak_days":
        ok = streak.current >= c.count;
        break;
      case "module_completed": {
        const mod = await prisma.learningModule.findUnique({ where: { slug: c.module }, include: { labs: { where: { published: true }, select: { id: true } } } });
        if (mod && mod.labs.length) {
          const doneIds = await prisma.userProgress.count({ where: { userId, status: "COMPLETED", labId: { in: mod.labs.map((l) => l.id) } } });
          ok = doneIds === mod.labs.length;
        }
        break;
      }
    }
    if (ok) {
      await prisma.userAchievement.create({ data: { userId, achievementId: a.id } }).catch(() => {});
      earned.push({ slug: a.slug, title: a.title });
    }
  }
  if (earned.length) logger.info("achievements earned", { userId, earned: earned.map((e) => e.slug) });
  return earned;
}

export interface RequirementStatus {
  label: string;
  met: boolean;
  progress: string;
}

/** Evaluates every assessment's competency requirements against real progress. */
export async function competency(userId: string, domainId?: string) {
  const assessments = await prisma.assessment.findMany({ where: domainId ? { domainId } : {}, orderBy: { sortOrder: "asc" }, include: { domain: true } });
  const progress = await prisma.userProgress.findMany({ where: { userId }, include: { lab: { select: { slug: true, kind: true, title: true, domainId: true } } } });
  const certs = await prisma.certificate.findMany({ where: { userId } });
  const bySlug = new Map(progress.map((p) => [p.lab.slug, p]));
  const titles = new Map(
    (await prisma.labTemplate.findMany({ select: { slug: true, title: true } })).map((l) => [l.slug, l.title] as const),
  );
  // Scenario/project minimums count only the assessment's own technology domain.
  const completedOfKind = (k: string, domain: string) => progress.filter((p) => p.status === "COMPLETED" && p.lab.kind === k && p.lab.domainId === domain).length;

  return assessments.map((a) => {
    const req = a.requirements as unknown as AssessmentSpec["requirements"];
    const items: RequirementStatus[] = [];
    for (const slug of req.labsCompleted ?? []) {
      const p = bySlug.get(slug);
      items.push({ label: titles.get(slug) ?? slug, met: p?.status === "COMPLETED", progress: p?.status === "COMPLETED" ? `score ${p.bestScore}` : p ? "in progress" : "not started" });
    }
    if (req.minScenarios) {
      const n = completedOfKind("SCENARIO", a.domainId);
      items.push({ label: `Resolve ${req.minScenarios} scenarios`, met: n >= req.minScenarios, progress: `${n}/${req.minScenarios}` });
    }
    if (req.minProjects) {
      const n = completedOfKind("PROJECT", a.domainId);
      items.push({ label: `Complete ${req.minProjects} projects`, met: n >= req.minProjects, progress: `${n}/${req.minProjects}` });
    }
    if (req.minAverageScore && req.labsCompleted?.length) {
      const scores = req.labsCompleted.map((s) => bySlug.get(s)?.bestScore ?? 0);
      const avg = Math.round(scores.reduce((x, y) => x + y, 0) / scores.length);
      items.push({ label: `Average score ≥ ${req.minAverageScore}`, met: avg >= req.minAverageScore, progress: `${avg}` });
    }
    const cert = certs.find((c) => c.domainId === a.domainId && c.skillLevel === a.skillLevel);
    return {
      slug: a.slug,
      title: a.title,
      skillLevel: a.skillLevel,
      description: a.description,
      domain: a.domain.name,
      domainSlug: a.domain.slug,
      requirements: items,
      met: items.every((i) => i.met),
      metCount: items.filter((i) => i.met).length,
      certificate: cert ? { verificationCode: cert.verificationCode, issuedAt: cert.issuedAt } : null,
    };
  });
}

export async function dashboard(userId: string) {
  const [domains, progress, activity, streak, skills, userSkills, achievements, recentRuns, comp] = await Promise.all([
    prisma.technologyDomain.findMany({ where: { status: "AVAILABLE" }, select: { id: true, slug: true, name: true }, orderBy: { sortOrder: "asc" } }),
    prisma.userProgress.findMany({ where: { userId }, include: { lab: { select: { id: true, slug: true, title: true, kind: true, stage: true, moduleId: true } } } }),
    prisma.userActivity.aggregate({ where: { userId }, _sum: { labSeconds: true } }),
    currentStreak(userId),
    prisma.skill.findMany({ include: { labs: true, domain: { select: { slug: true } } } }),
    prisma.userSkill.findMany({ where: { userId } }),
    prisma.userAchievement.findMany({ where: { userId }, include: { achievement: true }, orderBy: { earnedAt: "desc" } }),
    prisma.validationRun.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 8, include: { lab: { select: { slug: true, title: true, kind: true } } } }),
    competency(userId),
  ]);

  const domainIds = domains.map((d) => d.id);
  const labs = await prisma.labTemplate.findMany({
    where: { published: true, domainId: { in: domainIds }, NOT: { kind: "LAB", moduleId: null } },
    select: { id: true, slug: true, title: true, kind: true, stage: true, moduleId: true, domainId: true, estimatedMinutes: true, difficulty: true, sortOrder: true, module: { select: { sortOrder: true, slug: true, title: true } } },
  });
  const modules = await prisma.learningModule.findMany({
    where: { domainId: { in: domainIds } },
    orderBy: [{ domain: { sortOrder: "asc" } }, { sortOrder: "asc" }],
    select: { id: true, slug: true, title: true, stage: true, levelNumber: true, domainId: true, domain: { select: { slug: true, name: true } }, path: { select: { slug: true, title: true } } },
  });
  const domainRank = new Map(domains.map((d, i) => [d.id, i]));

  const done = new Set(progress.filter((p) => p.status === "COMPLETED").map((p) => p.labId));
  const learningLabs = labs.filter((l) => l.kind === "LAB");

  const stages = (["BEGINNER", "INTERMEDIATE", "ADVANCED", "EXPERT"] as const).map((stage) => {
    const inStage = labs.filter((l) => l.stage === stage);
    return { stage, total: inStage.length, completed: inStage.filter((l) => done.has(l.id)).length };
  });

  const moduleStatus = modules.map((m) => {
    const ml = learningLabs.filter((l) => l.moduleId === m.id);
    const c = ml.filter((l) => done.has(l.id)).length;
    return { ...m, totalLabs: ml.length, completedLabs: c, completed: ml.length > 0 && c === ml.length };
  });

  // Next recommended exercise: first unfinished lab in curriculum order, preferring ones already started.
  const ordered = [...learningLabs].sort((a, b) => (domainRank.get(a.domainId) ?? 9) - (domainRank.get(b.domainId) ?? 9) || (a.module?.sortOrder ?? 99) - (b.module?.sortOrder ?? 99) || a.sortOrder - b.sortOrder);
  const inProgress = progress.find((p) => p.status === "IN_PROGRESS" && p.lab.kind === "LAB");
  const next = (inProgress && ordered.find((l) => l.id === inProgress.labId)) ?? ordered.find((l) => !done.has(l.id)) ?? null;

  const levelOrder = ["BEGINNER", "PRACTITIONER", "DEVELOPER", "ENGINEER", "EXPERT"];
  const achieved = comp.filter((c) => c.met).map((c) => c.skillLevel);
  const currentLevel = achieved.length ? achieved.sort((a, b) => levelOrder.indexOf(b) - levelOrder.indexOf(a))[0] : null;

  const pointsBySkill = new Map(userSkills.map((u) => [u.skillId, u.points]));
  const proficiency = skills
    .map((s) => {
      const max = s.labs.reduce((sum, l) => sum + l.points, 0);
      const pts = pointsBySkill.get(s.id) ?? 0;
      return { slug: s.slug, name: s.name, domain: s.domain.slug, points: pts, max, percent: max ? Math.round((pts / max) * 100) : 0 };
    })
    .filter((s) => s.max > 0)
    .sort((a, b) => b.max - a.max);

  // Per-technology progress for the dashboard's track cards.
  const tracks = domains.map((d) => {
    const dl = labs.filter((l) => l.domainId === d.id);
    const dc = comp.filter((c) => c.domainSlug === d.slug);
    const lvl = dc.filter((c) => c.met).map((c) => c.skillLevel).sort((a, b) => levelOrder.indexOf(b) - levelOrder.indexOf(a))[0] ?? null;
    const nxt = dc.find((c) => !c.met);
    const dm = moduleStatus.filter((m) => m.domainId === d.id);
    return {
      slug: d.slug,
      name: d.name,
      pathSlug: dm[0]?.path?.slug ?? null,
      pathTitle: dm[0]?.path?.title ?? null,
      completed: dl.filter((l) => done.has(l.id)).length,
      total: dl.length,
      modulesCompleted: dm.filter((m) => m.completed).length,
      modules: dm.length,
      currentLevel: lvl,
      nextLevel: nxt ? { title: nxt.title, metCount: nxt.metCount, total: nxt.requirements.length } : null,
    };
  });

  return {
    tracks,
    overall: { completed: labs.filter((l) => done.has(l.id)).length, total: labs.length },
    currentLevel,
    nextLevel: comp.find((c) => !c.met) ? { title: comp.find((c) => !c.met)!.title, metCount: comp.find((c) => !c.met)!.metCount, total: comp.find((c) => !c.met)!.requirements.length } : null,
    stages,
    modules: moduleStatus,
    labHours: Math.round(((activity._sum.labSeconds ?? 0) / 3600) * 10) / 10,
    challengesCompleted: progress.filter((p) => p.status === "COMPLETED" && p.lab.kind === "SCENARIO").length,
    projectsCompleted: progress.filter((p) => p.status === "COMPLETED" && p.lab.kind === "PROJECT").length,
    streak,
    proficiency,
    recentActivity: recentRuns.map((r) => ({ id: r.id, lab: r.lab, passed: r.passed, score: r.score, at: r.createdAt })),
    recommended: next ? { slug: next.slug, title: next.title, kind: next.kind, module: next.module?.title ?? null, estimatedMinutes: next.estimatedMinutes, difficulty: next.difficulty } : null,
    achievements: achievements.map((a) => ({ slug: a.achievement.slug, title: a.achievement.title, description: a.achievement.description, earnedAt: a.earnedAt })),
  };
}

export type DashboardDto = Awaited<ReturnType<typeof dashboard>>;
export type JsonValue = Prisma.JsonValue;
