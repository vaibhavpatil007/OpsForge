"use client";
import { useState } from "react";
import useSWR from "swr";
import { Award, CheckCircle2, Circle, Lock } from "lucide-react";
import { post } from "@/lib/api";
import type { Assessment } from "@/lib/types";
import { cn } from "@/lib/cn";
import { Badge, Button, ErrorBox, PageHeader, ProgressBar, PageSkeleton } from "@/components/ui";

export default function AssessmentsPage() {
  const { data, error, mutate } = useSWR<Assessment[]>("/api/progress/assessments");
  const [claiming, setClaiming] = useState<string | null>(null);
  const [claimError, setClaimError] = useState<unknown>(null);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <PageSkeleton variant="grid" />;

  return (
    <>
      <PageHeader
        eyebrow="Assessments"
        title="Competency levels"
        description="Levels are earned by practical work only: specific labs, troubleshooting scenarios and projects, each validated against a live environment. A certificate is issued once every requirement for a level is met."
      />
      {claimError !== null && <div className="mb-4"><ErrorBox error={claimError} /></div>}
      <div className="space-y-3">
        {data.map((a, idx) => {
          const prevMet = idx === 0 || data[idx - 1].met;
          return (
            <section key={a.slug} className={cn("card", a.met && "border-ok/30")}>
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
                <div className="flex items-center gap-3">
                  <div className={cn("flex h-9 w-9 items-center justify-center rounded-md border", a.met ? "border-ok/40 bg-ok/10 text-ok" : "border-border bg-raised text-subtle")}>
                    {a.met ? <Award className="h-4 w-4" /> : prevMet ? <Circle className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                  </div>
                  <div>
                    <div className="text-sm font-semibold">{a.title}</div>
                    <div className="text-xs text-muted">{a.description}</div>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-36">
                    <div className="text-right text-2xs tabular-nums text-muted">
                      {a.metCount}/{a.requirements.length} requirements
                    </div>
                    <ProgressBar value={a.metCount} max={a.requirements.length} tone={a.met ? "ok" : "accent"} className="mt-1" />
                  </div>
                  {a.certificate ? (
                    <Badge tone="ok">Certified · {a.certificate.verificationCode}</Badge>
                  ) : (
                    <Button
                      size="sm"
                      variant={a.met ? "primary" : "secondary"}
                      disabled={!a.met}
                      loading={claiming === a.slug}
                      onClick={async () => {
                        setClaiming(a.slug);
                        setClaimError(null);
                        try {
                          await post(`/api/progress/assessments/${a.slug}/claim`);
                          void mutate();
                        } catch (e) {
                          setClaimError(e);
                        } finally {
                          setClaiming(null);
                        }
                      }}
                    >
                      {a.met ? "Claim certificate" : "Requirements pending"}
                    </Button>
                  )}
                </div>
              </header>
              <ul className="grid gap-x-6 gap-y-1.5 px-4 py-3 md:grid-cols-2">
                {a.requirements.map((r) => (
                  <li key={r.label} className="flex items-center gap-2 text-xs">
                    {r.met ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-ok" /> : <Circle className="h-3.5 w-3.5 shrink-0 text-subtle" />}
                    <span className={cn("flex-1 truncate", r.met ? "text-muted" : "text-fg")}>{r.label}</span>
                    <span className="font-mono text-2xs text-subtle">{r.progress}</span>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}
