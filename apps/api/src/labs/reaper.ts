import { prisma } from "@dockerlab/db";
import { config } from "../config";
import { logger } from "../lib/logger";
import { allProviders, getProvider } from "../providers/registry";
import { handleFor, provisioningInFlight, terminate } from "./sessions";

/**
 * Environment lifecycle enforcement:
 *  - expires sessions past their time limit (environment destroyed),
 *  - stops idle environments (state kept until expiry),
 *  - removes orphaned environments that no active session owns.
 *
 * Single-instance implementation. With several API replicas, move this into a
 * BullMQ repeatable job on Redis so only one worker runs it.
 */
export function startReaper() {
  const tick = async () => {
    try {
      await reap();
    } catch (e) {
      logger.error("reaper tick failed", { err: e });
    }
  };
  void recoverOnStartup()
    .catch((e) => logger.error("startup recovery failed – is the database reachable?", { err: e }))
    .then(tick);
  return setInterval(tick, 60_000);
}

async function recoverOnStartup() {
  const stuck = await prisma.labSession.findMany({ where: { status: { in: ["PROVISIONING", "STARTING"] } } });
  for (const s of stuck) {
    logger.warn("session was provisioning during shutdown – marking failed", { sessionId: s.id });
    await prisma.labSession.update({ where: { id: s.id }, data: { status: "FAILED", statusMessage: "The platform restarted while this environment was being prepared. Reset the lab to try again." } });
    const h = await handleFor(s.id);
    const p = getProvider(s.providerKey);
    if (h && p) await p.destroy(h).catch(() => {});
  }
}

async function reap() {
  const now = new Date();

  const expired = await prisma.labSession.findMany({ where: { status: { in: ["RUNNING", "STOPPED"] }, expiresAt: { lt: now } } });
  for (const s of expired) await terminate(s, "EXPIRED", "expired");

  const idleBefore = new Date(now.getTime() - config.LAB_IDLE_MINUTES * 60_000);
  const idle = await prisma.labSession.findMany({ where: { status: "RUNNING", lastActivityAt: { lt: idleBefore } } });
  for (const s of idle) {
    const h = await handleFor(s.id);
    const p = getProvider(s.providerKey);
    if (h && p) await p.stop(h).catch((e) => logger.warn("idle stop failed", { sessionId: s.id, err: e }));
    await prisma.labSession.update({ where: { id: s.id }, data: { status: "STOPPED", statusMessage: `Stopped after ${config.LAB_IDLE_MINUTES} minutes without activity – resume to continue` } });
    logger.info("stopped idle lab session", { sessionId: s.id });
  }

  // Orphans: only when nothing is mid-provisioning, to avoid racing a fresh environment.
  if (provisioningInFlight() > 0) return;
  const active = new Set(
    (await prisma.labSession.findMany({ where: { status: { in: ["PROVISIONING", "STARTING", "RUNNING", "STOPPED"] } }, select: { id: true } })).map((s) => s.id),
  );
  for (const provider of allProviders()) {
    for (const { handle, sessionId } of await provider.listManaged()) {
      if (!active.has(sessionId)) {
        logger.info("removing orphaned lab environment", { provider: provider.key, sessionId, id: handle.externalId });
        await provider.destroy(handle).catch(() => {});
      }
    }
  }
}
