import { Router } from "express";
import { z } from "zod";
import { prisma } from "@dockerlab/db";
import { currentUser, requireAuth } from "../auth/auth";
import { ah, badRequest, HttpError, notFound, parse, rateLimit } from "../lib/http";
import {
  activeSessions,
  endSession,
  getSession,
  requireRunning,
  resetSession,
  resumeSession,
  sessionDto,
  startSession,
  stopSession,
  touch,
  validateSession,
} from "./sessions";

export const sessionsRouter = Router();
sessionsRouter.use(requireAuth);

const startLimiter = rateLimit({ windowMs: 60_000, max: 6, key: (req) => `start:${req.user?.id}` });
const validateLimiter = rateLimit({ windowMs: 60_000, max: 20, key: (req) => `validate:${req.user?.id}` });

sessionsRouter.post(
  "/",
  startLimiter,
  ah(async (req, res) => {
    const body = parse(z.object({ labSlug: z.string().min(1), replace: z.boolean().optional() }), req.body);
    const { session, resumed } = await startSession(currentUser(req).id, body.labSlug, { replace: body.replace });
    res.status(resumed ? 200 : 201).json({ resumed, session: sessionDto(session) });
  }),
);

sessionsRouter.get(
  "/active",
  ah(async (req, res) => {
    res.json((await activeSessions(currentUser(req).id)).map(sessionDto));
  }),
);

sessionsRouter.get(
  "/history",
  ah(async (req, res) => {
    const rows = await prisma.labSession.findMany({ where: { userId: currentUser(req).id }, include: { lab: true }, orderBy: { startedAt: "desc" }, take: 50 });
    res.json(rows.map(sessionDto));
  }),
);

sessionsRouter.get(
  "/:id",
  ah(async (req, res) => {
    res.json(sessionDto(await getSession(currentUser(req).id, req.params.id)));
  }),
);

sessionsRouter.post("/:id/stop", ah(async (req, res) => res.json(sessionDto(await stopSession(currentUser(req).id, req.params.id)))));
sessionsRouter.post("/:id/resume", ah(async (req, res) => res.json(sessionDto(await resumeSession(currentUser(req).id, req.params.id)))));
sessionsRouter.post("/:id/reset", startLimiter, ah(async (req, res) => res.json(sessionDto(await resetSession(currentUser(req).id, req.params.id)))));
sessionsRouter.post("/:id/end", ah(async (req, res) => res.json(sessionDto(await endSession(currentUser(req).id, req.params.id)))));

sessionsRouter.post(
  "/:id/validate",
  validateLimiter,
  ah(async (req, res) => {
    res.json(await validateSession(currentUser(req).id, req.params.id));
  }),
);

sessionsRouter.get(
  "/:id/validations",
  ah(async (req, res) => {
    const runs = await prisma.validationRun.findMany({ where: { sessionId: req.params.id, userId: currentUser(req).id }, orderBy: { createdAt: "desc" }, take: 20 });
    res.json(runs.map((r) => ({ id: r.id, passed: r.passed, score: r.score, tasks: r.results, at: r.createdAt })));
  }),
);

sessionsRouter.get(
  "/:id/stats",
  ah(async (req, res) => {
    const { provider, handle } = await requireRunning(currentUser(req).id, req.params.id);
    res.json(await provider.stats(handle));
  }),
);

sessionsRouter.get(
  "/:id/resources",
  ah(async (req, res) => {
    const { provider, handle } = await requireRunning(currentUser(req).id, req.params.id);
    if (!provider.capabilities.resourceInspection) throw new HttpError(501, "This environment cannot be inspected", "not_supported");
    res.json(await provider.inspectResources(handle));
  }),
);

sessionsRouter.get(
  "/:id/resources/:kind",
  ah(async (req, res) => {
    const { provider, handle } = await requireRunning(currentUser(req).id, req.params.id);
    if (!provider.resourceDetail) throw new HttpError(501, "Not supported", "not_supported");
    const id = String(req.query.id ?? "");
    if (!id) throw badRequest("id is required");
    try {
      const opts = { tail: String(req.query.tail ?? ""), container: String(req.query.container ?? ""), previous: String(req.query.previous ?? "") };
      res.json(await provider.resourceDetail(handle, req.params.kind, id, opts));
    } catch (e) {
      throw badRequest((e as Error).message);
    }
  }),
);

sessionsRouter.post(
  "/:id/actions",
  ah(async (req, res) => {
    const { session, provider, handle } = await requireRunning(currentUser(req).id, req.params.id);
    if (!provider.performAction) throw new HttpError(501, "Not supported", "not_supported");
    try {
      const result = await provider.performAction(handle, req.body);
      await touch(session.id);
      res.json(result);
    } catch (e) {
      throw badRequest((e as Error).message);
    }
  }),
);

// ── Files (editor) – limited to the lab workspace and Docker daemon config ──
const ALLOWED_ROOTS = ["/root/lab/", "/etc/docker/"];
function checkPath(p: unknown): string {
  if (typeof p !== "string" || !p.startsWith("/") || p.includes("\0") || p.split("/").includes("..")) throw badRequest("Invalid path");
  if (!ALLOWED_ROOTS.some((r) => p.startsWith(r))) throw badRequest(`Editor access is limited to ${ALLOWED_ROOTS.join(" and ")}`);
  return p;
}

sessionsRouter.get(
  "/:id/files",
  ah(async (req, res) => {
    const { provider, handle } = await requireRunning(currentUser(req).id, req.params.id);
    if (req.query.list !== undefined) {
      const dir = checkPath(String(req.query.path ?? "/root/lab/"));
      const r = await provider.exec(handle, ["find", dir, "-maxdepth", "4", "-not", "-path", "*/node_modules/*", "-not", "-path", "*/.git/*", "-printf", "%y %s %p\n"], { timeoutMs: 10_000 });
      const entries = r.stdout
        .trim()
        .split("\n")
        .filter(Boolean)
        .slice(0, 1000)
        .map((l) => {
          const [type, size, ...rest] = l.split(" ");
          return { type: type === "d" ? "dir" : "file", size: Number(size), path: rest.join(" ") };
        })
        .filter((e) => e.path !== dir && e.path !== dir.replace(/\/$/, ""));
      return res.json(entries);
    }
    const path = checkPath(req.query.path);
    try {
      res.json({ path, content: await provider.readFile(handle, path) });
    } catch (e) {
      if ((e as { code?: string }).code === "ENOENT") throw notFound("File not found");
      throw e;
    }
  }),
);

sessionsRouter.put(
  "/:id/files",
  ah(async (req, res) => {
    const body = parse(z.object({ path: z.string(), content: z.string().max(96 * 1024) }), req.body);
    const { session, provider, handle } = await requireRunning(currentUser(req).id, req.params.id);
    await provider.writeFile(handle, checkPath(body.path), body.content);
    await touch(session.id);
    res.json({ ok: true });
  }),
);
