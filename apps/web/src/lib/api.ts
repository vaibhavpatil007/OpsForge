import { BRAND } from "./brand";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
export const WS_URL = process.env.NEXT_PUBLIC_WS_URL ?? "ws://localhost:4000";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export async function api<T = unknown>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init;
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...rest,
      credentials: "include",
      headers: { ...(json !== undefined ? { "content-type": "application/json" } : {}), ...headers },
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
  } catch {
    throw new ApiError(0, `Cannot reach the ${BRAND.name} API at ${API_URL}. Is it running?`, "network");
  }
  const text = await res.text();
  const data = text ? safeJson(text) : null;
  if (!res.ok) {
    const e = (data as { error?: { message?: string; code?: string; details?: unknown } } | null)?.error;
    throw new ApiError(res.status, e?.message ?? res.statusText, e?.code, e?.details);
  }
  return data as T;
}

function safeJson(t: string) {
  try {
    return JSON.parse(t);
  } catch {
    return t;
  }
}

/** SWR fetcher */
export const fetcher = <T,>(path: string) => api<T>(path);

export const post = <T = unknown,>(path: string, json: unknown = {}) => api<T>(path, { method: "POST", json });
export const put = <T = unknown,>(path: string, json: unknown) => api<T>(path, { method: "PUT", json });
export const patch = <T = unknown,>(path: string, json: unknown) => api<T>(path, { method: "PATCH", json });
export const del = <T = unknown,>(path: string) => api<T>(path, { method: "DELETE" });
