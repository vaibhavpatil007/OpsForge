import { Router } from "express";
import { z } from "zod";
import { prisma } from "@dockerlab/db";
import { currentUser, requireAuth } from "../auth/auth";
import { ah, notFound, parse } from "../lib/http";

export const notesRouter = Router();
notesRouter.use(requireAuth);

notesRouter.get(
  "/",
  ah(async (req, res) => {
    const userId = currentUser(req).id;
    const labSlug = typeof req.query.labSlug === "string" ? req.query.labSlug : undefined;
    const lessonSlug = typeof req.query.lessonSlug === "string" ? req.query.lessonSlug : undefined;
    const notes = await prisma.userNote.findMany({
      where: { userId, ...(labSlug ? { lab: { slug: labSlug } } : {}), ...(lessonSlug ? { lesson: { slug: lessonSlug } } : {}) },
      include: { lab: { select: { slug: true, title: true } }, lesson: { select: { slug: true, title: true } } },
      orderBy: { updatedAt: "desc" },
      take: 200,
    });
    res.json(notes);
  }),
);

notesRouter.post(
  "/",
  ah(async (req, res) => {
    const userId = currentUser(req).id;
    const body = parse(z.object({ body: z.string().trim().min(1).max(10_000), labSlug: z.string().optional(), lessonSlug: z.string().optional() }), req.body);
    const lab = body.labSlug ? await prisma.labTemplate.findUnique({ where: { slug: body.labSlug }, select: { id: true } }) : null;
    const lesson = body.lessonSlug ? await prisma.lesson.findUnique({ where: { slug: body.lessonSlug }, select: { id: true } }) : null;
    const note = await prisma.userNote.create({ data: { userId, body: body.body, labId: lab?.id, lessonId: lesson?.id } });
    res.status(201).json(note);
  }),
);

notesRouter.patch(
  "/:id",
  ah(async (req, res) => {
    const userId = currentUser(req).id;
    const body = parse(z.object({ body: z.string().trim().min(1).max(10_000) }), req.body);
    const n = await prisma.userNote.updateMany({ where: { id: req.params.id, userId }, data: { body: body.body } });
    if (!n.count) throw notFound();
    res.json({ ok: true });
  }),
);

notesRouter.delete(
  "/:id",
  ah(async (req, res) => {
    const n = await prisma.userNote.deleteMany({ where: { id: req.params.id, userId: currentUser(req).id } });
    if (!n.count) throw notFound();
    res.json({ ok: true });
  }),
);
