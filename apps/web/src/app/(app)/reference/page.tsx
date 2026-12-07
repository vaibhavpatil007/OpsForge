"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { Bookmark, BookmarkCheck, Check, Copy, TerminalSquare } from "lucide-react";
import { del, post } from "@/lib/api";
import type { CommandRef, Session } from "@/lib/types";
import { useUi } from "@/lib/store";
import { titleCase } from "@/lib/format";
import { cn } from "@/lib/cn";
import { ErrorBox, PageHeader, Tabs, PageSkeleton } from "@/components/ui";
import { TrackTabs, useTrack } from "@/components/TrackFilter";

/** Category tab label: "k8s-workloads" → "Workloads". */
const catLabel = (c: string) => titleCase(c.replace(/^k8s-/, ""));
const labHref = (s: Session) => (s.lab?.kind === "SCENARIO" ? `/challenges/${s.lab.slug}` : s.lab?.kind === "PROJECT" ? `/projects/${s.lab.slug}` : `/labs/${s.lab?.slug}`);

function CommandCard({ c, onBookmark, activeSession }: { c: CommandRef; onBookmark(): void; activeSession: Session | null }) {
  const [copied, setCopied] = useState<string | null>(null);
  const paste = useUi((s) => s.pasteToTerminal);
  const router = useRouter();
  const copy = (t: string) => {
    void navigator.clipboard.writeText(t);
    setCopied(t);
    setTimeout(() => setCopied(null), 1200);
  };
  const sendToLab = (t: string) => {
    if (!activeSession) return;
    paste(t);
    router.push(labHref(activeSession));
  };
  return (
    <article className="card p-4" id={c.slug}>
      <header className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-mono text-sm font-semibold">{c.command}</h3>
          <p className="mt-1 text-xs text-muted">{c.description}</p>
        </div>
        <button onClick={onBookmark} className={cn("rounded p-1 hover:bg-raised", c.bookmarked ? "text-accent" : "text-subtle")} aria-label={c.bookmarked ? "Remove bookmark" : "Bookmark"}>
          {c.bookmarked ? <BookmarkCheck className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
        </button>
      </header>
      <div className="mt-3 rounded-md border border-border bg-bg px-3 py-2 font-mono text-2xs text-fg">{c.syntax}</div>
      {c.parameters.length > 0 && (
        <dl className="mt-3 grid grid-cols-[minmax(110px,auto)_1fr] gap-x-3 gap-y-1 text-2xs">
          {c.parameters.map((p) => (
            <div key={p.flag} className="contents">
              <dt className="font-mono text-accent">{p.flag}</dt>
              <dd className="text-muted">{p.description}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="mt-3 space-y-1.5">
        {c.examples.map((e) => (
          <div key={e.command} className="group flex items-center gap-2 rounded-md border border-border bg-bg px-2.5 py-1.5">
            <code className="min-w-0 flex-1 truncate font-mono text-2xs" title={e.command}>{e.command}</code>
            <span className="hidden shrink-0 text-2xs text-subtle md:inline">{e.description}</span>
            <button onClick={() => copy(e.command)} className="rounded p-1 text-subtle hover:bg-raised hover:text-fg" title="Copy command">
              {copied === e.command ? <Check className="h-3 w-3 text-ok" /> : <Copy className="h-3 w-3" />}
            </button>
            <button
              onClick={() => sendToLab(e.command)}
              disabled={!activeSession}
              className="rounded p-1 text-subtle hover:bg-raised hover:text-fg disabled:cursor-not-allowed disabled:opacity-30"
              title={activeSession ? `Paste into the terminal of "${activeSession.lab?.title}" (you press Enter to run)` : "Start a lab to use this"}
            >
              <TerminalSquare className="h-3 w-3" />
            </button>
          </div>
        ))}
      </div>
      {c.expectedOutput && (
        <details className="mt-3">
          <summary className="cursor-pointer text-2xs text-muted hover:text-fg">Expected output</summary>
          <pre className="mt-1.5 overflow-x-auto rounded-md border border-border bg-bg px-3 py-2 font-mono text-2xs text-muted">{c.expectedOutput}</pre>
        </details>
      )}
      {c.relatedLabs.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1 text-2xs">
          <span className="text-subtle">Practice:</span>
          {c.relatedLabs.map((s) => (
            <Link key={s} href={s.startsWith("scenario-") ? `/challenges/${s}` : s.startsWith("project-") ? `/projects/${s}` : `/labs/${s}`} className="rounded bg-raised px-1.5 py-0.5 text-muted hover:text-accent">
              {s}
            </Link>
          ))}
        </div>
      )}
    </article>
  );
}

export default function ReferencePage() {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string>("all");
  useEffect(() => {
    const p = new URLSearchParams(window.location.search).get("q");
    if (p) setQ(p);
  }, []);
  const { data, error, mutate } = useSWR<CommandRef[]>(`/api/catalog/commands`);
  const { tracks, track, setTrack, name } = useTrack(data);
  const { data: active } = useSWR<Session[]>("/api/sessions/active");
  const running = (active ?? []).find((s) => s.status === "RUNNING") ?? null;

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (data ?? []).filter(
      (c) =>
        (cat === "bookmarked" || c.domain.slug === track) &&
        (cat === "all" || (cat === "bookmarked" ? c.bookmarked : c.category === cat)) &&
        (!needle || c.command.toLowerCase().includes(needle) || c.description.toLowerCase().includes(needle) || c.syntax.toLowerCase().includes(needle)),
    );
  }, [data, q, cat, track]);

  if (error) return <ErrorBox error={error} />;
  if (!data) return <PageSkeleton variant="list" />;

  const toggle = async (c: CommandRef) => {
    await (c.bookmarked ? del(`/api/catalog/commands/${c.slug}/bookmark`) : post(`/api/catalog/commands/${c.slug}/bookmark`));
    void mutate();
  };

  return (
    <>
      <PageHeader
        eyebrow="Command Reference"
        title={`${name || "Command"} reference`}
        description={running ? `Terminal button pastes into your running lab "${running.lab?.title}" – you still press Enter.` : "Copy commands, or start a lab to paste them straight into its terminal."}
      />
      <div className="mb-3">
        <TrackTabs tracks={tracks} value={track} onChange={(t) => { setTrack(t); setCat("all"); }} />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input className="input h-8 max-w-xs text-xs" placeholder="Filter commands…" value={q} onChange={(e) => setQ(e.target.value)} />
        <Tabs
          size="xs"
          value={cat}
          onChange={setCat}
          tabs={[{ id: "all", label: "All" }, { id: "bookmarked", label: "Bookmarked", count: data.filter((c) => c.bookmarked).length }, ...[...new Set(data.filter((c) => c.domain.slug === track).map((c) => c.category))].map((c) => ({ id: c, label: catLabel(c) }))]}
        />
      </div>
      <div className="grid gap-3 xl:grid-cols-2">
        {list.map((c) => (
          <CommandCard key={c.id} c={c} onBookmark={() => void toggle(c)} activeSession={running} />
        ))}
      </div>
      {list.length === 0 && <div className="py-12 text-center text-xs text-muted">No commands match.</div>}
    </>
  );
}
