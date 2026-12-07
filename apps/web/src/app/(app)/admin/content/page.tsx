"use client";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { AlertTriangle, CheckCircle2, ExternalLink, FilePlus, Inbox, Play, RefreshCw } from "lucide-react";
import { patch, post } from "@/lib/api";
import { FORMAT_LABEL } from "@/lib/interview";
import type { QuestionFormat } from "@/lib/types";
import { ago, titleCase } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useMe } from "@/components/shell/AppShell";
import { Badge, Button, EmptyState, ErrorBox, PageHeader, Section, Tabs, ListSkeleton, LoadingBlock } from "@/components/ui";
import { Markdown } from "@/components/Markdown";

type Status = "DRAFT" | "IN_REVIEW" | "APPROVED" | "SCHEDULED" | "PUBLISHED" | "REJECTED" | "ARCHIVED";
interface Row {
  id: string;
  slug: string;
  title: string;
  format: QuestionFormat;
  difficulty: string;
  level: string;
  status: Status;
  origin: string;
  publishAt: string | null;
  weekKey: string | null;
  similarity: number | null;
  similarToId: string | null;
  docsVerified: boolean;
  updatedAt: string;
  _count: { attempts: number };
}
interface FullQuestion {
  id: string;
  slug: string;
  title: string;
  format: QuestionFormat;
  difficulty: string;
  level: string;
  category: string;
  topics: string[];
  scenarioMd: string;
  promptMd: string;
  options: { id: string; text: string }[] | null;
  correctOptionId: string | null;
  referenceAnswerMd: string;
  explanationMd: string;
  keyPoints: { point: string; keywords: string[] }[];
  hints: string[];
  relatedLabSlugs: string[];
  practicalLabSlug: string | null;
  timeMinutes: number;
  sources: { title: string; url: string; publisher: string; role?: string }[];
  origin: "ORIGINAL" | "ADAPTED_FROM_SOURCE" | "AI_DRAFT";
  status: Status;
  reviewNotes: string | null;
  docsVerified: boolean;
  similarity: number | null;
  publishAt: string | null;
}
interface Detail {
  question: FullQuestion;
  similar: { id: string; slug: string; title: string; promptMd: string; status: string } | null;
  researchItem: { title: string; url: string; excerpt: string; source: { name: string; official: boolean } } | null;
}
interface ResearchItem {
  id: string;
  title: string;
  url: string;
  publishedAt: string | null;
  excerpt: string;
  status: string;
  source: { name: string; domain: string; official: boolean };
}
interface Run {
  id: string;
  trigger: string;
  status: string;
  itemsFound: number;
  draftsCreated: number;
  log: string;
  startedAt: string;
  finishedAt: string | null;
}

const FORMATS = Object.keys(FORMAT_LABEL) as QuestionFormat[];
const statusTone = (s: string) => (s === "PUBLISHED" ? "ok" : s === "SCHEDULED" || s === "APPROVED" ? "accent" : s === "REJECTED" ? "danger" : s === "IN_REVIEW" ? "warn" : "neutral");

/* ── form <-> model helpers (line-based editing keeps the form simple) ── */
const toLines = {
  options: (o: FullQuestion["options"]) => (o ?? []).map((x) => `${x.id}) ${x.text}`).join("\n"),
  keyPoints: (k: FullQuestion["keyPoints"]) => k.map((x) => `${x.point} | ${x.keywords.join(", ")}`).join("\n"),
  sources: (s: FullQuestion["sources"]) => s.map((x) => `${x.title} | ${x.url} | ${x.publisher}`).join("\n"),
};
const fromLines = {
  options: (t: string) =>
    t
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => {
        const m = l.match(/^([a-z0-9]{1,4})[).:]\s*(.+)$/i);
        return m ? { id: m[1].toLowerCase(), text: m[2] } : null;
      })
      .filter(Boolean) as { id: string; text: string }[],
  keyPoints: (t: string) =>
    t
      .split("\n")
      .map((l) => l.split("|"))
      .filter((p) => p[0]?.trim())
      .map((p) => ({ point: p[0].trim(), keywords: (p[1] ?? p[0]).split(",").map((k) => k.trim().toLowerCase()).filter(Boolean) })),
  sources: (t: string) =>
    t
      .split("\n")
      .map((l) => l.split("|").map((x) => x.trim()))
      .filter((p) => p[1]?.startsWith("https://"))
      .map((p) => ({ title: p[0], url: p[1], publisher: p[2] ?? "" })),
  list: (t: string) => t.split(/[,\n]/).map((x) => x.trim()).filter(Boolean),
};

const blank = (): FullQuestion => ({
  id: "",
  slug: "",
  title: "",
  format: "SCENARIO",
  difficulty: "MEDIUM",
  level: "INTERMEDIATE",
  category: "docker",
  topics: [],
  scenarioMd: "",
  promptMd: "",
  options: null,
  correctOptionId: null,
  referenceAnswerMd: "",
  explanationMd: "",
  keyPoints: [],
  hints: [],
  relatedLabSlugs: [],
  practicalLabSlug: null,
  timeMinutes: 5,
  sources: [],
  origin: "ORIGINAL",
  status: "DRAFT",
  reviewNotes: "",
  docsVerified: false,
  similarity: null,
  publishAt: null,
});

function Editor({ id, seed, onClose, onSaved }: { id: string | null; seed?: Partial<FullQuestion> & { researchItemId?: string }; onClose(): void; onSaved(): void }) {
  const { data: detail, mutate } = useSWR<Detail>(id ? `/api/admin/content/questions/${id}` : null);
  const [q, setQ] = useState<FullQuestion | null>(id ? null : { ...blank(), ...seed });
  const [lines, setLines] = useState({ options: "", keyPoints: "", sources: "", topics: "", hints: "", related: "" });
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [publishAt, setPublishAt] = useState("");
  const [ackDup, setAckDup] = useState(false);

  useEffect(() => {
    const src = detail?.question ?? (id ? null : q);
    if (!src) return;
    if (detail) setQ(detail.question);
    setLines({ options: toLines.options(src.options), keyPoints: toLines.keyPoints(src.keyPoints), sources: toLines.sources(src.sources), topics: src.topics.join(", "), hints: src.hints.join("\n"), related: src.relatedLabSlugs.join(", ") });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail]);

  if (!q) return <LoadingBlock label="Loading challenge…" />;
  const set = <K extends keyof FullQuestion>(k: K, v: FullQuestion[K]) => setQ({ ...q, [k]: v });

  const payload = () => {
    const options = fromLines.options(lines.options);
    return {
      title: q.title,
      format: q.format,
      difficulty: q.difficulty,
      level: q.level,
      category: q.category,
      topics: fromLines.list(lines.topics),
      scenarioMd: q.scenarioMd,
      promptMd: q.promptMd,
      options: options.length ? options : null,
      correctOptionId: options.length ? q.correctOptionId : null,
      referenceAnswerMd: q.referenceAnswerMd,
      explanationMd: q.explanationMd,
      keyPoints: fromLines.keyPoints(lines.keyPoints),
      hints: lines.hints.split("\n").map((x) => x.trim()).filter(Boolean),
      relatedLabSlugs: fromLines.list(lines.related),
      practicalLabSlug: q.practicalLabSlug || null,
      timeMinutes: q.timeMinutes,
      sources: fromLines.sources(lines.sources),
      origin: q.origin,
      reviewNotes: q.reviewNotes,
      docsVerified: q.docsVerified,
    };
  };

  const save = async () => {
    setBusy("save");
    setError(null);
    try {
      if (id) await patch(`/api/admin/content/questions/${id}`, payload());
      else await post(`/api/admin/content/questions`, { ...payload(), researchItemId: seed?.researchItemId });
      onSaved();
      if (id) await mutate();
      else onClose();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  };
  const act = async (action: string) => {
    setBusy(action);
    setError(null);
    try {
      await patch(`/api/admin/content/questions/${id}`, payload());
      await post(`/api/admin/content/questions/${id}/transition`, { action, notes: q.reviewNotes ?? undefined, acknowledgeDuplicate: ackDup, publishAt: action === "schedule" && publishAt ? new Date(publishAt).toISOString() : undefined });
      onSaved();
      await mutate();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  };

  const field = "input h-8 text-xs";
  const area = "input py-2 font-mono text-xs leading-relaxed";
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-11 shrink-0 items-center justify-between border-b border-border px-4">
        <div className="flex items-center gap-2 text-sm font-semibold">
          {id ? "Review challenge" : "New challenge"} {id && <Badge tone={statusTone(q.status) as never}>{titleCase(q.status)}</Badge>}
        </div>
        <div className="flex items-center gap-1.5">
          <Button size="xs" variant="ghost" onClick={() => setPreview((p) => !p)}>{preview ? "Edit" : "Preview"}</Button>
          <Button size="xs" variant="ghost" onClick={onClose}>Close</Button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {detail?.similar && (q.similarity ?? 0) >= 0.55 && (
          <div className="mb-3 rounded-md border border-warn/40 bg-warn/10 p-3 text-xs">
            <div className="flex items-center gap-1.5 font-medium text-warn"><AlertTriangle className="h-3.5 w-3.5" /> Possible duplicate ({(q.similarity ?? 0).toFixed(2)} similarity)</div>
            <div className="mt-1 text-muted">Similar to “{detail.similar.title}” ({detail.similar.status.toLowerCase()}).</div>
            <label className="mt-2 flex items-center gap-1.5"><input type="checkbox" checked={ackDup} onChange={(e) => setAckDup(e.target.checked)} /> I reviewed both; this one is sufficiently different.</label>
          </div>
        )}
        {detail?.researchItem && (
          <div className="mb-3 rounded-md border border-border bg-bg p-3 text-xs">
            <div className="label mb-1">Inspired by</div>
            <a href={detail.researchItem.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent hover:underline">{detail.researchItem.title} <ExternalLink className="h-3 w-3" /></a>
            <span className="ml-1 text-2xs text-subtle">· {detail.researchItem.source.name}{detail.researchItem.source.official ? " (official)" : ""}</span>
            {detail.researchItem.excerpt && <p className="mt-1 text-2xs text-muted">{detail.researchItem.excerpt}</p>}
          </div>
        )}
        {q.origin === "AI_DRAFT" && (
          <div className="mb-3 rounded-md border border-accent/30 bg-accent/5 p-3 text-xs text-accent">AI-drafted. Verify every technical claim and every command against the official documentation before approving. Links marked “suggested – verify” were proposed by the model.</div>
        )}

        {preview ? (
          <div className="space-y-3">
            <h2 className="text-base font-semibold">{q.title}</h2>
            {q.scenarioMd && <Markdown>{q.scenarioMd}</Markdown>}
            <Markdown>{q.promptMd}</Markdown>
            {fromLines.options(lines.options).map((o) => <div key={o.id} className={cn("rounded border px-3 py-1.5 text-xs", o.id === q.correctOptionId ? "border-ok/40 bg-ok/10" : "border-border")}>{o.id}) {o.text}</div>)}
            <div className="label">Reference answer</div>
            <Markdown>{q.referenceAnswerMd}</Markdown>
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            <label className="space-y-1 md:col-span-2"><span className="label">Title</span><input className={field} value={q.title} onChange={(e) => set("title", e.target.value)} /></label>
            <label className="space-y-1"><span className="label">Format</span>
              <select className={field} value={q.format} onChange={(e) => set("format", e.target.value as QuestionFormat)}>{FORMATS.map((f) => <option key={f} value={f}>{FORMAT_LABEL[f]}</option>)}</select>
            </label>
            <div className="grid grid-cols-3 gap-2">
              <label className="space-y-1"><span className="label">Difficulty</span><select className={field} value={q.difficulty} onChange={(e) => set("difficulty", e.target.value)}>{["EASY", "MEDIUM", "HARD", "EXPERT"].map((x) => <option key={x}>{x}</option>)}</select></label>
              <label className="space-y-1"><span className="label">Level</span><select className={field} value={q.level} onChange={(e) => set("level", e.target.value)}>{["BEGINNER", "INTERMEDIATE", "ADVANCED", "SENIOR"].map((x) => <option key={x}>{x}</option>)}</select></label>
              <label className="space-y-1"><span className="label">Minutes</span><input type="number" min={1} max={60} className={field} value={q.timeMinutes} onChange={(e) => set("timeMinutes", Number(e.target.value))} /></label>
            </div>
            <label className="space-y-1"><span className="label">Category</span><input className={field} value={q.category} onChange={(e) => set("category", e.target.value)} /></label>
            <label className="space-y-1"><span className="label">Topics (comma-separated)</span><input className={field} value={lines.topics} onChange={(e) => setLines({ ...lines, topics: e.target.value })} /></label>
            <label className="space-y-1 md:col-span-2"><span className="label">Scenario (markdown, optional)</span><textarea className={cn(area, "h-24")} value={q.scenarioMd} onChange={(e) => set("scenarioMd", e.target.value)} /></label>
            <label className="space-y-1 md:col-span-2"><span className="label">Prompt (markdown)</span><textarea className={cn(area, "h-24")} value={q.promptMd} onChange={(e) => set("promptMd", e.target.value)} /></label>
            <label className="space-y-1"><span className="label">Options – one per line “a) text” (empty for open questions)</span><textarea className={cn(area, "h-24")} value={lines.options} onChange={(e) => setLines({ ...lines, options: e.target.value })} /></label>
            <label className="space-y-1"><span className="label">Correct option id</span><input className={field} value={q.correctOptionId ?? ""} onChange={(e) => set("correctOptionId", e.target.value || null)} /></label>
            <label className="space-y-1 md:col-span-2"><span className="label">Reference answer (markdown)</span><textarea className={cn(area, "h-40")} value={q.referenceAnswerMd} onChange={(e) => set("referenceAnswerMd", e.target.value)} /></label>
            <label className="space-y-1 md:col-span-2"><span className="label">Explanation / interview notes</span><textarea className={cn(area, "h-20")} value={q.explanationMd} onChange={(e) => set("explanationMd", e.target.value)} /></label>
            <label className="space-y-1 md:col-span-2"><span className="label">Rubric key points – “point | keyword, keyword”</span><textarea className={cn(area, "h-28")} value={lines.keyPoints} onChange={(e) => setLines({ ...lines, keyPoints: e.target.value })} /></label>
            <label className="space-y-1"><span className="label">Hints (one per line)</span><textarea className={cn(area, "h-20")} value={lines.hints} onChange={(e) => setLines({ ...lines, hints: e.target.value })} /></label>
            <div className="space-y-3">
              <label className="block space-y-1"><span className="label">Related lab slugs</span><input className={field} value={lines.related} onChange={(e) => setLines({ ...lines, related: e.target.value })} /></label>
              <label className="block space-y-1"><span className="label">Practical lab slug</span><input className={field} value={q.practicalLabSlug ?? ""} onChange={(e) => set("practicalLabSlug", e.target.value || null)} /></label>
            </div>
            <label className="space-y-1 md:col-span-2"><span className="label">Sources – “title | https://url | publisher”</span><textarea className={cn(area, "h-20")} value={lines.sources} onChange={(e) => setLines({ ...lines, sources: e.target.value })} /></label>
            <label className="space-y-1"><span className="label">Origin</span>
              <select className={field} value={q.origin} onChange={(e) => set("origin", e.target.value as FullQuestion["origin"])}>
                <option value="ORIGINAL">Original (written for this platform)</option>
                <option value="ADAPTED_FROM_SOURCE">Adapted from an external source</option>
                <option value="AI_DRAFT">AI draft</option>
              </select>
            </label>
            <label className="space-y-1"><span className="label">Review notes</span><input className={field} value={q.reviewNotes ?? ""} onChange={(e) => set("reviewNotes", e.target.value)} /></label>
            <label className="flex items-center gap-2 text-xs md:col-span-2">
              <input type="checkbox" checked={q.docsVerified} onChange={(e) => set("docsVerified", e.target.checked)} />
              I verified the technical content, commands and answer against official documentation.
            </label>
          </div>
        )}
        {error !== null && <div className="mt-3"><ErrorBox error={error} /></div>}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-border p-3">
        <Button size="sm" onClick={save} loading={busy === "save"}>Save</Button>
        {id && (
          <>
            {["DRAFT", "REJECTED", "ARCHIVED"].includes(q.status) && <Button size="sm" onClick={() => act("submit")} loading={busy === "submit"}>Submit for review</Button>}
            {["DRAFT", "IN_REVIEW"].includes(q.status) && <Button size="sm" onClick={() => act("approve")} loading={busy === "approve"}>Approve</Button>}
            <input type="datetime-local" className="input h-8 w-auto text-xs" value={publishAt} onChange={(e) => setPublishAt(e.target.value)} />
            <Button size="sm" onClick={() => act("schedule")} loading={busy === "schedule"} disabled={!publishAt}>Schedule</Button>
            <Button size="sm" variant="primary" onClick={() => act("publish")} loading={busy === "publish"}>Publish now</Button>
            {q.status !== "REJECTED" && <Button size="sm" variant="danger" onClick={() => act("reject")} loading={busy === "reject"}>Reject</Button>}
            {["PUBLISHED", "SCHEDULED"].includes(q.status) && <Button size="sm" variant="ghost" onClick={() => act("unpublish")} loading={busy === "unpublish"}>Unpublish</Button>}
          </>
        )}
      </div>
    </div>
  );
}

function ResearchPanel({ onDraft }: { onDraft(item: ResearchItem): void }) {
  const [status, setStatus] = useState("NEW");
  const { data: items, mutate } = useSWR<ResearchItem[]>(`/api/admin/content/research/items?status=${status}`);
  const { data: runs, mutate: refreshRuns } = useSWR<Run[]>("/api/admin/content/research/runs");
  const { data: sources, mutate: refreshSources } = useSWR<{ id: string; name: string; kind: string; url: string; domain: string; enabled: boolean; lastRunAt: string | null; _count: { items: number } }[]>("/api/admin/content/research/sources");
  const [running, setRunning] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  return (
    <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
      <Section
        title={<span className="inline-flex items-center gap-1.5"><Inbox className="h-3.5 w-3.5" /> Research inbox</span>}
        actions={<Tabs size="xs" value={status} onChange={setStatus} tabs={[{ id: "NEW", label: "New" }, { id: "DRAFTED", label: "Drafted" }, { id: "IGNORED", label: "Ignored" }]} />}
        bodyClassName="p-0"
      >
        {!items ? <ListSkeleton rows={4} className="p-4" rowClassName="h-12" /> : items.length === 0 ? <EmptyState title="Nothing here">Run the research job to collect new topics from official sources.</EmptyState> : (
          <ul className="divide-y divide-border">
            {items.map((i) => (
              <li key={i.id} className="px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <a href={i.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-medium hover:text-accent">{i.title} <ExternalLink className="h-3 w-3" /></a>
                    <div className="mt-0.5 text-2xs text-subtle">{i.source.name} · {i.source.domain}{i.publishedAt ? ` · ${new Date(i.publishedAt).toLocaleDateString()}` : ""}</div>
                    {i.excerpt && <p className="mt-1 line-clamp-2 text-2xs text-muted">{i.excerpt}</p>}
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Button size="xs" icon={<FilePlus className="h-3 w-3" />} onClick={() => onDraft(i)}>Draft</Button>
                    {i.status === "NEW" && <Button size="xs" variant="ghost" loading={pending === i.id} onClick={async () => { setPending(i.id); try { await patch(`/api/admin/content/research/items/${i.id}`, { status: "IGNORED" }); await mutate(); } finally { setPending(null); } }}>Ignore</Button>}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <div className="space-y-4">
        <Section
          title="Research runs"
          actions={
            <Button size="xs" icon={<Play className="h-3 w-3" />} loading={running} onClick={async () => {
              setRunning(true);
              setError(null);
              try { await post("/api/admin/content/research/run"); } catch (e) { setError(e); }
              setRunning(false);
              void refreshRuns(); void mutate(); void refreshSources();
            }}>Run now</Button>
          }
        >
          {error !== null && <div className="mb-2"><ErrorBox error={error} /></div>}
          <p className="mb-2 text-2xs text-subtle">Runs weekly. Reads only GitHub Releases APIs and RSS feeds of official sources, stores titles, links and short excerpts, and – if AI is configured – creates drafts for review. Nothing is published automatically.</p>
          {!runs && <ListSkeleton rows={3} rowClassName="h-10" />}
          <ul className="space-y-2">
            {(runs ?? []).slice(0, 6).map((r) => (
              <li key={r.id} className="rounded border border-border bg-bg p-2 text-2xs">
                <div className="flex justify-between"><span><Badge tone={r.status === "SUCCEEDED" ? "ok" : r.status === "FAILED" ? "danger" : "accent"}>{r.status.toLowerCase()}</Badge> <span className="ml-1 text-muted">{r.trigger} · {ago(r.startedAt)}</span></span><span className="text-muted">{r.itemsFound} items · {r.draftsCreated} drafts</span></div>
                <details className="mt-1"><summary className="cursor-pointer text-subtle">Log</summary><pre className="mt-1 whitespace-pre-wrap font-mono text-muted">{r.log}</pre></details>
              </li>
            ))}
          </ul>
        </Section>
        <Section title="Sources">
          {!sources && <ListSkeleton rows={5} rowClassName="h-4" />}
          <ul className="space-y-1.5">
            {(sources ?? []).map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-2 text-2xs">
                <span className="min-w-0 truncate"><span className="text-fg">{s.name}</span> <span className="text-subtle">· {s.kind} · {s._count.items} items</span></span>
                <label className="flex shrink-0 items-center gap-1"><input type="checkbox" checked={s.enabled} disabled={pending === s.id} onChange={async (e) => { setPending(s.id); try { await patch(`/api/admin/content/research/sources/${s.id}`, { enabled: e.target.checked }); await refreshSources(); } finally { setPending(null); } }} /> on</label>
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </div>
  );
}

export default function ContentReviewPage() {
  const { me } = useMe();
  const [tab, setTab] = useState<"review" | "approved" | "published" | "closed" | "research">("review");
  const statuses: Record<string, Status[]> = { review: ["DRAFT", "IN_REVIEW"], approved: ["APPROVED", "SCHEDULED"], published: ["PUBLISHED"], closed: ["REJECTED", "ARCHIVED"] };
  const { data, error, mutate } = useSWR<{ rows: Row[]; counts: Record<string, number> }>(tab !== "research" ? "/api/admin/content/questions" : null);
  const [editing, setEditing] = useState<{ id: string | null; seed?: Partial<FullQuestion> & { researchItemId?: string } } | null>(null);

  if (me.role !== "ADMIN") return <ErrorBox error={new Error("Administrator access required.")} />;
  const rows = (data?.rows ?? []).filter((r) => tab === "research" || statuses[tab].includes(r.status));
  const count = (k: string) => statuses[k].reduce((n, s) => n + (data?.counts[s] ?? 0), 0);

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Content review"
        description="Review, edit, approve, schedule and publish interview challenges. Releases require source references, a complete answer key, explicit verification against official documentation, and acknowledgement of possible duplicates."
        actions={
          <>
            <Button icon={<RefreshCw className="h-3.5 w-3.5" />} variant="ghost" onClick={() => void mutate()}>Refresh</Button>
            <Button variant="primary" icon={<FilePlus className="h-3.5 w-3.5" />} onClick={() => setEditing({ id: null })}>New challenge</Button>
          </>
        }
      />
      <Tabs
        className="mb-4"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "review", label: "Review queue", count: data ? count("review") : undefined },
          { id: "approved", label: "Approved & scheduled", count: data ? count("approved") : undefined },
          { id: "published", label: "Published", count: data ? count("published") : undefined },
          { id: "closed", label: "Rejected & archived", count: data ? count("closed") : undefined },
          { id: "research", label: "Research" },
        ]}
      />
      {tab === "research" ? (
        <ResearchPanel
          onDraft={(i) =>
            setEditing({
              id: null,
              seed: { title: i.title, origin: "ADAPTED_FROM_SOURCE", category: i.source.domain, sources: [{ title: i.title, url: i.url, publisher: i.source.name }], researchItemId: i.id },
            })
          }
        />
      ) : error ? (
        <ErrorBox error={error} />
      ) : !data ? (
        <ListSkeleton rows={6} className="card p-3" />
      ) : rows.length === 0 ? (
        <EmptyState title="Nothing in this list" />
      ) : (
        <div className="card overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-panel text-left text-2xs text-subtle">
              <tr>
                <th className="px-3 py-2 font-medium">Challenge</th>
                <th className="px-3 py-2 font-medium">Format</th>
                <th className="px-3 py-2 font-medium">Origin</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 font-medium">Week</th>
                <th className="px-3 py-2 font-medium">Checks</th>
                <th className="px-3 py-2 text-right font-medium">Attempts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((r) => (
                <tr key={r.id} className="cursor-pointer hover:bg-raised/40" onClick={() => setEditing({ id: r.id })}>
                  <td className="px-3 py-2"><div className="font-medium">{r.title}</div><div className="text-2xs text-subtle">{r.slug} · updated {ago(r.updatedAt)}</div></td>
                  <td className="px-3 py-2 text-muted">{FORMAT_LABEL[r.format]}</td>
                  <td className="px-3 py-2"><Badge tone={r.origin === "AI_DRAFT" ? "warn" : "neutral"}>{r.origin.replace(/_/g, " ").toLowerCase()}</Badge></td>
                  <td className="px-3 py-2"><Badge tone={statusTone(r.status) as never}>{titleCase(r.status)}</Badge></td>
                  <td className="px-3 py-2 font-mono text-2xs text-muted">{r.weekKey ?? "—"}</td>
                  <td className="px-3 py-2">
                    <span className="flex items-center gap-1.5">
                      {r.docsVerified ? <CheckCircle2 className="h-3.5 w-3.5 text-ok" /> : <span className="text-2xs text-subtle">unverified</span>}
                      {r.similarToId && (r.similarity ?? 0) >= 0.55 && <span title={`similarity ${r.similarity?.toFixed(2)}`}><AlertTriangle className="h-3.5 w-3.5 text-warn" /></span>}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-muted">{r._count.attempts}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editing && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={() => setEditing(null)}>
          <div className="h-full w-full max-w-3xl border-l border-border bg-panel shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <Editor id={editing.id} seed={editing.seed} onClose={() => setEditing(null)} onSaved={() => void mutate()} />
          </div>
        </div>
      )}
    </>
  );
}
