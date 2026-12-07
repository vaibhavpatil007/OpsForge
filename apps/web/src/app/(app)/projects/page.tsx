"use client";
import Link from "next/link";
import useSWR from "swr";
import { CheckCircle2 } from "lucide-react";
import type { LabSummary } from "@/lib/types";
import { titleCase } from "@/lib/format";
import { Badge, difficultyTone, ErrorBox, PageHeader, PageSkeleton } from "@/components/ui";
import { TrackTabs, useTrack } from "@/components/TrackFilter";

export default function ProjectsPage() {
  const { data: all, error } = useSWR<LabSummary[]>("/api/catalog/labs?kind=PROJECT");
  const { tracks, track, setTrack } = useTrack(all);
  if (error) return <ErrorBox error={error} />;
  if (!all) return <PageSkeleton variant="grid" />;
  const data = all.filter((p) => p.domain.slug === track);
  return (
    <>
      <PageHeader eyebrow="Projects" title="End-to-end projects" description="Progressively larger builds that combine everything you've learned – from images, Compose and CI/CD to Helm, network policies and multi-node clusters. Each is evaluated automatically against the running system." />
      <div className="mb-4">
        <TrackTabs tracks={tracks} value={track} onChange={setTrack} />
      </div>
      <ol className="space-y-2">
        {data.map((p, i) => (
          <li key={p.slug}>
            <Link href={`/projects/${p.slug}`} className="card flex items-center gap-4 p-4 transition-colors hover:border-subtle/60">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-raised font-mono text-xs">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium">{p.title.replace(/^Project \d+ · /, "")}</div>
                <div className="mt-0.5 truncate text-xs text-muted">{p.project?.summary}</div>
              </div>
              <Badge tone={difficultyTone(p.difficulty)}>{titleCase(p.difficulty)}</Badge>
              <Badge>{p.estimatedMinutes} min</Badge>
              {p.progress.status === "COMPLETED" ? <CheckCircle2 className="h-4 w-4 text-ok" /> : <span className="w-4" />}
            </Link>
          </li>
        ))}
      </ol>
    </>
  );
}
