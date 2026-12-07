import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@dockerlab/db";
import { ah, badRequest, conflict, parse, rateLimit, unauthorized } from "../lib/http";
import { clearAuthCookie, currentUser, requireAuth, setAuthCookie, signToken } from "./auth";

export const authRouter = Router();

const credentials = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(8, "Password must be at least 8 characters").max(200),
});

const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30 });

authRouter.post(
  "/register",
  limiter,
  ah(async (req, res) => {
    const body = parse(credentials.extend({ displayName: z.string().trim().min(1).max(80) }), req.body);
    if (await prisma.user.findUnique({ where: { email: body.email } })) throw conflict("An account with this email already exists");
    // The very first account becomes the platform administrator.
    const isFirst = (await prisma.user.count()) === 0;
    const user = await prisma.user.create({
      data: {
        email: body.email,
        passwordHash: await bcrypt.hash(body.password, 12),
        role: isFirst ? "ADMIN" : "LEARNER",
        lastLoginAt: new Date(),
        profile: { create: { displayName: body.displayName } },
      },
    });
    setAuthCookie(res, signToken({ id: user.id, email: user.email, role: user.role }));
    res.status(201).json({ id: user.id, email: user.email, role: user.role, displayName: body.displayName });
  }),
);

authRouter.post(
  "/login",
  limiter,
  ah(async (req, res) => {
    const body = parse(credentials, req.body);
    const user = await prisma.user.findUnique({ where: { email: body.email }, include: { profile: true } });
    // Same error for unknown email and wrong password.
    if (!user || !(await bcrypt.compare(body.password, user.passwordHash))) throw unauthorized("Invalid email or password");
    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    setAuthCookie(res, signToken({ id: user.id, email: user.email, role: user.role }));
    res.json({ id: user.id, email: user.email, role: user.role, displayName: user.profile?.displayName ?? user.email });
  }),
);

authRouter.post("/logout", (_req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

authRouter.get(
  "/me",
  requireAuth,
  ah(async (req, res) => {
    const u = currentUser(req);
    const user = await prisma.user.findUnique({ where: { id: u.id }, include: { profile: true } });
    if (!user) {
      clearAuthCookie(res);
      throw unauthorized();
    }
    res.json({ id: user.id, email: user.email, role: user.role, displayName: user.profile?.displayName ?? user.email, theme: user.profile?.theme ?? "dark", bio: user.profile?.bio ?? "" });
  }),
);

authRouter.patch(
  "/me",
  requireAuth,
  ah(async (req, res) => {
    const u = currentUser(req);
    const body = parse(
      z.object({ displayName: z.string().trim().min(1).max(80).optional(), bio: z.string().max(500).optional(), theme: z.enum(["dark", "light"]).optional() }),
      req.body,
    );
    const profile = await prisma.userProfile.upsert({
      where: { userId: u.id },
      update: body,
      create: { userId: u.id, displayName: body.displayName ?? u.email, bio: body.bio, theme: body.theme ?? "dark" },
    });
    res.json(profile);
  }),
);

authRouter.post(
  "/change-password",
  requireAuth,
  limiter,
  ah(async (req, res) => {
    const u = currentUser(req);
    const body = parse(z.object({ currentPassword: z.string(), newPassword: z.string().min(8).max(200) }), req.body);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    if (!(await bcrypt.compare(body.currentPassword, user.passwordHash))) throw badRequest("Current password is incorrect");
    await prisma.user.update({ where: { id: u.id }, data: { passwordHash: await bcrypt.hash(body.newPassword, 12) } });
    res.json({ ok: true });
  }),
);
