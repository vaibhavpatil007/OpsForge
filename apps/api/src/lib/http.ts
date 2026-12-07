import type { NextFunction, Request, RequestHandler, Response } from "express";
import { ZodError, type ZodTypeAny, type output } from "zod";
import { logger } from "./logger";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code = "error",
    public details?: unknown,
  ) {
    super(message);
  }
}

export const badRequest = (m: string, details?: unknown) => new HttpError(400, m, "bad_request", details);
export const unauthorized = (m = "Authentication required") => new HttpError(401, m, "unauthorized");
export const forbidden = (m = "Forbidden") => new HttpError(403, m, "forbidden");
export const notFound = (m = "Not found") => new HttpError(404, m, "not_found");
export const conflict = (m: string, details?: unknown) => new HttpError(409, m, "conflict", details);

/** Wrap async handlers so rejections reach the error middleware. */
export const ah =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res, next).catch(next);
  };

/** Validates a request value; returns the schema's output type (defaults applied). */
export function parse<S extends ZodTypeAny>(schema: S, value: unknown): output<S> {
  const r = schema.safeParse(value);
  if (!r.success) throw badRequest("Invalid request", r.error.flatten());
  return r.data;
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
  }
  if (err instanceof ZodError) {
    return res.status(400).json({ error: { code: "bad_request", message: "Invalid request", details: err.flatten() } });
  }
  logger.error("unhandled error", { err, path: req.path, method: req.method });
  res.status(500).json({ error: { code: "internal", message: "Internal server error" } });
}

/**
 * Mutating requests must be JSON. Combined with SameSite cookies and strict
 * CORS this blocks cross-site form posts (CSRF).
 */
export const requireJson: RequestHandler = (req, _res, next) => {
  const mutating = ["POST", "PUT", "PATCH", "DELETE"].includes(req.method);
  const hasBody = Number(req.headers["content-length"] ?? 0) > 0 || req.headers["transfer-encoding"] !== undefined;
  if (mutating && hasBody && !(req.headers["content-type"] ?? "").includes("application/json")) {
    return next(new HttpError(415, "Content-Type must be application/json", "unsupported_media_type"));
  }
  next();
};

/** Tiny fixed-window rate limiter (per process). Replace with Redis in multi-instance deployments. */
export function rateLimit(opts: { windowMs: number; max: number; key?: (req: Request) => string }): RequestHandler {
  const hits = new Map<string, { count: number; reset: number }>();
  return (req, _res, next) => {
    const k = opts.key ? opts.key(req) : req.ip ?? "unknown";
    const now = Date.now();
    const h = hits.get(k);
    if (!h || h.reset < now) hits.set(k, { count: 1, reset: now + opts.windowMs });
    else if (++h.count > opts.max) return next(new HttpError(429, "Too many requests, slow down", "rate_limited"));
    if (hits.size > 10_000) for (const [key, v] of hits) if (v.reset < now) hits.delete(key);
    next();
  };
}
