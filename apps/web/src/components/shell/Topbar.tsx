"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { Bell, Command, FlaskConical, LogOut, Search, Settings, User } from "lucide-react";
import { post } from "@/lib/api";
import type { Dashboard, Session } from "@/lib/types";
import { duration, titleCase, ago } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useMe } from "./AppShell";
import { Spinner, StatusDot } from "../ui";

interface SearchResult {
  labs: { slug: string; title: string; kind: string }[];
  lessons: { slug: string; title: string }[];
  commands: { slug: string; command: string }[];
  modules: { slug: string; title: string; path: { slug: string } }[];
}

const labHref = (l: { slug: string; kind?: string }) => (l.kind === "SCENARIO" ? `/challenges/${l.slug}` : l.kind === "PROJECT" ? `/projects/${l.slug}` : `/labs/${l.slug}`);

function GlobalSearch() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const { data } = useSWR<SearchResult>(q.trim().length >= 2 ? `/api/catalog/search?q=${encodeURIComponent(q.trim())}` : null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        ref.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const go = (href: string) => {
    setOpen(false);
    setQ("");
    router.push(href);
  };
  const items = data
    ? [
        ...data.labs.map((l) => ({ group: titleCase(l.kind), label: l.title, href: labHref(l) })),
        ...data.modules.map((m) => ({ group: "Module", label: m.title, href: `/learning/${m.path.slug}#${m.slug}` })),
        ...data.lessons.map((l) => ({ group: "Lesson", label: l.title, href: `/lessons/${l.slug}` })),
        ...data.commands.map((c) => ({ group: "Command", label: c.command, href: `/reference?q=${encodeURIComponent(c.command)}` })),
      ]
    : [];

  return (
    <div className="relative w-full max-w-md">
      <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-subtle" />
      <input
        ref={ref}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => e.key === "Enter" && items[0] && go(items[0].href)}
        placeholder="Search labs, lessons, commands…"
        className="input h-8 pl-8 pr-12 text-xs"
      />
      <span className="kbd pointer-events-none absolute right-2 top-1.5 flex items-center gap-0.5">
        <Command className="h-2.5 w-2.5" />K
      </span>
      {open && q.trim().length >= 2 && (
        <div className="absolute left-0 right-0 top-10 z-50 max-h-96 overflow-y-auto rounded-md border border-border bg-panel p-1 shadow-xl">
          {items.length === 0 ? (
            <div className="flex items-center justify-center gap-2 px-3 py-4 text-xs text-muted">{data ? "No results" : <><Spinner className="h-3.5 w-3.5" /> Searching…</>}</div>
          ) : (
            items.map((it, i) => (
              <button key={i} onMouseDown={() => go(it.href)} className="flex w-full items-center justify-between gap-3 rounded px-2.5 py-1.5 text-left text-xs hover:bg-raised">
                <span className="truncate">{it.label}</span>
                <span className="shrink-0 text-2xs text-subtle">{it.group}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

function LabStatus() {
  const { data } = useSWR<Session[]>("/api/sessions/active", { refreshInterval: 15_000 });
  const s = data?.[0];
  if (!s) {
    return (
      <div className="flex h-8 items-center gap-2 rounded-md border border-border px-2.5 text-xs text-muted">
        <StatusDot tone="neutral" /> No active lab
      </div>
    );
  }
  const tone = s.status === "RUNNING" ? "ok" : s.status === "STOPPED" ? "warn" : "accent";
  return (
    <Link href={s.lab ? labHref(s.lab) : "/labs"} className="flex h-8 items-center gap-2 rounded-md border border-border px-2.5 text-xs hover:bg-raised" title={s.statusMessage ?? undefined}>
      <StatusDot tone={tone} pulse={s.status === "PROVISIONING" || s.status === "STARTING"} />
      <span className="max-w-[160px] truncate">{s.lab?.title ?? "Lab"}</span>
      <span className="font-mono text-2xs text-subtle">{s.status === "RUNNING" ? duration(s.remainingSec) : titleCase(s.status)}</span>
    </Link>
  );
}

function Notifications() {
  const [open, setOpen] = useState(false);
  const { data: dash } = useSWR<Dashboard>("/api/progress/dashboard");
  const { data: sessions } = useSWR<Session[]>("/api/sessions/active", { refreshInterval: 15_000 });
  const items: { title: string; body: string; at?: string; href?: string }[] = [];
  for (const s of sessions ?? []) {
    if (s.status === "RUNNING" && s.remainingSec < 600) items.push({ title: "Lab session ending soon", body: `${s.lab?.title} – ${duration(s.remainingSec)} left`, href: s.lab ? labHref(s.lab) : undefined });
    if (s.status === "STOPPED") items.push({ title: "Lab environment stopped", body: s.statusMessage ?? "Resume it to continue.", href: s.lab ? labHref(s.lab) : undefined });
  }
  const weekAgo = Date.now() - 7 * 86400_000;
  for (const a of dash?.achievements ?? []) if (new Date(a.earnedAt).getTime() > weekAgo) items.push({ title: `Achievement: ${a.title}`, body: a.description, at: a.earnedAt, href: "/achievements" });

  return (
    <div className="relative">
      <button onClick={() => setOpen((o) => !o)} onBlur={() => setTimeout(() => setOpen(false), 150)} className="relative flex h-8 w-8 items-center justify-center rounded-md text-muted hover:bg-raised hover:text-fg" aria-label="Notifications">
        <Bell className="h-4 w-4" />
        {items.length > 0 && <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-accent" />}
      </button>
      {open && (
        <div className="absolute right-0 top-10 z-50 w-80 rounded-md border border-border bg-panel p-1 shadow-xl">
          <div className="label px-2.5 py-2">Notifications</div>
          {items.length === 0 ? (
            <div className="px-3 pb-4 pt-1 text-xs text-muted">You're all caught up.</div>
          ) : (
            items.map((n, i) => (
              <Link key={i} href={n.href ?? "#"} className="block rounded px-2.5 py-2 hover:bg-raised">
                <div className="text-xs font-medium">{n.title}</div>
                <div className="mt-0.5 text-2xs text-muted">
                  {n.body}
                  {n.at && <> · {ago(n.at)}</>}
                </div>
              </Link>
            ))
          )}
        </div>
      )}
    </div>
  );
}

function UserMenu() {
  const { me } = useMe();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const initials = me.displayName
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return (
    <div className="relative">
      <button onClick={() => setOpen((o) => !o)} onBlur={() => setTimeout(() => setOpen(false), 150)} className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-raised text-2xs font-semibold" aria-label="Account">
        {initials || <User className="h-4 w-4" />}
      </button>
      {open && (
        <div className="absolute right-0 top-10 z-50 w-56 rounded-md border border-border bg-panel p-1 shadow-xl">
          <div className="border-b border-border px-2.5 py-2">
            <div className="truncate text-xs font-medium">{me.displayName}</div>
            <div className="truncate text-2xs text-muted">{me.email}</div>
          </div>
          <Link href="/settings" className="mt-1 flex items-center gap-2 rounded px-2.5 py-1.5 text-xs hover:bg-raised">
            <Settings className="h-3.5 w-3.5" /> Settings
          </Link>
          <Link href="/labs" className="flex items-center gap-2 rounded px-2.5 py-1.5 text-xs hover:bg-raised">
            <FlaskConical className="h-3.5 w-3.5" /> My labs
          </Link>
          <button
            onMouseDown={async () => {
              await post("/api/auth/logout");
              router.replace("/login");
            }}
            className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-xs text-danger hover:bg-raised"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}

export function Topbar() {
  const { data: dash } = useSWR<Dashboard>("/api/progress/dashboard");
  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-border bg-panel px-4">
      <GlobalSearch />
      <div className="ml-auto flex items-center gap-2">
        <Link href="/assessments" className={cn("hidden h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs md:flex hover:bg-raised")} title="Current competency level">
          <span className="text-subtle">Level</span>
          <span className="font-medium">{(() => {
            const best = dash?.tracks?.find((t) => t.currentLevel);
            return best ? `${best.name} ${titleCase(best.currentLevel!)}` : "Getting started";
          })()}</span>
        </Link>
        <LabStatus />
        <Notifications />
        <UserMenu />
      </div>
    </header>
  );
}
