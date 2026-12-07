"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Circle, Lightbulb, Server, Target } from "lucide-react";
import { post } from "@/lib/api";
import type { LabDetail, ValidationReport } from "@/lib/types";
import { titleCase } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useUi } from "@/lib/store";
import { Markdown } from "../Markdown";
import { Badge, difficultyTone, Spinner, Tabs } from "../ui";
import { NotesPanel } from "../NotesPanel";

/** Left panel: objective, context, concept, instructions, tasks with hints and completion criteria. */
export function LabGuide({ lab, report, onHintUsed }: { lab: LabDetail; report: ValidationReport | null; onHintUsed(): void }) {
  const [tab, setTab] = useState<"guide" | "tasks" | "notes">("guide");
  const [hints, setHints] = useState<Record<number, string>>({});
  const [loadingHint, setLoadingHint] = useState<number | null>(null);
  const paste = useUi((s) => s.pasteToTerminal);
  const taskPassed = (order: number) => report?.tasks.find((t) => t.order === order)?.passed;
  const back = lab.kind === "SCENARIO" ? "/challenges" : lab.kind === "PROJECT" ? "/projects" : lab.module ? `/learning/${lab.module.pathSlug}#${lab.module.slug}` : "/labs";

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 border-b border-border px-4 pb-3 pt-3">
        <Link href={back} className="inline-flex items-center gap-1 text-2xs text-muted hover:text-fg">
          <ArrowLeft className="h-3 w-3" /> {lab.module?.title ?? titleCase(lab.kind) + "s"}
        </Link>
        <h1 className="mt-1.5 text-base font-semibold leading-snug">{lab.title}</h1>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Badge tone={difficultyTone(lab.difficulty)}>{titleCase(lab.difficulty)}</Badge>
          <Badge>{lab.estimatedMinutes} min</Badge>
          <Badge>{titleCase(lab.stage)}</Badge>
          {lab.tier === "vm" && (
            <Badge tone="warn" className="cursor-help" >
              <Server className="h-2.5 w-2.5" /> heavy environment
            </Badge>
          )}
          {lab.progress.status === "COMPLETED" && (
            <Badge tone="ok">
              <CheckCircle2 className="h-2.5 w-2.5" /> Completed · {lab.progress.bestScore}
            </Badge>
          )}
        </div>
        <Tabs
          className="mt-3"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "guide", label: "Instructions" },
            { id: "tasks", label: "Tasks", count: lab.tasks.length },
            { id: "notes", label: "Notes" },
          ]}
        />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {tab === "guide" && (
          <div className="space-y-5">
            <div className="rounded-md border border-accent/25 bg-accent/5 px-3 py-2.5">
              <div className="label mb-1 flex items-center gap-1.5 text-accent">
                <Target className="h-3 w-3" /> Objective
              </div>
              <div className="text-xs">{lab.objective}</div>
            </div>

            {lab.scenario && (
              <div className="space-y-3">
                <div>
                  <div className="label mb-1">Context</div>
                  <p className="text-xs text-muted">{lab.scenario.context}</p>
                </div>
                <div className="rounded-md border border-warn/30 bg-warn/5 px-3 py-2.5">
                  <div className="label mb-1 text-warn">Problem</div>
                  <p className="text-xs">{lab.scenario.problem}</p>
                </div>
                <div>
                  <div className="label mb-1">Available resources</div>
                  <ul className="list-disc space-y-0.5 pl-4 text-xs text-muted">
                    {lab.scenario.resources.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                </div>
                <div className="text-2xs text-subtle">Target time: {lab.scenario.timeLimitMinutes} minutes.</div>
              </div>
            )}

            {lab.project && (
              <div className="space-y-3">
                <div>
                  <div className="label mb-1">Requirements</div>
                  <Markdown>{lab.project.requirementsMd}</Markdown>
                </div>
                <div>
                  <div className="label mb-1">Architecture</div>
                  <pre className="overflow-x-auto rounded-md border border-border bg-bg px-3 py-2 font-mono text-2xs text-muted">{lab.project.architecture}</pre>
                </div>
                <div>
                  <div className="label mb-1">Evaluation</div>
                  <p className="text-xs text-muted">{lab.project.evaluationMd}</p>
                </div>
              </div>
            )}

            <div>
              <div className="label mb-1">Concept</div>
              <Markdown className="text-muted" canPaste>{lab.conceptMd}</Markdown>
            </div>
            <div>
              <div className="label mb-1">Instructions</div>
              <Markdown canPaste>{lab.instructionsMd}</Markdown>
            </div>
            {lab.relatedCommands.length > 0 && (
              <div>
                <div className="label mb-1.5">Useful commands</div>
                <div className="flex flex-wrap gap-1">
                  {lab.relatedCommands.map((c) => (
                    <button key={c.slug} onClick={() => paste(c.command.replace(/\s*\(.*\)$/, "") + " ")} title={c.syntax} className="rounded border border-border bg-raised px-1.5 py-0.5 font-mono text-2xs text-muted hover:border-accent/50 hover:text-accent">
                      {c.command}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <button onClick={() => setTab("tasks")} className="text-xs text-accent hover:underline">
              View tasks and completion criteria →
            </button>
          </div>
        )}

        {tab === "tasks" && (
          <ol className="space-y-3">
            {lab.tasks.map((t) => {
              const passed = taskPassed(t.order);
              return (
                <li key={t.order} className={cn("rounded-md border p-3", passed ? "border-ok/30 bg-ok/5" : "border-border bg-bg")}>
                  <div className="flex items-start gap-2">
                    {passed ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ok" /> : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-subtle" />}
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium">
                        {t.order}. {t.title}
                      </div>
                      <Markdown className="mt-1 text-muted" canPaste>{t.description}</Markdown>
                      {t.expectedOutcome && <div className="mt-1.5 text-2xs text-muted"><span className="text-subtle">Expected outcome:</span> {t.expectedOutcome}</div>}
                      <div className="mt-2">
                        <div className="label mb-1">Completion criteria</div>
                        <ul className="space-y-0.5">
                          {t.checks.map((c) => (
                            <li key={c} className="flex items-start gap-1.5 text-2xs text-muted">
                              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-subtle" /> {c}
                            </li>
                          ))}
                        </ul>
                      </div>
                      {t.hasHint &&
                        (hints[t.order] ? (
                          <div className="mt-2 flex items-start gap-1.5 rounded border border-warn/30 bg-warn/5 px-2 py-1.5 text-2xs text-warn">
                            <Lightbulb className="mt-px h-3 w-3 shrink-0" /> {hints[t.order]}
                          </div>
                        ) : (
                          <button
                            className="mt-2 inline-flex items-center gap-1 text-2xs text-muted hover:text-warn disabled:opacity-60"
                            disabled={loadingHint === t.order}
                            onClick={async () => {
                              setLoadingHint(t.order);
                              try {
                                const r = await post<{ hint: string }>(`/api/catalog/labs/${lab.slug}/hint`, { taskOrder: t.order });
                                setHints((h) => ({ ...h, [t.order]: r.hint }));
                                onHintUsed();
                              } finally {
                                setLoadingHint(null);
                              }
                            }}
                          >
                            {loadingHint === t.order ? <Spinner className="h-3 w-3" /> : <Lightbulb className="h-3 w-3" />} Show hint
                          </button>
                        ))}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}

        {tab === "notes" && <NotesPanel labSlug={lab.slug} compact />}
      </div>
    </div>
  );
}
