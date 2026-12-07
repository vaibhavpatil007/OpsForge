"use client";
import { useState } from "react";
import { CheckCircle2, ChevronRight, CircleAlert, Lightbulb, ShieldCheck, XCircle } from "lucide-react";
import { post } from "@/lib/api";
import type { LabDetail, ValidationReport } from "@/lib/types";
import { cn } from "@/lib/cn";
import { Markdown } from "../Markdown";
import { Button, ErrorBox } from "../ui";

export function ValidationPanel({
  lab,
  sessionRunning,
  report,
  validating,
  onValidate,
  error,
  onRefreshLab,
}: {
  lab: LabDetail;
  sessionRunning: boolean;
  report: ValidationReport | null;
  validating: boolean;
  onValidate(): void;
  error: unknown;
  onRefreshLab(): void;
}) {
  const [solution, setSolution] = useState<string | null>(null);
  const [solutionError, setSolutionError] = useState<unknown>(null);
  const [revealing, setRevealing] = useState(false);

  return (
    <div className="h-full overflow-y-auto p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-sm font-semibold">Validation</div>
          <div className="text-2xs text-muted">Checks the actual state of your environment – containers, images, networks, files, HTTP responses. Typed commands are never graded.</div>
        </div>
        <Button variant="primary" icon={<ShieldCheck className="h-3.5 w-3.5" />} onClick={onValidate} loading={validating} disabled={!sessionRunning}>
          Validate
        </Button>
      </div>
      {!sessionRunning && <div className="mt-3 text-2xs text-subtle">Start the lab environment to validate.</div>}
      {error !== null && error !== undefined && <div className="mt-3"><ErrorBox error={error} /></div>}

      {report && (
        <div className="mt-4">
          <div className={cn("flex items-center justify-between rounded-md border px-3 py-2.5", report.passed ? "border-ok/30 bg-ok/10" : "border-border bg-raised")}>
            <div className="flex items-center gap-2 text-sm font-medium">
              {report.passed ? <CheckCircle2 className="h-4 w-4 text-ok" /> : <CircleAlert className="h-4 w-4 text-warn" />}
              {report.passed ? "All checks passed" : "Not complete yet"}
            </div>
            <div className="font-mono text-sm tabular-nums">
              {report.score}
              <span className="text-subtle">/{report.maxScore}</span>
            </div>
          </div>
          {report.newAchievements.length > 0 && (
            <div className="mt-2 rounded-md border border-accent/30 bg-accent/10 px-3 py-2 text-xs text-accent">Achievement unlocked: {report.newAchievements.map((a) => a.title).join(", ")}</div>
          )}
          <ul className="mt-3 space-y-3">
            {report.tasks.map((t) => (
              <li key={t.order}>
                <div className="flex items-center gap-2 text-xs font-medium">
                  {t.passed ? <CheckCircle2 className="h-3.5 w-3.5 text-ok" /> : <XCircle className="h-3.5 w-3.5 text-danger" />}
                  Task {t.order}: {t.title}
                </div>
                <ul className="ml-5 mt-1.5 space-y-1">
                  {t.checks.map((c) => (
                    <li key={c.id} className="text-2xs">
                      <div className={cn("flex items-start gap-1.5", c.passed ? "text-muted" : "text-fg")}>
                        <span className={cn("mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full", c.passed ? "bg-ok" : "bg-danger")} />
                        {c.description}
                      </div>
                      {!c.passed && (c.observed || c.error) && <div className="ml-3 mt-0.5 font-mono text-subtle">observed: {c.observed ?? c.error}</div>}
                      {!c.passed && c.hint && (
                        <div className="ml-3 mt-0.5 flex items-start gap-1 text-warn">
                          <ChevronRight className="mt-px h-3 w-3 shrink-0" />
                          {c.hint}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
          {report.passed && report.completionMd && (
            <div className="mt-4 rounded-md border border-border bg-bg p-3">
              <Markdown>{report.completionMd}</Markdown>
            </div>
          )}
          {!report.passed && <div className="mt-3 text-2xs text-subtle">Fix what's failing in the terminal, then validate again. Retries are unlimited.</div>}
        </div>
      )}

      {lab.scenario && (
        <div className="mt-6 border-t border-border pt-4">
          <div className="flex items-center justify-between">
            <div className="text-xs font-medium">Solution walkthrough</div>
            {!solution && (
              <Button
                size="xs"
                variant="ghost"
                icon={<Lightbulb className="h-3 w-3" />}
                loading={revealing}
                onClick={async () => {
                  if (!confirm("Reveal the full solution? Try the hints first – revealing counts as hint usage.")) return;
                  setSolutionError(null);
                  setRevealing(true);
                  try {
                    setSolution((await post<{ solutionMd: string }>(`/api/catalog/labs/${lab.slug}/solution`)).solutionMd);
                    onRefreshLab();
                  } catch (e) {
                    setSolutionError(e);
                  } finally {
                    setRevealing(false);
                  }
                }}
              >
                Reveal solution
              </Button>
            )}
          </div>
          {solutionError !== null && <div className="mt-2"><ErrorBox error={solutionError} /></div>}
          {solution ? (
            <div className="mt-3 rounded-md border border-border bg-bg p-3">
              <Markdown>{solution}</Markdown>
            </div>
          ) : (
            <div className="mt-1 text-2xs text-subtle">Available after your first validation attempt.</div>
          )}
        </div>
      )}
    </div>
  );
}
