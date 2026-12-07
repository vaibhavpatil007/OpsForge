import { Router } from "express";
import { prisma } from "@dockerlab/db";
import { ah } from "../lib/http";

/**
 * Unauthenticated, cacheable facts for the public landing page. Everything is
 * derived from the database so the marketing site can't claim content or
 * technologies that don't exist.
 */
export const publicRouter = Router();

let cache: { at: number; body: unknown } | null = null;

publicRouter.get(
  "/overview",
  ah(async (_req, res) => {
    if (cache && Date.now() - cache.at < 60_000) return res.json(cache.body);
    const [domains, paths, kinds, projects, weekly, scenarios] = await Promise.all([
      prisma.technologyDomain.findMany({ orderBy: { sortOrder: "asc" }, select: { slug: true, name: true, category: true, description: true, status: true } }),
      prisma.learningPath.findMany({ where: { published: true, domain: { status: "AVAILABLE" } }, select: { slug: true, title: true, description: true, domain: { select: { name: true } }, _count: { select: { modules: true } } } }),
      prisma.labTemplate.groupBy({ by: ["kind"], where: { published: true, domain: { status: "AVAILABLE" }, NOT: { kind: "LAB", moduleId: null } }, _count: true }),
      prisma.project.findMany({ where: { domain: { status: "AVAILABLE" } }, orderBy: { sortOrder: "asc" }, select: { slug: true, title: true, summary: true, architecture: true, lab: { select: { difficulty: true } } } }),
      prisma.interviewQuestion.count({ where: { status: "PUBLISHED", publishAt: { lte: new Date() } } }),
      prisma.labTemplate.findMany({ where: { kind: "SCENARIO", published: true, domain: { status: "AVAILABLE" } }, orderBy: { sortOrder: "asc" }, take: 8, select: { title: true, difficulty: true, scenario: { select: { problem: true } } } }),
    ]);
    const count = (k: string) => kinds.find((x) => x.kind === k)?._count ?? 0;
    const body = {
      domains,
      paths: paths.map((p) => ({ slug: p.slug, title: p.title, description: p.description, domain: p.domain.name, modules: p._count.modules })),
      counts: { labs: count("LAB"), scenarios: count("SCENARIO"), projects: count("PROJECT"), interviewQuestions: weekly },
      projects: projects.map((p) => ({ slug: p.slug, title: p.title, summary: p.summary, architecture: p.architecture, difficulty: p.lab.difficulty })),
      scenarios: scenarios.map((s) => ({ title: s.title, difficulty: s.difficulty, problem: s.scenario?.problem ?? "" })),
    };
    cache = { at: Date.now(), body };
    res.json(body);
  }),
);
