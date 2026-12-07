"use client";
import Link from "next/link";
import useSWR from "swr";
import { BookOpen, CheckCircle2, CircleDashed, CircleDot, FlaskConical } from "lucide-react";
import { titleCase } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { Difficulty, ProgressStatus, Stage } from "@/lib/types";
import { Badge, difficultyTone, ErrorBox, PageHeader, ProgressBar, PageSkeleton } from "@/components/ui";

interface PathDetail {
  slug: string;
  title: string;
  description: string;
  domain: { slug: string; name: string };
  modules: {
    slug: string;
    title: string;
    summary: string;
    stage: Stage;
    levelNumber: number;
    topics: string[];
    lessons: { slug: string; title: string; estimatedMinutes: number; completed: boolean }[];
    labs: { slug: string; title: string; difficulty: Difficulty; estimatedMinutes: number; status: ProgressStatus; bestScore: number }[];
  }[];
}

const StatusIcon = ({ s }: { s: ProgressStatus }) =>
  s === "COMPLETED" ? <CheckCircle2 className="h-3.5 w-3.5 text-ok" /> : s === "IN_PROGRESS" ? <CircleDot className="h-3.5 w-3.5 text-accent" /> : <CircleDashed className="h-3.5 w-3.5 text-subtle" />;

export default function PathPage({ params }: { params: { slug: string } }) {
  const { data, error } = useSWR<PathDetail>(`/api/catalog/paths/${params.slug}`);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <PageSkeleton variant="list" />;
  const stages: Stage[] = ["BEGINNER", "INTERMEDIATE", "ADVANCED", "EXPERT"];

  return (
    <>
      <PageHeader eyebrow={`${data.domain.name} · Learning path`} title={data.title} description={data.description} />
      {stages.map((stage) => {
        const mods = data.modules.filter((m) => m.stage === stage);
        if (!mods.length) return null;
        return (
          <div key={stage} className="mb-8">
            <div className="label mb-3">{titleCase(stage)}</div>
            <div className="space-y-3">
              {mods.map((m) => {
                const done = m.labs.filter((l) => l.status === "COMPLETED").length;
                return (
                  <section key={m.slug} id={m.slug} className="card scroll-mt-6">
                    <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 py-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-2xs text-subtle">LEVEL {m.levelNumber}</span>
                          <h2 className="text-sm font-semibold">{m.title}</h2>
                        </div>
                        <p className="mt-1 text-xs text-muted">{m.summary}</p>
                      </div>
                      <div className="w-40 text-right">
                        <div className="text-2xs tabular-nums text-muted">
                          {done}/{m.labs.length} labs complete
                        </div>
                        <ProgressBar value={done} max={m.labs.length} tone={done === m.labs.length && done > 0 ? "ok" : "accent"} className="mt-1.5" />
                      </div>
                    </header>
                    <div className="grid gap-0 md:grid-cols-[1fr_1.4fr]">
                      <div className="border-b border-border p-4 md:border-b-0 md:border-r">
                        <div className="label mb-2 flex items-center gap-1.5">
                          <BookOpen className="h-3 w-3" /> Concepts · {m.lessons.reduce((s, l) => s + l.estimatedMinutes, 0)} min
                        </div>
                        <ul className="space-y-1">
                          {m.lessons.map((l) => (
                            <li key={l.slug}>
                              <Link href={`/lessons/${l.slug}`} className="flex items-center gap-2 rounded px-1.5 py-1 text-xs hover:bg-raised">
                                {l.completed ? <CheckCircle2 className="h-3.5 w-3.5 text-ok" /> : <CircleDashed className="h-3.5 w-3.5 text-subtle" />}
                                <span className="flex-1 truncate">{l.title}</span>
                                <span className="text-2xs text-subtle">{l.estimatedMinutes}m</span>
                              </Link>
                            </li>
                          ))}
                        </ul>
                        <div className="mt-3 flex flex-wrap gap-1">
                          {m.topics.map((t) => (
                            <span key={t} className="rounded bg-raised px-1.5 py-0.5 text-2xs text-muted">
                              {t}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className="p-4">
                        <div className="label mb-2 flex items-center gap-1.5">
                          <FlaskConical className="h-3 w-3" /> Practical labs
                        </div>
                        <ul className="space-y-1">
                          {m.labs.map((l) => (
                            <li key={l.slug}>
                              <Link href={`/labs/${l.slug}`} className={cn("flex items-center gap-2 rounded px-1.5 py-1.5 text-xs hover:bg-raised")}>
                                <StatusIcon s={l.status} />
                                <span className="flex-1 truncate">{l.title}</span>
                                {l.status !== "NOT_STARTED" && <span className="font-mono text-2xs text-muted">{l.bestScore}</span>}
                                <Badge tone={difficultyTone(l.difficulty)}>{titleCase(l.difficulty)}</Badge>
                                <span className="w-10 text-right text-2xs text-subtle">{l.estimatedMinutes}m</span>
                              </Link>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </section>
                );
              })}
            </div>
          </div>
        );
      })}
    </>
  );
}
