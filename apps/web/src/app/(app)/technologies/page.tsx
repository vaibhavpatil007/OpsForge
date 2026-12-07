"use client";
import Link from "next/link";
import useSWR from "swr";
import { Lock } from "lucide-react";
import type { Domain } from "@/lib/types";
import { Badge, Button, ErrorBox, PageHeader, ProgressBar, PageSkeleton } from "@/components/ui";

const categoryLabel: Record<string, string> = {
  containerization: "Containerization & Orchestration",
  "ci-cd": "CI/CD & Automation",
  iac: "Infrastructure as Code",
  linux: "Linux & System Administration",
  cloud: "Cloud Computing",
  observability: "Monitoring & Observability",
  devsecops: "DevSecOps",
};

export default function AcademyPage() {
  const { data, error } = useSWR<Domain[]>("/api/catalog/domains");
  if (error) return <ErrorBox error={error} />;
  if (!data) return <PageSkeleton variant="grid" />;
  return (
    <>
      <PageHeader eyebrow="Technology Academy" title="Technology domains" description="Each domain is an independent, hands-on track with its own execution environments. Docker and Kubernetes are available now; the others are planned and will open only when their labs and infrastructure are real." />
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {data.map((d) =>
          d.status === "AVAILABLE" ? (
            <div key={d.slug} className="card flex flex-col p-4">
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-sm font-semibold">{d.name}</div>
                  <div className="text-2xs text-subtle">{categoryLabel[d.category] ?? d.category}</div>
                </div>
                <Badge tone="ok">Available</Badge>
              </div>
              <p className="mt-3 flex-1 text-xs text-muted">{d.description}</p>
              {d.stats && (
                <div className="mt-4">
                  <div className="flex justify-between text-2xs text-muted">
                    <span>
                      {d.stats.modules} modules · {d.stats.labs} exercises
                    </span>
                    <span className="tabular-nums">{d.stats.completed} done</span>
                  </div>
                  <ProgressBar value={d.stats.completed} max={d.stats.labs} className="mt-1.5" />
                </div>
              )}
              {d.paths[0] && (
                <Link href={`/learning/${d.paths[0].slug}`} className="mt-4">
                  <Button variant="primary" className="w-full">
                    Open {d.paths[0].title}
                  </Button>
                </Link>
              )}
            </div>
          ) : (
            <div key={d.slug} className="card flex flex-col p-4 opacity-60" aria-disabled>
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-sm font-semibold">{d.name}</div>
                  <div className="text-2xs text-subtle">{categoryLabel[d.category] ?? d.category}</div>
                </div>
                <Badge>
                  <Lock className="h-2.5 w-2.5" /> Coming soon
                </Badge>
              </div>
              <p className="mt-3 flex-1 text-xs text-muted">{d.description}</p>
              <div className="mt-4 text-2xs text-subtle">Not yet available – no lessons or labs exist for this domain.</div>
            </div>
          ),
        )}
      </div>
    </>
  );
}
