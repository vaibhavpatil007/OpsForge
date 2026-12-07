/**
 * Pure helpers shared by the seed, the API and tests: ISO week keys, content
 * fingerprints and near-duplicate detection for interview challenges.
 */

/** Monday 00:00 UTC of the ISO week containing `d`. */
export function weekStart(d: Date): Date {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = x.getUTCDay() || 7; // Sunday → 7
  x.setUTCDate(x.getUTCDate() - (day - 1));
  return x;
}

/** ISO-8601 week key, e.g. "2026-W49". */
export function isoWeekKey(d: Date): string {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = x.getUTCDay() || 7;
  x.setUTCDate(x.getUTCDate() + 4 - day); // Thursday decides the year
  const yearStart = new Date(Date.UTC(x.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((x.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${x.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

export function addWeeks(d: Date, n: number): Date {
  const x = new Date(d);
  x.setUTCDate(x.getUTCDate() + n * 7);
  return x;
}

const STOP = new Set(["the", "a", "an", "and", "or", "of", "to", "in", "on", "for", "is", "are", "with", "this", "that", "it", "as", "be", "by", "your", "you", "what", "how", "why", "which", "do", "does"]);

export function normalizeText(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/```[\s\S]*?```/g, " ") // code blocks vary too much to compare
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP.has(w));
}

/** Word 3-shingles. */
export function shingles(s: string, k = 3): Set<string> {
  const w = normalizeText(s);
  const out = new Set<string>();
  if (w.length < k) {
    if (w.length) out.add(w.join(" "));
    return out;
  }
  for (let i = 0; i + k <= w.length; i++) out.add(w.slice(i, i + k).join(" "));
  return out;
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size && !b.size) return 1;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

/** Similarity of two challenges based on title + prompt. */
export function challengeSimilarity(a: { title: string; promptMd: string }, b: { title: string; promptMd: string }): number {
  return jaccard(shingles(`${a.title} ${a.promptMd}`), shingles(`${b.title} ${b.promptMd}`));
}

export const DUPLICATE_THRESHOLD = 0.55;

/** Stable 64-bit FNV-1a fingerprint (hex) of normalized title + prompt – exact-duplicate detection. */
export function contentHash(title: string, promptMd: string): string {
  const text = normalizeText(`${title} ${promptMd}`).join(" ");
  let h = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  for (let i = 0; i < text.length; i++) {
    h ^= BigInt(text.charCodeAt(i));
    h = (h * prime) & 0xffffffffffffffffn;
  }
  return h.toString(16).padStart(16, "0");
}
