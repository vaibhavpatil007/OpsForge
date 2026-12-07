import { prisma, type InterviewQuestion, type InterviewLevel, type Prisma } from "@dockerlab/db";
import { isoWeekKey, type KeyPoint } from "@dockerlab/curriculum";
import { getAi } from "../ai/provider";
import { HttpError, notFound } from "../lib/http";
import { recordActivity } from "../progress/service";
import { evaluateAnswer, type Evaluation, type QuestionForEval } from "./evaluate";

const LEVELS: InterviewLevel[] = ["BEGINNER", "INTERMEDIATE", "ADVANCED", "SENIOR"];

/** Only reviewed, released content is visible to learners. */
export const visibleWhere = (track?: string): Prisma.InterviewQuestionWhereInput => ({
  status: { in: ["PUBLISHED", "SCHEDULED"] },
  publishAt: { lte: new Date() },
  domain: { status: "AVAILABLE", ...(track ? { slug: track } : {}) },
});

const asEval = (q: InterviewQuestion): QuestionForEval => ({
  title: q.title,
  scenarioMd: q.scenarioMd,
  promptMd: q.promptMd,
  options: (q.options as { id: string; text: string }[] | null) ?? null,
  correctOptionId: q.correctOptionId,
  referenceAnswerMd: q.referenceAnswerMd,
  keyPoints: (q.keyPoints as unknown as KeyPoint[]) ?? [],
});

/** Public shape of a question – never includes the answer before an attempt. */
export function questionDto(q: InterviewQuestion & { domain?: { slug: string } }, opts: { reveal?: boolean } = {}) {
  return {
    slug: q.slug,
    track: q.domain?.slug ?? null,
    title: q.title,
    format: q.format,
    difficulty: q.difficulty,
    level: q.level,
    category: q.category,
    topics: q.topics,
    scenarioMd: q.scenarioMd,
    promptMd: q.promptMd,
    options: (q.options as { id: string; text: string }[] | null) ?? null,
    hints: q.hints,
    timeMinutes: q.timeMinutes,
    practicalLabSlug: q.practicalLabSlug,
    relatedLabSlugs: q.relatedLabSlugs,
    sources: q.sources,
    origin: q.origin,
    weekKey: q.weekKey,
    publishedAt: q.publishAt,
    ...(opts.reveal
      ? {
          solution: {
            correctOptionId: q.correctOptionId,
            referenceAnswerMd: q.referenceAnswerMd,
            explanationMd: q.explanationMd,
            keyPoints: (q.keyPoints as unknown as KeyPoint[]).map((k) => k.point),
          },
        }
      : {}),
  };
}

async function labTitles(slugs: string[]) {
  if (!slugs.length) return [];
  const labs = await prisma.labTemplate.findMany({ where: { slug: { in: slugs } }, select: { slug: true, title: true, kind: true } });
  return labs;
}

export async function getVisibleQuestion(slug: string) {
  const q = await prisma.interviewQuestion.findFirst({ where: { slug, ...visibleWhere() }, include: { domain: { select: { slug: true } } } });
  if (!q) throw notFound("Challenge not found");
  return q;
}

export async function hasAttempted(userId: string, questionId: string) {
  return (await prisma.interviewAttempt.count({ where: { userId, questionId } })) > 0;
}

export async function submitAttempt(
  userId: string,
  q: InterviewQuestion,
  input: { answer: string; selectedOptionId?: string | null; mode: "practice" | "weekly" | "simulation"; sessionId?: string },
) {
  const evaluation: Evaluation = await evaluateAnswer(asEval(q), input, getAi());
  const attempt = await prisma.interviewAttempt.create({
    data: {
      userId,
      questionId: q.id,
      sessionId: input.sessionId,
      mode: input.mode,
      answer: input.answer.slice(0, 10_000),
      selectedOptionId: input.selectedOptionId ?? null,
      score: evaluation.score,
      evaluator: evaluation.evaluator,
      evaluation: evaluation as unknown as Prisma.InputJsonValue,
    },
  });
  await recordActivity(userId, { events: 1 });
  return {
    attemptId: attempt.id,
    evaluation,
    question: questionDto(q, { reveal: true }),
    suggestedLabs: await labTitles([...(q.practicalLabSlug ? [q.practicalLabSlug] : []), ...q.relatedLabSlugs]),
  };
}

export async function weekly(userId: string, weekKey?: string) {
  const current = isoWeekKey(new Date());
  const key = weekKey ?? current;
  const visible = visibleWhere();
  const [questions, weeks, attempts] = await Promise.all([
    prisma.interviewQuestion.findMany({ where: { ...visible, weekKey: key }, orderBy: [{ difficulty: "asc" }, { title: "asc" }] }),
    prisma.interviewQuestion.groupBy({ by: ["weekKey"], where: visible, _count: true, orderBy: { weekKey: "desc" } }),
    prisma.interviewAttempt.findMany({ where: { userId }, select: { questionId: true, score: true }, orderBy: { createdAt: "desc" } }),
  ]);
  const best = new Map<string, number>();
  for (const a of attempts) best.set(a.questionId, Math.max(best.get(a.questionId) ?? 0, a.score));
  const upcoming = await prisma.interviewQuestion.count({ where: { status: "SCHEDULED", publishAt: { gt: new Date() } } });
  return {
    weekKey: key,
    currentWeekKey: current,
    weeks: weeks.filter((w) => w.weekKey).map((w) => ({ weekKey: w.weekKey!, count: w._count })),
    upcomingCount: upcoming,
    challenges: questions.map((q) => ({ ...questionDto(q), attempted: best.has(q.id), bestScore: best.get(q.id) ?? null })),
  };
}

/** Topic/format statistics and weak areas from all interview attempts. */
export async function interviewProgress(userId: string) {
  const attempts = await prisma.interviewAttempt.findMany({
    where: { userId },
    include: { question: { select: { slug: true, title: true, topics: true, format: true, relatedLabSlugs: true, practicalLabSlug: true, weekKey: true } } },
    orderBy: { createdAt: "desc" },
    take: 500,
  });
  // Latest attempt per question reflects current knowledge.
  const latest = new Map<string, (typeof attempts)[number]>();
  for (const a of attempts) if (!latest.has(a.questionId)) latest.set(a.questionId, a);
  const byTopic = new Map<string, { total: number; n: number }>();
  const byFormat = new Map<string, { total: number; n: number }>();
  for (const a of latest.values()) {
    for (const t of a.question.topics) {
      const v = byTopic.get(t) ?? { total: 0, n: 0 };
      byTopic.set(t, { total: v.total + a.score, n: v.n + 1 });
    }
    const f = byFormat.get(a.question.format) ?? { total: 0, n: 0 };
    byFormat.set(a.question.format, { total: f.total + a.score, n: f.n + 1 });
  }
  const topics = [...byTopic.entries()].map(([topic, v]) => ({ topic, average: Math.round(v.total / v.n), answered: v.n })).sort((a, b) => a.average - b.average);
  const weak = topics.filter((t) => t.average < 60);
  const weakQuestions = [...latest.values()].filter((a) => a.score < 60);
  const labSlugs = [...new Set(weakQuestions.flatMap((a) => [...(a.question.practicalLabSlug ? [a.question.practicalLabSlug] : []), ...a.question.relatedLabSlugs]))].slice(0, 8);
  const scores = [...latest.values()].map((a) => a.score);
  const weeklyWeeks = new Set(attempts.filter((a) => a.mode === "weekly").map((a) => a.question.weekKey));
  const sessions = await prisma.interviewSession.findMany({ where: { userId }, orderBy: { startedAt: "desc" }, take: 10, include: { attempts: { select: { score: true } } } });
  return {
    answered: latest.size,
    attempts: attempts.length,
    averageScore: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
    topics,
    formats: [...byFormat.entries()].map(([format, v]) => ({ format, average: Math.round(v.total / v.n), answered: v.n })),
    weakTopics: weak,
    reviewQuestions: weakQuestions.slice(0, 8).map((a) => ({ slug: a.question.slug, title: a.question.title, score: a.score })),
    recommendedLabs: await labTitles(labSlugs),
    weeklyParticipation: weeklyWeeks.size,
    recent: attempts.slice(0, 10).map((a) => ({ slug: a.question.slug, title: a.question.title, score: a.score, mode: a.mode, at: a.createdAt })),
    sessions: sessions.map((s) => ({
      id: s.id,
      level: s.level,
      status: s.status,
      questions: s.questionIds.length,
      answered: s.attempts.length,
      average: s.attempts.length ? Math.round(s.attempts.reduce((x, y) => x + y.score, 0) / s.attempts.length) : null,
      startedAt: s.startedAt,
    })),
  };
}

// ───────────── Interview simulation ─────────────

export async function createSession(userId: string, opts: { level: InterviewLevel; count: number; focus?: string; track?: string }) {
  const maxLevel = LEVELS.indexOf(opts.level);
  const candidates = await prisma.interviewQuestion.findMany({
    where: { ...visibleWhere(opts.track), level: { in: LEVELS.slice(0, maxLevel + 1) }, ...(opts.focus ? { topics: { has: opts.focus } } : {}) },
  });
  if (candidates.length === 0) throw new HttpError(409, "No published questions match these settings yet", "no_questions");

  const progress = await interviewProgress(userId);
  const weak = new Set(progress.weakTopics.map((t) => t.topic));
  const answered = new Set((await prisma.interviewAttempt.findMany({ where: { userId }, select: { questionId: true } })).map((a) => a.questionId));
  // Prefer: weak topics → unseen → target level; then shuffle within a ranked list and diversify formats.
  const rank = (q: InterviewQuestion) =>
    (q.topics.some((t) => weak.has(t)) ? 4 : 0) + (answered.has(q.id) ? 0 : 3) + (q.level === opts.level ? 2 : 0) + Math.random() * 2;
  const ranked = [...candidates].sort((a, b) => rank(b) - rank(a));
  const picked: InterviewQuestion[] = [];
  const formatsUsed = new Map<string, number>();
  for (const q of ranked) {
    if (picked.length >= opts.count) break;
    if ((formatsUsed.get(q.format) ?? 0) >= 2 && ranked.length > opts.count * 2) continue;
    picked.push(q);
    formatsUsed.set(q.format, (formatsUsed.get(q.format) ?? 0) + 1);
  }
  const session = await prisma.interviewSession.create({ data: { userId, level: opts.level, track: opts.track ?? "all", questionIds: picked.map((q) => q.id) } });
  return sessionState(userId, session.id);
}

export async function sessionState(userId: string, sessionId: string) {
  const s = await prisma.interviewSession.findUnique({ where: { id: sessionId }, include: { attempts: { include: { question: true }, orderBy: { createdAt: "asc" } } } });
  if (!s || s.userId !== userId) throw notFound("Interview session not found");
  const currentId = s.status === "ACTIVE" ? s.questionIds[s.currentIndex] : null;
  const current = currentId ? await prisma.interviewQuestion.findUnique({ where: { id: currentId } }) : null;
  const results = s.attempts.map((a) => ({ slug: a.question.slug, title: a.question.title, score: a.score, topics: a.question.topics, evaluation: a.evaluation }));
  return {
    id: s.id,
    level: s.level,
    status: s.status,
    index: s.currentIndex,
    total: s.questionIds.length,
    current: current ? questionDto(current) : null,
    results,
    summary:
      s.status === "COMPLETED"
        ? {
            average: results.length ? Math.round(results.reduce((x, y) => x + y.score, 0) / results.length) : 0,
            strong: [...new Set(results.filter((r) => r.score >= 80).flatMap((r) => r.topics))],
            weak: [...new Set(results.filter((r) => r.score < 60).flatMap((r) => r.topics))],
          }
        : null,
  };
}

export async function answerInSession(userId: string, sessionId: string, input: { answer: string; selectedOptionId?: string | null }) {
  const s = await prisma.interviewSession.findUnique({ where: { id: sessionId } });
  if (!s || s.userId !== userId) throw notFound("Interview session not found");
  if (s.status !== "ACTIVE") throw new HttpError(409, "This interview is finished", "session_closed");
  const q = await prisma.interviewQuestion.findUniqueOrThrow({ where: { id: s.questionIds[s.currentIndex] } });
  const result = await submitAttempt(userId, q, { ...input, mode: "simulation", sessionId });
  const next = s.currentIndex + 1;
  await prisma.interviewSession.update({
    where: { id: s.id },
    data: next >= s.questionIds.length ? { currentIndex: next, status: "COMPLETED", completedAt: new Date() } : { currentIndex: next },
  });
  return { ...result, finished: next >= s.questionIds.length };
}
