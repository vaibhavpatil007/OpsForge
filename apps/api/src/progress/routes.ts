import { Router } from "express";
import { randomBytes } from "crypto";
import { prisma } from "@dockerlab/db";
import { currentUser, requireAuth } from "../auth/auth";
import { ah, conflict, notFound } from "../lib/http";
import { competency, dashboard } from "./service";

export const progressRouter = Router();
progressRouter.use(requireAuth);

progressRouter.get("/dashboard", ah(async (req, res) => res.json(await dashboard(currentUser(req).id))));

progressRouter.get("/assessments", ah(async (req, res) => res.json(await competency(currentUser(req).id))));

/** Certificates are issued only when every competency requirement is met. */
progressRouter.post(
  "/assessments/:slug/claim",
  ah(async (req, res) => {
    const userId = currentUser(req).id;
    const a = await prisma.assessment.findUnique({ where: { slug: req.params.slug } });
    if (!a) throw notFound("Assessment not found");
    const status = (await competency(userId, a.domainId)).find((x) => x.slug === a.slug);
    if (!status?.met) throw conflict("Competency requirements are not yet met", status?.requirements.filter((r) => !r.met));
    const cert = await prisma.certificate.upsert({
      where: { userId_domainId_skillLevel: { userId, domainId: a.domainId, skillLevel: a.skillLevel } },
      update: {},
      create: { userId, domainId: a.domainId, skillLevel: a.skillLevel, verificationCode: randomBytes(8).toString("hex").toUpperCase() },
    });
    res.json(cert);
  }),
);

progressRouter.get(
  "/achievements",
  ah(async (req, res) => {
    const userId = currentUser(req).id;
    const [all, mine] = await Promise.all([prisma.achievement.findMany({ orderBy: { slug: "asc" } }), prisma.userAchievement.findMany({ where: { userId } })]);
    const earned = new Map(mine.map((m) => [m.achievementId, m.earnedAt]));
    res.json(all.map((a) => ({ slug: a.slug, title: a.title, description: a.description, earnedAt: earned.get(a.id) ?? null })));
  }),
);

progressRouter.get(
  "/certificates",
  ah(async (req, res) => {
    const certs = await prisma.certificate.findMany({ where: { userId: currentUser(req).id }, include: { domain: { select: { name: true } } }, orderBy: { issuedAt: "desc" } });
    res.json(certs);
  }),
);
