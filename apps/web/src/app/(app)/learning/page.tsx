"use client";
import Link from "next/link";
import useSWR from "swr";
import type { Domain } from "@/lib/types";
import { Badge, ErrorBox, PageHeader, ProgressBar, PageSkeleton } from "@/components/ui";

export default function PathsPage() {
  const { data, error } = useSWR<Domain[]>("/api/catalog/domains");
  if (error) return <ErrorBox error={error} />;
  if (!data) return <PageSkeleton variant="grid" />;
  const available = data.filter((d) => d.status === "AVAILABLE");
  return (
    <>
      <PageHeader eyebrow="Learning Paths" title="Structured learning paths" description="Each path takes you from first principles to production practice. About 80% of the time is spent in real lab environments." />
      <div className="grid gap-3 md:grid-cols-2">
        {available.flatMap((d) =>
          d.paths.map((p) => (
            <Link key={p.slug} href={`/learning/${p.slug}`} className="card block p-5 transition-colors hover:border-subtle/60">
              <div className="flex items-center justify-between">
                <div className="text-sm font-semibold">{p.title}</div>
                <Badge tone="accent">{d.name}</Badge>
              </div>
              <p className="mt-2 text-xs text-muted">{d.description}</p>
              {d.stats && (
                <>
                  <div className="mt-4 flex justify-between text-2xs text-muted">
                    <span>{d.stats.modules} levels</span>
                    <span>
                      {d.stats.completed}/{d.stats.labs} exercises
                    </span>
                  </div>
                  <ProgressBar value={d.stats.completed} max={d.stats.labs} className="mt-1.5" />
                </>
              )}
            </Link>
          )),
        )}
      </div>
      {available.some((d) => d.slug === "docker") && available.some((d) => d.slug === "kubernetes") && (
        <div className="card mt-6 p-5">
          <div className="text-sm font-semibold">Suggested order: Docker → Kubernetes</div>
          <p className="mt-1.5 text-xs text-muted">
            Kubernetes runs the images you learn to build in Docker. A good route is Docker levels 1–6 (containers, images, networking, storage, Compose), then Kubernetes from level 1. The Kubernetes project <em>From Dockerfile to production Deployment</em> connects both: you build an image with Docker and ship it to your cluster.
          </p>
        </div>
      )}
      <p className="mt-6 text-2xs text-subtle">More technology tracks open in the Technology Academy as their labs become available.</p>
    </>
  );
}
