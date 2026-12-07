"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { ArrowRight, CheckCircle2, Flag, XCircle } from "lucide-react";
import { post } from "@/lib/api";
import type { AttemptResult, Evaluation, InterviewLevel, InterviewQuestion } from "@/lib/types";
import { scoreTone } from "@/lib/interview";
import { titleCase } from "@/lib/format";
import { cn } from "@/lib/cn";
import { QuestionView } from "@/components/interview/QuestionView";
import { Badge, Button, ErrorBox, PageHeader, ProgressBar, PageSkeleton } from "@/components/ui";

interface SessionState {
  id: string;
  level: InterviewLevel;
  status: "ACTIVE" | "COMPLETED" | "ABANDONED";
  index: number;
  total: number;
  current: InterviewQuestion | null;
  results: { slug: string; title: string; score: number; topics: string[]; evaluation: Evaluation }[];
  summary: { average: number; strong: string[]; weak: string[] } | null;
}

export default function InterviewSessionPage({ params }: { params: { id: string } }) {
  const router = useRouter();
  const { data: s, error, mutate } = useSWR<SessionState>(`/api/interview/sessions/${params.id}`);
  const [result, setResult] = useState<AttemptResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [ending, setEnding] = useState(false);
  const [advancing, setAdvancing] = useState(false);

  if (error) return <ErrorBox error={error} />;
  if (!s) return <PageSkeleton variant="detail" />;

  const done = s.status !== "ACTIVE" && !result;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        eyebrow="Interview simulation"
        title={`${s.level === "SENIOR" ? "Senior DevOps Engineer" : titleCase(s.level)} interview`}
        actions={
          s.status === "ACTIVE" && (
            <Button
              variant="ghost"
              icon={<Flag className="h-3.5 w-3.5" />}
              loading={ending}
              onClick={async () => {
                if (!confirm("End this interview now? Answered questions are kept.")) return;
                setEnding(true);
                try {
                  await post(`/api/interview/sessions/${s.id}/abandon`);
                  router.push("/interview-prep");
                } catch {
                  setEnding(false);
                }
              }}
            >
              End interview
            </Button>
          )
        }
      />
      <div className="mb-5">
        <div className="flex justify-between text-2xs text-muted">
          <span>Question {Math.min(s.index + (result ? 0 : 1), s.total)} of {s.total}</span>
          <span>{s.results.length} answered</span>
        </div>
        <ProgressBar value={s.results.length} max={s.total} className="mt-1.5" />
      </div>

      {done ? (
        <div className="space-y-4">
          <div className="card p-6 text-center">
            <div className="label">Interview complete</div>
            <div className={cn("mt-2 text-4xl font-semibold tabular-nums", `text-${scoreTone(s.summary?.average ?? 0)}`)}>{s.summary?.average ?? 0}</div>
            <div className="text-xs text-muted">average score across {s.results.length} questions</div>
            <div className="mt-5 grid gap-4 text-left md:grid-cols-2">
              <div>
                <div className="label mb-1.5 text-ok">Strong topics</div>
                <div className="flex flex-wrap gap-1">{(s.summary?.strong ?? []).map((t) => <Badge key={t} tone="ok">{t}</Badge>)}{!s.summary?.strong.length && <span className="text-2xs text-subtle">–</span>}</div>
              </div>
              <div>
                <div className="label mb-1.5 text-warn">Work on</div>
                <div className="flex flex-wrap gap-1">{(s.summary?.weak ?? []).map((t) => <Badge key={t} tone="warn">{t}</Badge>)}{!s.summary?.weak.length && <span className="text-2xs text-subtle">–</span>}</div>
              </div>
            </div>
          </div>
          <div className="card divide-y divide-border">
            {s.results.map((r) => (
              <Link key={r.slug} href={`/interview-prep/q/${r.slug}`} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs hover:bg-raised/40">
                <span className="flex items-center gap-2">
                  {r.score >= 80 ? <CheckCircle2 className="h-3.5 w-3.5 text-ok" /> : <XCircle className={cn("h-3.5 w-3.5", r.score >= 40 ? "text-warn" : "text-danger")} />}
                  {r.title}
                </span>
                <span className="font-mono">{r.score}</span>
              </Link>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Link href="/interview-prep"><Button variant="primary">Back to interview preparation</Button></Link>
          </div>
        </div>
      ) : (
        (result?.question ?? s.current) && (
          <QuestionView
            key={(result?.question ?? s.current)!.slug}
            q={result ? result.question : s.current!}
            result={result}
            submitting={submitting}
            error={submitError}
            onSubmit={async (input) => {
              setSubmitting(true);
              setSubmitError(null);
              try {
                setResult(await post<AttemptResult>(`/api/interview/sessions/${s.id}/answer`, input));
              } catch (e) {
                setSubmitError(e);
              } finally {
                setSubmitting(false);
              }
            }}
            footer={
              <div className="flex justify-end">
                <Button
                  variant="primary"
                  icon={<ArrowRight className="h-3.5 w-3.5" />}
                  loading={advancing}
                  onClick={async () => {
                    setAdvancing(true);
                    try {
                      await mutate();
                      setResult(null);
                      window.scrollTo({ top: 0 });
                    } finally {
                      setAdvancing(false);
                    }
                  }}
                >
                  {result?.finished ? "See summary" : "Next question"}
                </Button>
              </div>
            }
          />
        )
      )}
    </div>
  );
}
