import { createServer } from "http";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { prisma } from "@dockerlab/db";
import { config } from "./config";
import { brand, deploymentWarnings } from "./brand";
import { logger } from "./lib/logger";
import { errorHandler, notFound, requireJson } from "./lib/http";
import { attachUser } from "./auth/auth";
import { authRouter } from "./auth/routes";
import { catalogRouter } from "./catalog/routes";
import { progressRouter } from "./progress/routes";
import { sessionsRouter } from "./labs/routes";
import { notesRouter } from "./notes/routes";
import { adminRouter } from "./admin/routes";
import { contentRouter } from "./admin/content";
import { publicRouter } from "./public/routes";
import { interviewRouter } from "./interview/routes";
import { assistantRouter } from "./assistant/routes";
import { startResearchScheduler } from "./research/pipeline";
import { getAi } from "./ai/provider";
import { allProviders, initProviders } from "./providers/registry";
import { attachTerminalGateway } from "./terminal/gateway";
import { startReaper } from "./labs/reaper";

async function main() {
  initProviders();
  for (const p of allProviders()) {
    const h = await p.healthCheck();
    (h.ok ? logger.info : logger.error)(`provider ${p.key}: ${h.detail}`, { provider: p.key, ok: h.ok });
  }

  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  // The web app is a different origin on the same site (e.g. :3000 → :4000).
  // Log slow API requests so "the app feels slow" can be traced to a specific endpoint.
  app.use((req, res, next) => {
    const start = process.hrtime.bigint();
    res.on("finish", () => {
      const ms = Number(process.hrtime.bigint() - start) / 1e6;
      if (ms > 800) logger.warn("slow request", { method: req.method, path: req.originalUrl.split("?")[0], status: res.statusCode, ms: Math.round(ms) });
    });
    next();
  });
  app.use(helmet({ crossOriginResourcePolicy: { policy: "same-site" } }));
  app.use(cors({ origin: config.WEB_ORIGIN, credentials: true }));
  app.use(express.json({ limit: "256kb" }));
  app.use(cookieParser());
  app.use(requireJson);
  app.use(attachUser);

  app.get("/api/health", async (_req, res) => {
    const db = await prisma.$queryRaw`SELECT 1`.then(() => true).catch(() => false);
    const providers = await Promise.all(allProviders().map(async (p) => ({ key: p.key, ...(await p.healthCheck()) })));
    res.status(db ? 200 : 503).json({ ok: db, db, providers });
  });

  app.use("/api/auth", authRouter);
  app.use("/api/catalog", catalogRouter);
  app.use("/api/progress", progressRouter);
  app.use("/api/sessions", sessionsRouter);
  app.use("/api/notes", notesRouter);
  app.use("/api/public", publicRouter);
  app.use("/api/interview", interviewRouter);
  app.use("/api/assistant", assistantRouter);
  app.use("/api/admin/content", contentRouter);
  app.use("/api/admin", adminRouter);
  app.use((_req, _res, next) => next(notFound("Route not found")));
  app.use(errorHandler);

  const server = createServer(app);
  attachTerminalGateway(server);
  const reaper = startReaper();
  const research = startResearchScheduler();
  getAi();

  server.listen(config.API_PORT, () => {
    logger.info(`${brand.name} API listening on :${config.API_PORT}`, { webOrigin: config.WEB_ORIGIN, provider: config.LAB_PROVIDER, runtime: config.LAB_RUNTIME });
    for (const w of deploymentWarnings()) logger.warn(w);
  });

  const shutdown = async (signal: string) => {
    logger.info(`received ${signal}, shutting down`);
    clearInterval(reaper);
    if (research) clearInterval(research);
    server.close();
    await prisma.$disconnect();
    // Lab environments are intentionally left running: sessions resume after a restart and the reaper cleans up expired ones.
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((e) => {
  logger.error("fatal startup error", { err: e });
  process.exit(1);
});
