import { Router } from "express";
import { z } from "zod";
import { prisma } from "@dockerlab/db";
import { requireAdmin } from "../auth/auth";
import { ah, conflict, notFound, parse } from "../lib/http";
import { allProviders, getProvider } from "../providers/registry";
import { deploymentWarnings } from "../brand";

export const adminRouter = Router();
adminRouter.use(requireAdmin);

adminRouter.get(
  "/status",
  ah(async (_req, res) => {
    const providers = await Promise.all(allProviders().map(async (p) => ({ key: p.key, capabilities: p.capabilities, health: await p.healthCheck() })));
    const sessions = await prisma.labSession.groupBy({ by: ["status"], _count: true });
    const users = await prisma.user.count();
    res.json({ providers, sessions, users, warnings: deploymentWarnings() });
  }),
);

adminRouter.get(
  "/domains",
  ah(async (_req, res) => {
    const domains = await prisma.technologyDomain.findMany({ orderBy: { sortOrder: "asc" }, include: { _count: { select: { labs: true, modules: true } } } });
    res.json(domains.map((d) => ({ ...d, providerRegistered: !!getProvider(d.providerKey) })));
  }),
);

/**
 * Enable or disable a technology domain. A domain can only become AVAILABLE
 * when it actually has content and a registered execution provider – no empty
 * or fake tracks.
 */
adminRouter.patch(
  "/domains/:slug",
  ah(async (req, res) => {
    const body = parse(z.object({ status: z.enum(["AVAILABLE", "COMING_SOON", "DISABLED"]) }), req.body);
    const d = await prisma.technologyDomain.findUnique({ where: { slug: req.params.slug }, include: { _count: { select: { labs: true, modules: true } } } });
    if (!d) throw notFound("Domain not found");
    if (body.status === "AVAILABLE") {
      if (!d._count.modules || !d._count.labs) throw conflict(`${d.name} has no learning content yet`);
      if (!getProvider(d.providerKey)) throw conflict(`${d.name} has no registered execution provider`);
    }
    res.json(await prisma.technologyDomain.update({ where: { id: d.id }, data: { status: body.status } }));
  }),
);
