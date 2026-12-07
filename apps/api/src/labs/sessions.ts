import { prisma, type LabSession, type LabTemplate, type Prisma } from "@dockerlab/db";
import { config } from "../config";
import { conflict, HttpError, notFound } from "../lib/http";
import { logger } from "../lib/logger";
import { getProvider } from "../providers/registry";
import type { EnvironmentHandle, EnvironmentSpec, ExecutionProvider } from "../providers/types";
import { applyValidationResult, markLabStarted, recordActivity } from "../progress/service";

const ACTIVE: LabSession["status"][] = ["PROVISIONING", "STARTING", "RUNNING", "STOPPED"];

export type SessionWithLab = LabSession & { lab: LabTemplate & { domain: { providerKey: string | null; status: string } } };

export function sessionDto(s: LabSession & { lab?: { slug: string; title: string; kind: string } }) {
  const now = Date.now();
  const end = s.endedAt?.getTime() ?? now;
  return {
    id: s.id,
    status: s.status,
    statusMessage: s.statusMessage,
    lab: s.lab ? { slug: s.lab.slug, title: s.lab.title, kind: s.lab.kind } : undefined,
    providerKey: s.providerKey,
    startedAt: s.startedAt,
    readyAt: s.readyAt,
    expiresAt: s.expiresAt,
    endedAt: s.endedAt,
    durationSec: Math.round((end - s.startedAt.getTime()) / 1000),
    remainingSec: ACTIVE.includes(s.status) ? Math.max(0, Math.round((s.expiresAt.getTime() - now) / 1000)) : 0,
  };
}

async function loadOwned(userId: string, sessionId: string): Promise<SessionWithLab> {
  const s = await prisma.labSession.findUnique({ where: { id: sessionId }, include: { lab: { include: { domain: { select: { providerKey: true, status: true } } } } } });
  if (!s || s.userId !== userId) throw notFound("Lab session not found");
  return s;
}

function providerFor(s: { providerKey: string }): ExecutionProvider {
  const p = getProvider(s.providerKey);
  if (!p) throw new HttpError(503, `Execution provider "${s.providerKey}" is not available on this server`, "provider_unavailable");
  return p;
}

export async function handleFor(sessionId: string): Promise<EnvironmentHandle | null> {
  const env = await prisma.labEnvironment.findUnique({ where: { sessionId } });
  if (!env || env.destroyedAt) return null;
  return { externalId: env.externalId, workerHost: env.workerHost, metadata: env.metadata as Record<string, unknown> };
}

/** Running session + provider + handle, or a clear error. */
export async function requireRunning(userId: string, sessionId: string) {
  const s = await loadOwned(userId, sessionId);
  if (s.status !== "RUNNING") throw new HttpError(409, `Lab environment is ${s.status.toLowerCase()}`, "session_not_running");
  const h = await handleFor(s.id);
  if (!h) throw new HttpError(409, "Lab environment no longer exists", "session_not_running");
  return { session: s, provider: providerFor(s), handle: h };
}

let provisioningCount = 0;

async function provisionInBackground(session: LabSession, lab: LabTemplate, mode: "new" | "reset", previous?: EnvironmentHandle | null) {
  const provider = providerFor(session);
  const update = (data: Prisma.LabSessionUpdateInput) => prisma.labSession.update({ where: { id: session.id }, data }).catch(() => null);
  provisioningCount++;
  try {
    const req = {
      sessionId: session.id,
      userId: session.userId,
      labSlug: lab.slug,
      environment: lab.environment as unknown as EnvironmentSpec,
      onProgress: (m: string) => void update({ statusMessage: m }),
    };
    if (previous) {
      await provider.destroy(previous).catch((e) => logger.warn("destroy before reset failed", { err: e }));
      await prisma.labEnvironment.update({ where: { sessionId: session.id }, data: { destroyedAt: new Date() } }).catch(() => {});
    }
    const handle = await provider.provision(req);
    const fresh = await prisma.labSession.findUnique({ where: { id: session.id } });
    if (!fresh || !ACTIVE.includes(fresh.status)) {
      // Session was ended while we were provisioning.
      await provider.destroy(handle).catch(() => {});
      return;
    }
    await prisma.labEnvironment.upsert({
      where: { sessionId: session.id },
      create: { sessionId: session.id, providerKey: provider.key, externalId: handle.externalId, workerHost: handle.workerHost, metadata: handle.metadata as Prisma.InputJsonValue },
      update: { externalId: handle.externalId, workerHost: handle.workerHost, metadata: handle.metadata as Prisma.InputJsonValue, destroyedAt: null, createdAt: new Date() },
    });
    await update({ status: "RUNNING", statusMessage: mode === "reset" ? "Environment reset" : "Ready", readyAt: new Date() });
    logger.info("lab environment ready", { sessionId: session.id, lab: lab.slug, mode });
  } catch (e) {
    logger.error("lab provisioning failed", { sessionId: session.id, lab: lab.slug, err: e });
    await update({ status: "FAILED", statusMessage: (e as Error).message.slice(0, 1000), endedAt: new Date() });
  } finally {
    provisioningCount--;
  }
}

export async function startSession(userId: string, labSlug: string, opts: { replace?: boolean } = {}) {
  const lab = await prisma.labTemplate.findUnique({ where: { slug: labSlug }, include: { domain: true } });
  if (!lab || !lab.published) throw notFound("Lab not found");
  if (lab.domain.status !== "AVAILABLE") throw new HttpError(409, `${lab.domain.name} labs are not available yet`, "domain_unavailable");
  const provider = getProvider(lab.domain.providerKey);
  if (!provider) throw new HttpError(503, `No execution provider for ${lab.domain.name} is configured`, "provider_unavailable");
  const tier = (lab.environment as unknown as EnvironmentSpec).tier ?? "standard";
  if (!provider.capabilities.tiers.includes(tier)) throw new HttpError(409, `This lab needs a "${tier}" environment, which this server cannot provide`, "tier_unavailable");

  const active = await prisma.labSession.findMany({ where: { userId, status: { in: ACTIVE } }, include: { lab: true } });
  const same = active.find((s) => s.labId === lab.id);
  if (same) return { session: same, resumed: true };

  const others = active.filter((s) => s.labId !== lab.id);
  if (others.length >= config.LAB_MAX_SESSIONS_PER_USER) {
    if (!opts.replace) {
      throw conflict("You already have an active lab environment", { activeSessions: others.map((s) => sessionDto(s)) });
    }
    for (const s of others) await endSession(userId, s.id, "replaced");
  }
  const total = await prisma.labSession.count({ where: { status: { in: ACTIVE } } });
  if (total >= config.LAB_MAX_SESSIONS_TOTAL) throw new HttpError(503, "All lab capacity is in use. Try again in a few minutes.", "capacity");

  const session = await prisma.labSession.create({
    data: {
      userId,
      labId: lab.id,
      providerKey: provider.key,
      status: "PROVISIONING",
      statusMessage: "Queued",
      expiresAt: new Date(Date.now() + config.LAB_SESSION_MINUTES * 60_000),
    },
  });
  await markLabStarted(userId, lab.id);
  void provisionInBackground(session, lab, "new");
  return { session: { ...session, lab }, resumed: false };
}

export async function getSession(userId: string, sessionId: string) {
  const s = await loadOwned(userId, sessionId);
  // Reconcile with reality: an environment can disappear (host restart, manual removal).
  if (s.status === "RUNNING" || s.status === "STOPPED") {
    const h = await handleFor(s.id);
    const st = h ? await providerFor(s).status(h) : { state: "missing" as const };
    if (st.state === "missing") {
      const updated = await prisma.labSession.update({ where: { id: s.id }, data: { status: "FAILED", statusMessage: "The environment no longer exists. Start the lab again.", endedAt: new Date() }, include: { lab: true } });
      return updated;
    }
    if (st.state === "stopped" && s.status === "RUNNING") {
      return prisma.labSession.update({ where: { id: s.id }, data: { status: "STOPPED", statusMessage: "Environment stopped" }, include: { lab: true } });
    }
  }
  return s;
}

export async function activeSessions(userId: string) {
  return prisma.labSession.findMany({ where: { userId, status: { in: ACTIVE } }, include: { lab: true }, orderBy: { startedAt: "desc" } });
}

export async function stopSession(userId: string, sessionId: string) {
  const s = await loadOwned(userId, sessionId);
  if (s.status !== "RUNNING") throw conflict(`Cannot stop a ${s.status.toLowerCase()} environment`);
  const h = await handleFor(s.id);
  if (h) await providerFor(s).stop(h);
  return prisma.labSession.update({ where: { id: s.id }, data: { status: "STOPPED", statusMessage: "Stopped – containers and files are kept until the session expires" }, include: { lab: true } });
}

export async function resumeSession(userId: string, sessionId: string) {
  const s = await loadOwned(userId, sessionId);
  if (s.status !== "STOPPED") throw conflict(`Cannot resume a ${s.status.toLowerCase()} environment`);
  if (s.expiresAt.getTime() < Date.now()) throw conflict("This session has expired");
  const h = await handleFor(s.id);
  if (!h) throw conflict("The environment no longer exists");
  await prisma.labSession.update({ where: { id: s.id }, data: { status: "STARTING", statusMessage: s.providerKey === "kubernetes" ? "Starting Docker Engine and Kubernetes cluster" : "Starting Docker Engine" } });
  try {
    await providerFor(s).start(h);
  } catch (e) {
    await prisma.labSession.update({ where: { id: s.id }, data: { status: "FAILED", statusMessage: (e as Error).message, endedAt: new Date() } });
    throw e;
  }
  return prisma.labSession.update({ where: { id: s.id }, data: { status: "RUNNING", statusMessage: "Ready", lastActivityAt: new Date() }, include: { lab: true } });
}

export async function resetSession(userId: string, sessionId: string) {
  const s = await loadOwned(userId, sessionId);
  if (!["RUNNING", "STOPPED", "FAILED"].includes(s.status)) throw conflict(`Cannot reset a ${s.status.toLowerCase()} environment`);
  const h = await handleFor(s.id);
  const updated = await prisma.labSession.update({
    where: { id: s.id },
    data: {
      status: "PROVISIONING",
      statusMessage: "Resetting environment",
      endedAt: null,
      expiresAt: s.status === "FAILED" ? new Date(Date.now() + config.LAB_SESSION_MINUTES * 60_000) : s.expiresAt,
    },
    include: { lab: true },
  });
  void provisionInBackground(updated, s.lab, "reset", h);
  return updated;
}

export async function endSession(userId: string, sessionId: string, reason = "ended") {
  const s = await loadOwned(userId, sessionId);
  return terminate(s, reason === "expired" ? "EXPIRED" : "DESTROYED", reason);
}

/** Destroy the environment and close the session (also used by the reaper). */
export async function terminate(s: LabSession, status: "DESTROYED" | "EXPIRED", reason: string) {
  if (!ACTIVE.includes(s.status) && s.status !== "FAILED") return s;
  const h = await handleFor(s.id);
  const provider = getProvider(s.providerKey);
  if (h && provider) await provider.destroy(h).catch((e) => logger.warn("destroy failed", { sessionId: s.id, err: e }));
  await prisma.labEnvironment.updateMany({ where: { sessionId: s.id }, data: { destroyedAt: new Date() } });
  const endedAt = new Date();
  const seconds = Math.max(0, (Math.min(endedAt.getTime(), s.expiresAt.getTime()) - (s.readyAt ?? s.startedAt).getTime()) / 1000);
  await recordActivity(s.userId, { labSeconds: s.status === "FAILED" ? 0 : seconds });
  await prisma.userProgress.updateMany({ where: { userId: s.userId, labId: s.labId }, data: { timeSpentSec: { increment: Math.round(seconds) } } });
  logger.info("lab session terminated", { sessionId: s.id, reason });
  return prisma.labSession.update({ where: { id: s.id }, data: { status, statusMessage: `Session ${reason}`, endedAt }, include: { lab: true } });
}

export async function touch(sessionId: string) {
  await prisma.labSession.update({ where: { id: sessionId }, data: { lastActivityAt: new Date() } }).catch(() => {});
}

/** Run the lab's validation rules against the live environment and record the result. */
export async function validateSession(userId: string, sessionId: string) {
  const { session, provider, handle } = await requireRunning(userId, sessionId);
  const lab = session.lab;
  const tasks = await prisma.labTask.findMany({ where: { labId: lab.id }, orderBy: { order: "asc" }, include: { rules: { orderBy: { order: "asc" } } } });
  const rules = tasks.flatMap((t) => t.rules);
  const results = await provider.validate(
    handle,
    rules.map((r) => ({ id: r.id, type: r.type, params: r.params as Record<string, unknown>, description: r.description, failureHint: r.failureHint, weight: r.weight })),
  );
  const byId = new Map(results.map((r) => [r.ruleId, r]));
  const totalWeight = rules.reduce((s, r) => s + r.weight, 0) || 1;
  const passedWeight = rules.reduce((s, r) => s + (byId.get(r.id)?.passed ? r.weight : 0), 0);
  const score = Math.round((passedWeight / totalWeight) * lab.maxScore);
  const passed = rules.length > 0 && rules.every((r) => byId.get(r.id)?.passed);

  const report = tasks.map((t) => {
    const checks = t.rules.map((r) => {
      const res = byId.get(r.id);
      return {
        id: r.id,
        description: r.description,
        passed: !!res?.passed,
        observed: res?.observed ?? null,
        hint: res?.passed ? null : r.failureHint,
        error: res?.error ?? null,
      };
    });
    return { order: t.order, title: t.title, passed: checks.every((c) => c.passed), checks };
  });

  const run = await prisma.validationRun.create({ data: { sessionId: session.id, userId, labId: lab.id, passed, score, results: report as unknown as Prisma.InputJsonValue } });
  await touch(session.id);
  const { firstCompletion, newAchievements } = await applyValidationResult(userId, lab, passed, score);
  return { id: run.id, passed, score, maxScore: lab.maxScore, tasks: report, firstCompletion, newAchievements, completionMd: passed ? lab.completionMd : null, at: run.createdAt };
}

export function provisioningInFlight() {
  return provisioningCount;
}
