"use client";
import { useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { CalendarClock, CheckCircle2, FlaskConical } from "lucide-react";
import type { InterviewQuestion } from "@/lib/types";
import { FORMAT_LABEL } from "@/lib/interview";
import { titleCase } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Badge, difficultyTone, EmptyState, ErrorBox, PageHeader, ProgressBar, PageSkeleton } from "@/components/ui";

interface Weekly {
  weekKey: string;
  currentWeekKey: string;
  weeks: { weekKey: string; count: number }[];
  upcomingCount: number;
  challenges: (InterviewQuestion & { attempted: boolean; bestScore: number | null })[];
}

export default function WeeklyPage() {
  const [week, setWeek] = useState<string | null>(null);
  const { data, error } = useSWR<Weekly>(`/api/interview/weekly${week ? `?week=${week}` : ""}`);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <PageSkeleton variant="list" />;
  const done = data.challenges.filter((c) => c.attempted).length;
  const isCurrent = data.weekKey === data.currentWeekKey;

  return (
    <>
      <PageHeader
        eyebrow="Weekly Interview Challenges"
        title={isCurrent ? "This week's challenges" : `Challenges · ${data.weekKey}`}
        description="A fresh set every week across troubleshooting, debugging, command-line, security, architecture and incident formats. Each is reviewed against official documentation before publication. Attempt first – the full solution unlocks after you answer."
        actions={
          <div className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-subtle" />
            <select className="input h-8 w-auto py-0 text-xs" value={data.weekKey} onChange={(e) => setWeek(e.target.value)}>
              {!data.weeks.some((w) => w.weekKey === data.currentWeekKey) && <option value={data.currentWeekKey}>{data.currentWeekKey} (this week)</option>}
              {data.weeks.map((w) => (
                <option key={w.weekKey} value={w.weekKey}>
                  {w.weekKey}{w.weekKey === data.currentWeekKey ? " (this week)" : ""} · {w.count}
                </option>
              ))}
            </select>
          </div>
        }
      />
      <div className="card mb-5 flex flex-wrap items-center gap-4 p-4">
        <div className="flex-1">
          <div className="text-xs font-medium">{done}/{data.challenges.length} completed{isCurrent ? " this week" : ""}</div>
          <ProgressBar value={done} max={data.challenges.length || 1} tone={done === data.challenges.length && done > 0 ? "ok" : "accent"} className="mt-1.5" />
        </div>
        {isCurrent && data.upcomingCount > 0 && <span className="text-2xs text-muted">{data.upcomingCount} more challenge{data.upcomingCount > 1 ? "s" : ""} scheduled for upcoming weeks</span>}
      </div>
      {data.challenges.length === 0 ? (
        <EmptyState icon={<CalendarClock className="h-6 w-6" />} title="No challenges published for this week yet">New challenges appear here as soon as they pass review. Browse earlier weeks in the meantime.</EmptyState>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {data.challenges.map((c) => (
            <Link key={c.slug} href={`/interview-prep/q/${c.slug}?mode=weekly`} className={cn("card flex flex-col p-4 transition-colors hover:border-subtle/60", c.attempted && "border-ok/25")}>
              <div className="flex items-start justify-between gap-2">
                <div className="text-sm font-medium">{c.title}</div>
                {c.attempted && <CheckCircle2 className="h-4 w-4 shrink-0 text-ok" />}
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                <Badge tone="accent">{FORMAT_LABEL[c.format]}</Badge>
                <Badge tone={difficultyTone(c.difficulty)}>{titleCase(c.difficulty)}</Badge>
                <Badge>{c.category}</Badge>
                <Badge>~{c.timeMinutes} min</Badge>
              </div>
              <div className="mt-3 flex items-center justify-between text-2xs text-muted">
                <span>{c.topics.join(" · ")}</span>
                {c.practicalLabSlug && (
                  <span className="inline-flex items-center gap-1 text-accent">
                    <FlaskConical className="h-3 w-3" /> hands-on lab
                  </span>
                )}
                {c.bestScore !== null && <span className="font-mono">best {c.bestScore}</span>}
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
