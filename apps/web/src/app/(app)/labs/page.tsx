"use client";
import { useState } from "react";
import useSWR from "swr";
import type { LabSummary, Stage } from "@/lib/types";
import { titleCase } from "@/lib/format";
import { LabCard } from "@/components/LabList";
import { TrackTabs, useTrack } from "@/components/TrackFilter";
import { ErrorBox, PageHeader, ProgressBar, Tabs, PageSkeleton } from "@/components/ui";

type Filter = "all" | "todo" | "done";

export default function LabsPage() {
  const { data, error } = useSWR<LabSummary[]>("/api/catalog/labs?kind=LAB");
  const [stage, setStage] = useState<Stage | "ALL">("ALL");
  const [filter, setFilter] = useState<Filter>("all");
  const { tracks, track, setTrack, name } = useTrack(data);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <PageSkeleton variant="grid" />;

  const inTrack = data.filter((l) => l.domain.slug === track);
  const labs = inTrack.filter((l) => (stage === "ALL" || l.stage === stage) && (filter === "all" || (filter === "done" ? l.progress.status === "COMPLETED" : l.progress.status !== "COMPLETED")));
  const modules = [...new Map(labs.filter((l) => l.module).map((l) => [l.module!.slug, l.module!])).values()].sort((a, b) => a.levelNumber - b.levelNumber);
  const done = inTrack.filter((l) => l.progress.status === "COMPLETED").length;

  return (
    <>
      <PageHeader
        eyebrow={`${name || "Hands-on"} Labs`}
        title="Hands-on labs"
        description={
          track === "kubernetes"
            ? "Every lab gives you a private Kubernetes cluster where you are cluster-admin, and is validated against the cluster's live state."
            : "Every lab runs in your own isolated environment with a real Docker Engine and is validated against the state you actually build."
        }
        actions={
          <div className="w-48 text-right">
            <div className="text-2xs tabular-nums text-muted">
              {done}/{inTrack.length} completed
            </div>
            <ProgressBar value={done} max={inTrack.length} className="mt-1" />
          </div>
        }
      />
      <div className="mb-3">
        <TrackTabs tracks={tracks} value={track} onChange={setTrack} counts={Object.fromEntries(tracks.map((t) => [t.slug, data.filter((l) => l.domain.slug === t.slug).length]))} />
      </div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={stage}
          onChange={setStage}
          tabs={[{ id: "ALL" as const, label: "All levels" }, ...(["BEGINNER", "INTERMEDIATE", "ADVANCED", "EXPERT"] as Stage[]).map((s) => ({ id: s, label: titleCase(s) }))]}
        />
        <Tabs value={filter} onChange={setFilter} tabs={[{ id: "all", label: "All" }, { id: "todo", label: "To do" }, { id: "done", label: "Completed" }]} />
      </div>
      {modules.map((m) => (
        <div key={m.slug} className="mb-6">
          <div className="mb-2 flex items-baseline gap-2">
            <span className="font-mono text-2xs text-subtle">LEVEL {m.levelNumber}</span>
            <h2 className="text-sm font-semibold">{m.title}</h2>
          </div>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {labs.filter((l) => l.module?.slug === m.slug).map((l) => (
              <LabCard key={l.slug} lab={l} />
            ))}
          </div>
        </div>
      ))}
      {labs.length === 0 && <div className="py-12 text-center text-xs text-muted">No labs match these filters.</div>}
    </>
  );
}
