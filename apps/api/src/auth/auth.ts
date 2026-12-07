import type { NextFunction, Request, Response } from "express";
import type { IncomingMessage } from "http";
import jwt from "jsonwebtoken";
import { config } from "../config";
import { forbidden, unauthorized } from "../lib/http";

export const COOKIE_NAME = "dl_token";
const TOKEN_TTL_SEC = 60 * 60 * 24 * 7;

export interface AuthUser {
  id: string;
  email: string;
  role: "LEARNER" | "ADMIN";
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function signToken(user: AuthUser) {
  return jwt.sign({ sub: user.id, email: user.email, role: user.role }, config.JWT_SECRET, { expiresIn: TOKEN_TTL_SEC, issuer: "dockerlab" });
}

export function verifyToken(token: string | undefined): AuthUser | null {
  if (!token) return null;
  try {
    const p = jwt.verify(token, config.JWT_SECRET, { issuer: "dockerlab" }) as jwt.JwtPayload;
    return { id: String(p.sub), email: String(p.email), role: p.role === "ADMIN" ? "ADMIN" : "LEARNER" };
  } catch {
    return null;
  }
}

export function setAuthCookie(res: Response, token: string) {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.COOKIE_SECURE,
    maxAge: TOKEN_TTL_SEC * 1000,
    path: "/",
  });
}

export function clearAuthCookie(res: Response) {
  res.clearCookie(COOKIE_NAME, { path: "/" });
}

/** Parse the auth cookie out of a raw upgrade request (WebSocket handshake). */
export function userFromUpgrade(req: IncomingMessage): AuthUser | null {
  const header = req.headers.cookie ?? "";
  const match = header.split(/;\s*/).find((c) => c.startsWith(COOKIE_NAME + "="));
  return verifyToken(match ? decodeURIComponent(match.slice(COOKIE_NAME.length + 1)) : undefined);
}

export function attachUser(req: Request, _res: Response, next: NextFunction) {
  // Browser: httpOnly cookie. API clients (scripts, Postman, the Python API's tokens): Authorization: Bearer.
  const auth = req.headers.authorization;
  const bearer = auth?.startsWith("Bearer ") ? auth.slice(7).trim() : undefined;
  req.user = verifyToken(bearer ?? req.cookies?.[COOKIE_NAME]) ?? undefined;
  next();
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) return next(unauthorized());
  next();
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) return next(unauthorized());
  if (req.user.role !== "ADMIN") return next(forbidden("Administrator role required"));
  next();
}

export function currentUser(req: Request): AuthUser {
  if (!req.user) throw unauthorized();
  return req.user;
}
