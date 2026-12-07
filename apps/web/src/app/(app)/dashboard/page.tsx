"use client";
import Link from "next/link";
import useSWR from "swr";
import { ArrowRight, CheckCircle2, CircleDashed, Flame, XCircle } from "lucide-react";
import type { Dashboard } from "@/lib/types";
import { ago, titleCase } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useMe } from "@/components/shell/AppShell";
import { Badge, Button, difficultyTone, EmptyState, ErrorBox, PageHeader, ProgressBar, Section, Stat, ListSkeleton, PageSkeleton } from "@/components/ui";

const labHref = (l: { slug: string; kind: string }) => (l.kind === "SCENARIO" ? `/challenges/${l.slug}` : l.kind === "PROJECT" ? `/projects/${l.slug}` : `/labs/${l.slug}`);

function Roadmap({ stages }: { stages: Dashboard["stages"] }) {
  return (
    <div className="grid grid-cols-4 gap-0">
      {stages.map((s, i) => {
        const pct = s.total ? Math.round((s.completed / s.total) * 100) : 0;
        const done = s.total > 0 && s.completed === s.total;
        return (
          <div key={s.stage} className="relative">
            <div className="flex items-center">
              <div className={cn("z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-2xs font-semibold", done ? "border-ok bg-ok/15 text-ok" : pct > 0 ? "border-accent bg-accent/15 text-accent" : "border-border bg-raised text-subtle")}>
                {done ? <CheckCircle2 className="h-3.5 w-3.5" /> : i + 1}
              </div>
              {i < stages.length - 1 && <div className={cn("h-px flex-1", done ? "bg-ok/50" : "bg-border")} />}
            </div>
            <div className="mt-2 pr-4">
              <div className="text-xs font-medium">{titleCase(s.stage)}</div>
              <div className="mt-0.5 text-2xs text-muted tabular-nums">
                {s.completed}/{s.total} exercises · {pct}%
              </div>
              <ProgressBar value={s.completed} max={s.total} tone={done ? "ok" : "accent"} className="mt-2" />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function StreakStrip({ days }: { days: string[] }) {
  const set = new Set(days);
  const cells = Array.from({ length: 28 }, (_, i) => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - (27 - i));
    const key = d.toISOString().slice(0, 10);
    return { key, active: set.has(key) };
  });
  return (
    <div className="flex gap-1" aria-label="Activity over the last 4 weeks">
      {cells.map((c) => (
        <div key={c.key} title={c.key} className={cn("h-3 flex-1 rounded-sm", c.active ? "bg-ok/70" : "bg-raised")} />
      ))}
    </div>
  );
}

function WeeklyCard() {
  const { data } = useSWR<{ weekKey: string; challenges: { slug: string; title: string; attempted: boolean }[] }>("/api/interview/weekly");
  if (!data)
    return (
      <Section title="Weekly interview challenges">
        <ListSkeleton rows={4} rowClassName="h-4" />
      </Section>
    );
  const done = data.challenges.filter((c) => c.attempted).length;
  return (
    <Section title={`Weekly interview challenges · ${data.weekKey}`} actions={<Link href="/interview-prep/weekly" className="text-2xs text-accent hover:underline">Open</Link>}>
      {data.challenges.length === 0 ? (
        <div className="text-xs text-muted">This week's set is being reviewed – check back soon.</div>
      ) : (
        <>
          <div className="flex justify-between text-2xs text-muted"><span>{done}/{data.challenges.length} done</span></div>
          <ProgressBar value={done} max={data.challenges.length} className="mt-1" tone={done === data.challenges.length ? "ok" : "accent"} />
          <ul className="mt-3 space-y-1">
            {data.challenges.slice(0, 4).map((c) => (
              <li key={c.slug} className="flex items-center gap-2 text-xs">
                {c.attempted ? <CheckCircle2 className="h-3.5 w-3.5 text-ok" /> : <CircleDashed className="h-3.5 w-3.5 text-subtle" />}
                <Link href={`/interview-prep/q/${c.slug}?mode=weekly`} className="truncate hover:text-accent">{c.title}</Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </Section>
  );
}

export default function OverviewPage() {
  const { me } = useMe();
  const { data, error, mutate } = useSWR<Dashboard>("/api/progress/dashboard");
  if (error) return <ErrorBox error={error} onRetry={() => mutate()} />;
  if (!data) return <PageSkeleton variant="dashboard" />;

  const overallPct = data.overall.total ? Math.round((data.overall.completed / data.overall.total) * 100) : 0;
  return (
    <>
      <PageHeader
        eyebrow="Overview"
        title={`Welcome back, ${me.displayName.split(" ")[0]}`}
        description="Your progress is measured by validated lab work – only real environment state counts."
        actions={
          data.recommended && (
            <Link href={labHref(data.recommended)}>
              <Button variant="primary" icon={<ArrowRight className="h-3.5 w-3.5" />}>
                Continue: {data.recommended.title}
              </Button>
            </Link>
          )
        }
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Overall progress" value={`${overallPct}%`} sub={`${data.overall.completed} of ${data.overall.total} exercises`} />
        <Stat label="Current level" value={data.currentLevel ? titleCase(data.currentLevel) : "—"} sub={data.nextLevel ? `Next: ${data.nextLevel.title} (${data.nextLevel.metCount}/${data.nextLevel.total})` : "All levels achieved"} />
        <Stat label="Lab hours" value={data.labHours} sub="Time in live environments" />
        <Stat label="Challenges solved" value={data.challengesCompleted} sub={`${data.projectsCompleted} projects shipped`} />
        <Stat
          label="Streak"
          value={
            <span className="inline-flex items-center gap-1.5">
              {data.streak.current}
              <Flame className={cn("h-4 w-4", data.streak.current ? "text-warn" : "text-subtle")} />
            </span>
          }
          sub={`Longest: ${data.streak.longest} days`}
        />
        <Stat label="Modules complete" value={`${data.modules.filter((m) => m.completed).length}/${data.modules.length}`} sub={data.tracks.map((t) => `${t.name} ${t.modulesCompleted}/${t.modules}`).join(" · ")} />
      </div>

      {data.tracks.length > 0 && (
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {data.tracks.map((t) => (
            <Link key={t.slug} href={t.pathSlug ? `/learning/${t.pathSlug}` : "/learning"} className="card block p-4 transition-colors hover:border-subtle/60">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">{t.pathTitle ?? t.name}</span>
                <Badge tone={t.currentLevel ? "ok" : "neutral"}>{t.currentLevel ? `${t.name} ${titleCase(t.currentLevel)}` : "Not yet certified"}</Badge>
              </div>
              <div className="mt-3 flex justify-between text-2xs text-muted">
                <span>{t.modulesCompleted}/{t.modules} levels complete</span>
                <span className="tabular-nums">{t.completed}/{t.total} exercises</span>
              </div>
              <ProgressBar value={t.completed} max={Math.max(1, t.total)} className="mt-1.5" />
              {t.nextLevel && <div className="mt-2 text-2xs text-subtle">Next: {t.nextLevel.title} ({t.nextLevel.metCount}/{t.nextLevel.total} requirements)</div>}
            </Link>
          ))}
        </div>
      )}

      <Section title="Learning roadmap (all tracks)" className="mt-4" actions={<Link href="/learning" className="text-2xs text-accent hover:underline">All paths</Link>}>
        <Roadmap stages={data.stages} />
      </Section>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Section title="Recommended next exercise" className="lg:col-span-1">
          {data.recommended ? (
            <div>
              <div className="text-sm font-medium">{data.recommended.title}</div>
              <div className="mt-1 text-2xs text-muted">{data.recommended.module}</div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <Badge tone={difficultyTone(data.recommended.difficulty)}>{titleCase(data.recommended.difficulty)}</Badge>
                <Badge>{data.recommended.estimatedMinutes} min</Badge>
                <Badge>Hands-on lab</Badge>
              </div>
              <Link href={labHref(data.recommended)}>
                <Button variant="primary" className="mt-4 w-full">
                  Launch lab
                </Button>
              </Link>
            </div>
          ) : (
            <EmptyState title="Everything is complete">You have finished every available exercise.</EmptyState>
          )}
        </Section>

        <Section title="Skill proficiency" className="lg:col-span-2">
          {data.proficiency.length === 0 ? (
            <EmptyState title="No skills measured yet">Complete labs to build proficiency.</EmptyState>
          ) : (
            <div className="grid gap-x-6 gap-y-2.5 sm:grid-cols-2">
              {data.proficiency.slice(0, 12).map((s) => (
                <div key={s.slug}>
                  <div className="flex items-baseline justify-between text-xs">
                    <span>
                      {s.name}
                      {data.tracks.length > 1 && <span className="ml-1.5 text-2xs text-subtle">{data.tracks.find((t) => t.slug === s.domain)?.name}</span>}
                    </span>
                    <span className="tabular-nums text-2xs text-muted">{s.percent}%</span>
                  </div>
                  <ProgressBar value={s.points} max={s.max} className="mt-1" />
                </div>
              ))}
            </div>
          )}
        </Section>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Section title="Modules" className="lg:col-span-2" bodyClassName="p-0">
          <ul className="divide-y divide-border">
            {data.modules.map((m) => (
              <li key={m.id} className="flex items-center gap-4 px-4 py-2.5">
                <span className="w-6 font-mono text-2xs text-subtle">L{m.levelNumber}</span>
                <Link href={`/learning/${m.path.slug}#${m.slug}`} className="min-w-0 flex-1 truncate text-xs hover:text-accent">
                  {m.title}
                  {data.tracks.length > 1 && <span className="ml-2 text-2xs text-subtle">{m.domain.name}</span>}
                </Link>
                <span className="w-16 text-right text-2xs tabular-nums text-muted">
                  {m.completedLabs}/{m.totalLabs} labs
                </span>
                <ProgressBar value={m.completedLabs} max={m.totalLabs} tone={m.completed ? "ok" : "accent"} className="w-28" />
                {m.completed ? <CheckCircle2 className="h-4 w-4 text-ok" /> : <CircleDashed className="h-4 w-4 text-subtle" />}
              </li>
            ))}
          </ul>
        </Section>

        <div className="space-y-4">
          <Section title="Recent lab activity" bodyClassName="p-0">
            {data.recentActivity.length === 0 ? (
              <EmptyState title="No validations yet">Launch a lab and run validation to see results here.</EmptyState>
            ) : (
              <ul className="divide-y divide-border">
                {data.recentActivity.map((r) => (
                  <li key={r.id} className="flex items-center gap-2.5 px-4 py-2">
                    {r.passed ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-ok" /> : <XCircle className="h-3.5 w-3.5 shrink-0 text-danger" />}
                    <Link href={labHref(r.lab)} className="min-w-0 flex-1 truncate text-xs hover:text-accent">
                      {r.lab.title}
                    </Link>
                    <span className="font-mono text-2xs text-muted">{r.score}</span>
                    <span className="w-14 text-right text-2xs text-subtle">{ago(r.at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <WeeklyCard />
          <Section title="Activity · last 4 weeks">
            <StreakStrip days={data.streak.activeDays} />
          </Section>
          <Section title="Achievements" actions={<Link href="/achievements" className="text-2xs text-accent hover:underline">All</Link>}>
            {data.achievements.length === 0 ? (
              <div className="text-xs text-muted">Milestones appear here as you complete validated work.</div>
            ) : (
              <ul className="space-y-1.5">
                {data.achievements.slice(0, 5).map((a) => (
                  <li key={a.slug} className="flex items-center justify-between text-xs">
                    <span>{a.title}</span>
                    <span className="text-2xs text-subtle">{ago(a.earnedAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      </div>
    </>
  );
}
