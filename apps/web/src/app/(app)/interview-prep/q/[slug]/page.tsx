"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { ArrowLeft, RotateCcw } from "lucide-react";
import { post } from "@/lib/api";
import type { AttemptResult, InterviewQuestion } from "@/lib/types";
import { QuestionView } from "@/components/interview/QuestionView";
import { Button, ErrorBox, PageSkeleton } from "@/components/ui";

export default function QuestionPage({ params }: { params: { slug: string } }) {
  const { data: q, error: loadError, mutate } = useSWR<InterviewQuestion>(`/api/interview/questions/${params.slug}`);
  const [mode, setMode] = useState<"practice" | "weekly">("practice");
  const [result, setResult] = useState<AttemptResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("mode") === "weekly") setMode("weekly");
  }, []);

  if (loadError) return <ErrorBox error={loadError} />;
  if (!q) return <PageSkeleton variant="detail" />;

  return (
    <div className="mx-auto max-w-3xl">
      <Link href={mode === "weekly" ? "/interview-prep/weekly" : "/interview-prep"} className="mb-3 inline-flex items-center gap-1 text-2xs text-muted hover:text-fg">
        <ArrowLeft className="h-3 w-3" /> {mode === "weekly" ? "Weekly challenges" : "Interview preparation"}
      </Link>
      <QuestionView
        key={round}
        q={q}
        result={result}
        submitting={submitting}
        error={error}
        onSubmit={async (input) => {
          setSubmitting(true);
          setError(null);
          try {
            setResult(await post<AttemptResult>(`/api/interview/questions/${q.slug}/attempt`, { ...input, mode }));
            void mutate();
          } catch (e) {
            setError(e);
          } finally {
            setSubmitting(false);
          }
        }}
        footer={
          <div className="flex justify-end">
            <Button
              icon={<RotateCcw className="h-3.5 w-3.5" />}
              onClick={() => {
                setResult(null);
                setRound((r) => r + 1);
                window.scrollTo({ top: 0 });
              }}
            >
              Try again
            </Button>
          </div>
        }
      />
    </div>
  );
}
