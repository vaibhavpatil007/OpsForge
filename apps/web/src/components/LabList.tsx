"use client";
import Link from "next/link";
import { CheckCircle2, CircleDot, Clock, Server } from "lucide-react";
import type { LabSummary } from "@/lib/types";
import { titleCase } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Badge, difficultyTone } from "./ui";

export const hrefFor = (l: { slug: string; kind: string }) => (l.kind === "SCENARIO" ? `/challenges/${l.slug}` : l.kind === "PROJECT" ? `/projects/${l.slug}` : `/labs/${l.slug}`);

export function LabCard({ lab, showModule }: { lab: LabSummary; showModule?: boolean }) {
  const s = lab.progress.status;
  return (
    <Link href={hrefFor(lab)} className={cn("card group flex flex-col p-4 transition-colors hover:border-subtle/60", s === "COMPLETED" && "border-ok/25")}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          {showModule && lab.module && <div className="mb-0.5 font-mono text-2xs text-subtle">L{lab.module.levelNumber} · {lab.module.title}</div>}
          <div className="text-sm font-medium leading-snug group-hover:text-accent">{lab.title}</div>
        </div>
        {s === "COMPLETED" ? <CheckCircle2 className="h-4 w-4 shrink-0 text-ok" /> : s === "IN_PROGRESS" ? <CircleDot className="h-4 w-4 shrink-0 text-accent" /> : null}
      </div>
      <p className="mt-1.5 line-clamp-2 flex-1 text-xs text-muted">{lab.problem ?? lab.project?.summary ?? lab.objective}</p>
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <Badge tone={difficultyTone(lab.difficulty)}>{titleCase(lab.difficulty)}</Badge>
        <Badge>
          <Clock className="h-2.5 w-2.5" /> {lab.timeLimitMinutes ?? lab.estimatedMinutes} min
        </Badge>
        <Badge>{lab.tasks} tasks</Badge>
        {lab.tier === "vm" && (
          <Badge tone="warn">
            <Server className="h-2.5 w-2.5" /> heavy
          </Badge>
        )}
        {s !== "NOT_STARTED" && <span className="ml-auto font-mono text-2xs text-muted">best {lab.progress.bestScore}</span>}
      </div>
    </Link>
  );
}
