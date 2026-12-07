"use client";
import { useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { Flame, Trophy } from "lucide-react";
import type { Difficulty, LabSummary } from "@/lib/types";
import { titleCase } from "@/lib/format";
import { LabCard } from "@/components/LabList";
import { TrackTabs, useTrack } from "@/components/TrackFilter";
import { Badge, Button, ErrorBox, PageHeader, ProgressBar, Tabs, PageSkeleton } from "@/components/ui";

type Status = "all" | "open" | "solved";
const LEVELS: Difficulty[] = ["EASY", "MEDIUM", "HARD", "EXPERT"];

export default function ScenariosPage() {
  const { data: all, error } = useSWR<LabSummary[]>("/api/catalog/labs?kind=SCENARIO");
  const [status, setStatus] = useState<Status>("all");
  const [level, setLevel] = useState<Difficulty | "ALL">("ALL");
  const { tracks, track, setTrack } = useTrack(all);
  if (error) return <ErrorBox error={error} />;
  if (!all) return <PageSkeleton variant="grid" />;
  const data = all.filter((s) => s.domain.slug === track);

  const solved = data.filter((s) => s.progress.status === "COMPLETED").length;
  const gauntlet = data.find((s) => s.difficulty === "EXPERT");
  const list = data.filter(
    (s) => (level === "ALL" || s.difficulty === level) && (status === "all" || (status === "solved" ? s.progress.status === "COMPLETED" : s.progress.status !== "COMPLETED")),
  );

  return (
    <>
      <PageHeader
        eyebrow="Scenario Lab"
        title="Incident challenges"
        description="Real engineering incidents. Each starts from a broken environment: investigate with the terminal, fix the root cause, then validate. Solutions unlock only after you've tried."
        actions={
          <div className="w-48 text-right">
            <div className="text-2xs tabular-nums text-muted">
              {solved}/{data.length} resolved
            </div>
            <ProgressBar value={solved} max={data.length} tone={solved === data.length ? "ok" : "accent"} className="mt-1" />
          </div>
        }
      />

      <div className="mb-4">
        <TrackTabs tracks={tracks} value={track} onChange={setTrack} counts={Object.fromEntries(tracks.map((t) => [t.slug, all.filter((l) => l.domain.slug === t.slug).length]))} />
      </div>

      {gauntlet && (
        <div className="card mb-6 flex flex-wrap items-center gap-4 border-warn/40 bg-warn/5 p-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-md border border-warn/40 bg-warn/10 text-warn">
            {gauntlet.progress.status === "COMPLETED" ? <Trophy className="h-5 w-5" /> : <Flame className="h-5 w-5" />}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold">{gauntlet.title}</span>
              <Badge tone="danger">Expert</Badge>
              {gauntlet.progress.status === "COMPLETED" && <Badge tone="ok">Conquered · {gauntlet.progress.bestScore}</Badge>}
            </div>
            <p className="mt-1 text-xs text-muted">{gauntlet.problem}</p>
          </div>
          <Link href={`/challenges/${gauntlet.slug}`}>
            <Button variant="primary">{gauntlet.progress.status === "NOT_STARTED" ? "Take the challenge" : "Open"}</Button>
          </Link>
        </div>
      )}

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Tabs value={level} onChange={setLevel} tabs={[{ id: "ALL" as const, label: "All levels" }, ...LEVELS.map((l) => ({ id: l, label: titleCase(l), count: data.filter((s) => s.difficulty === l).length }))]} />
        <Tabs value={status} onChange={setStatus} tabs={[{ id: "all", label: "All" }, { id: "open", label: "Unsolved" }, { id: "solved", label: "Resolved" }]} />
      </div>

      {LEVELS.filter((l) => level === "ALL" || l === level).map((l) => {
        const group = list.filter((s) => s.difficulty === l);
        if (!group.length) return null;
        return (
          <div key={l} className="mb-6">
            <div className="label mb-2">{titleCase(l)}</div>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {group.map((s) => (
                <LabCard key={s.slug} lab={s} />
              ))}
            </div>
          </div>
        );
      })}
      {list.length === 0 && <div className="py-12 text-center text-xs text-muted">No challenges match these filters.</div>}
    </>
  );
}
