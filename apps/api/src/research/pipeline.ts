import { prisma, type Prisma } from "@dockerlab/db";
import { challengeSimilarity, contentHash, DUPLICATE_THRESHOLD, type KeyPoint } from "@dockerlab/curriculum";
import { config } from "../config";
import { getAi } from "../ai/provider";
import { extractJson } from "../ai/json";
import { logger } from "../lib/logger";
import { parseFeed, parseGithubReleases } from "./parse";

/**
 * Weekly research pipeline:
 *  1. collect metadata from permitted official sources (GitHub Releases API, RSS),
 *  2. if an AI provider is configured, draft ORIGINAL challenges inspired by new items,
 *  3. fingerprint and similarity-check drafts against existing content,
 *  4. store drafts as IN_REVIEW for a human – nothing is ever published here.
 */

const USER_AGENT = "OpsForge-Research/1.0 (+self-hosted learning platform; weekly metadata fetch)";
let running = false;

async function fetchText(url: string, headers: Record<string, string>) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15_000);
  try {
    const r = await fetch(url, { headers: { "user-agent": USER_AGENT, ...headers }, signal: ctrl.signal });
    if (r.status === 403 || r.status === 429) throw new Error(`rate limited (${r.status}) – try later or set GITHUB_TOKEN`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.text();
  } finally {
    clearTimeout(t);
  }
}

const DRAFT_SYSTEM = `You write ORIGINAL DevOps interview and troubleshooting challenges for a hands-on learning platform.
You are given metadata about a recent official release note or blog post. Use it only as topical inspiration:
do NOT copy sentences from it, do NOT invent version-specific facts you are not sure of, and prefer stable, well-documented behaviour.
Write a practical challenge a working engineer would face. Every factual claim must be verifiable in official documentation;
list the official documentation pages a reviewer should check. Respond with ONLY a JSON object:
{"title": "...", "format": "SCENARIO|TROUBLESHOOTING|EXPLAIN_OUTPUT|COMMAND_LINE|CONFIG_DEBUG|ARCHITECTURE|PERFORMANCE|SECURITY|INCIDENT|MULTIPLE_CHOICE",
 "difficulty": "EASY|MEDIUM|HARD|EXPERT", "level": "BEGINNER|INTERMEDIATE|ADVANCED|SENIOR", "topics": ["..."],
 "scenarioMd": "optional markdown", "promptMd": "markdown", "options": [{"id":"a","text":"..."}] or null, "correctOptionId": "a" or null,
 "referenceAnswerMd": "markdown", "explanationMd": "markdown",
 "keyPoints": [{"point": "...", "keywords": ["lowercase", "terms"]}], "hints": ["..."],
 "docsToVerify": [{"title": "...", "url": "https://..."}]}`;

interface Draft {
  title: string;
  format: string;
  difficulty: string;
  level: string;
  topics: string[];
  scenarioMd?: string;
  promptMd: string;
  options?: { id: string; text: string }[] | null;
  correctOptionId?: string | null;
  referenceAnswerMd: string;
  explanationMd?: string;
  keyPoints: KeyPoint[];
  hints?: string[];
  docsToVerify?: { title: string; url: string }[];
}

const FORMATS = new Set(["MULTIPLE_CHOICE", "EXPLAIN_OUTPUT", "TROUBLESHOOTING", "SCENARIO", "COMMAND_LINE", "CONFIG_DEBUG", "ARCHITECTURE", "PERFORMANCE", "SECURITY", "INCIDENT"]);
const DIFFS = new Set(["EASY", "MEDIUM", "HARD", "EXPERT"]);
const LEVELS = new Set(["BEGINNER", "INTERMEDIATE", "ADVANCED", "SENIOR"]);

/** Find the most similar existing challenge (for duplicate warnings). */
export async function mostSimilar(candidate: { title: string; promptMd: string }, excludeId?: string) {
  const all = await prisma.interviewQuestion.findMany({ where: excludeId ? { id: { not: excludeId } } : {}, select: { id: true, slug: true, title: true, promptMd: true } });
  let best: { id: string; slug: string; title: string; similarity: number } | null = null;
  for (const q of all) {
    const sim = challengeSimilarity(candidate, q);
    if (!best || sim > best.similarity) best = { id: q.id, slug: q.slug, title: q.title, similarity: sim };
  }
  return best;
}

export async function runResearch(trigger: "schedule" | "manual") {
  if (running) throw new Error("A research run is already in progress");
  running = true;
  const run = await prisma.researchRun.create({ data: { trigger } });
  const log: string[] = [];
  let found = 0;
  let drafts = 0;
  try {
    const sources = await prisma.researchSource.findMany({ where: { enabled: true } });
    for (const s of sources) {
      try {
        const headers: Record<string, string> = s.kind === "github_releases" ? { accept: "application/vnd.github+json", ...(config.GITHUB_TOKEN ? { authorization: `Bearer ${config.GITHUB_TOKEN}` } : {}) } : { accept: "application/rss+xml, application/atom+xml, application/xml" };
        const text = await fetchText(s.url, headers);
        const items = s.kind === "github_releases" ? parseGithubReleases(JSON.parse(text)) : parseFeed(text);
        let fresh = 0;
        for (const it of items.slice(0, 20)) {
          const existing = await prisma.researchItem.findUnique({ where: { sourceId_externalId: { sourceId: s.id, externalId: it.externalId } } });
          if (existing) continue;
          await prisma.researchItem.create({ data: { sourceId: s.id, externalId: it.externalId, title: it.title, url: it.url, publishedAt: it.publishedAt, excerpt: it.excerpt } });
          fresh++;
        }
        found += fresh;
        await prisma.researchSource.update({ where: { id: s.id }, data: { lastRunAt: new Date() } });
        log.push(`${s.name}: ${items.length} items, ${fresh} new`);
      } catch (e) {
        log.push(`${s.name}: FAILED – ${(e as Error).message}`);
      }
    }

    const ai = getAi();
    if (!ai) {
      log.push("AI provider not configured – new items wait in the research inbox for manual authoring.");
    } else {
      // Only draft for technologies that are live; others stay in the inbox until their track opens.
      const live = (await prisma.technologyDomain.findMany({ where: { status: "AVAILABLE" }, select: { slug: true, id: true } }));
      const liveSlugs = live.map((d) => d.slug);
      const items = await prisma.researchItem.findMany({ where: { status: "NEW", source: { domain: { in: liveSlugs } } }, include: { source: true }, orderBy: { publishedAt: "desc" }, take: config.RESEARCH_MAX_DRAFTS_PER_RUN });
      for (const item of items) {
        try {
          const raw = await ai.complete({
            system: DRAFT_SYSTEM,
            messages: [{ role: "user", content: `Technology: ${item.source.domain}\nSource: ${item.source.name} (official: ${item.source.official})\nTitle: ${item.title}\nURL: ${item.url}\nExcerpt: ${item.excerpt}` }],
            temperature: 0.4,
            maxTokens: 2500,
          });
          const d = extractJson<Draft>(raw);
          if (!d || !d.title || !d.promptMd || !d.referenceAnswerMd || !FORMATS.has(d.format)) throw new Error("unusable draft");
          const similar = await mostSimilar(d);
          const domainId = live.find((x) => x.slug === item.source.domain)!.id;
          const slug = `rq-${item.id.slice(-8)}-${d.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40)}`.replace(/-+$/, "");
          await prisma.interviewQuestion.create({
            data: {
              slug,
              domainId,
              category: item.source.domain,
              topics: (d.topics ?? []).map(String).slice(0, 6),
              format: d.format as never,
              difficulty: (DIFFS.has(d.difficulty) ? d.difficulty : "MEDIUM") as never,
              level: (LEVELS.has(d.level) ? d.level : "INTERMEDIATE") as never,
              title: d.title.slice(0, 160),
              scenarioMd: d.scenarioMd ?? "",
              promptMd: d.promptMd,
              options: d.options && d.options.length ? (d.options as unknown as Prisma.InputJsonValue) : undefined,
              correctOptionId: d.options && d.options.length ? d.correctOptionId ?? null : null,
              referenceAnswerMd: d.referenceAnswerMd,
              explanationMd: d.explanationMd ?? "",
              keyPoints: (d.keyPoints ?? []) as unknown as Prisma.InputJsonValue,
              hints: (d.hints ?? []).map(String).slice(0, 5),
              relatedLabSlugs: [],
              timeMinutes: 6,
              sources: [
                { title: item.title, url: item.url, publisher: item.source.name, retrievedAt: new Date().toISOString().slice(0, 10), role: "inspiration" },
                ...(d.docsToVerify ?? []).filter((x) => /^https:\/\//.test(x.url)).slice(0, 5).map((x) => ({ ...x, publisher: "suggested – verify", role: "verify" })),
              ] as unknown as Prisma.InputJsonValue,
              origin: "AI_DRAFT",
              status: "IN_REVIEW",
              contentHash: contentHash(d.title, d.promptMd),
              similarToId: similar && similar.similarity >= DUPLICATE_THRESHOLD ? similar.id : null,
              similarity: similar?.similarity ?? null,
              researchItemId: item.id,
              docsVerified: false,
            },
          });
          await prisma.researchItem.update({ where: { id: item.id }, data: { status: "DRAFTED" } });
          drafts++;
          log.push(`Drafted "${d.title}"${similar && similar.similarity >= DUPLICATE_THRESHOLD ? ` – possible duplicate of ${similar.slug} (${similar.similarity.toFixed(2)})` : ""}`);
        } catch (e) {
          log.push(`Draft for "${item.title}" failed: ${(e as Error).message}`);
        }
      }
    }
    await prisma.researchRun.update({ where: { id: run.id }, data: { status: "SUCCEEDED", itemsFound: found, draftsCreated: drafts, log: log.join("\n"), finishedAt: new Date() } });
    logger.info("research run finished", { trigger, found, drafts });
  } catch (e) {
    await prisma.researchRun.update({ where: { id: run.id }, data: { status: "FAILED", log: [...log, `FAILED: ${(e as Error).message}`].join("\n"), finishedAt: new Date() } });
    logger.error("research run failed", { err: e });
  } finally {
    running = false;
  }
  return prisma.researchRun.findUniqueOrThrow({ where: { id: run.id } });
}

/** Runs weekly. Checked hourly so restarts don't reset the cadence. */
export function startResearchScheduler() {
  if (!config.RESEARCH_ENABLED) return null;
  const tick = async () => {
    try {
      const last = await prisma.researchRun.findFirst({ where: { status: "SUCCEEDED" }, orderBy: { startedAt: "desc" } });
      if (!last || Date.now() - last.startedAt.getTime() > 7 * 86_400_000) await runResearch("schedule");
    } catch (e) {
      logger.warn("research scheduler tick failed", { err: e });
    }
  };
  setTimeout(tick, 60_000);
  return setInterval(tick, 3_600_000);
}
