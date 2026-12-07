"use client";
import { useState } from "react";
import Link from "next/link";
import { BookOpen, CheckCircle2, ExternalLink, FlaskConical, Lightbulb, Sparkles, XCircle } from "lucide-react";
import type { AttemptResult, InterviewQuestion } from "@/lib/types";
import { FORMAT_LABEL, labHref, scoreTone } from "@/lib/interview";
import { titleCase } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Markdown } from "../Markdown";
import { Badge, Button, difficultyTone, ErrorBox } from "../ui";

export function QuestionHeader({ q }: { q: InterviewQuestion }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Badge tone="accent">{FORMAT_LABEL[q.format]}</Badge>
      <Badge tone={difficultyTone(q.difficulty)}>{titleCase(q.difficulty)}</Badge>
      <Badge>{titleCase(q.level)}</Badge>
      <Badge>{q.category}</Badge>
      <Badge>~{q.timeMinutes} min</Badge>
      {q.origin !== "ORIGINAL" && <Badge tone="warn">{q.origin === "AI_DRAFT" ? "AI-assisted, human-reviewed" : "Adapted from source"}</Badge>}
    </div>
  );
}

/**
 * One interview question: prompt, answer input (choice or free text), progressive hints,
 * then evaluation + reference solution after submission.
 */
export function QuestionView({
  q,
  onSubmit,
  result,
  submitting,
  error,
  footer,
}: {
  q: InterviewQuestion;
  onSubmit(input: { answer: string; selectedOptionId: string | null }): void;
  result: AttemptResult | null;
  submitting: boolean;
  error: unknown;
  footer?: React.ReactNode;
}) {
  const [answer, setAnswer] = useState("");
  const [choice, setChoice] = useState<string | null>(null);
  const [hintsShown, setHintsShown] = useState(0);
  const isChoice = !!q.options?.length;
  const solved = result?.question.solution ?? q.solution;

  return (
    <div className="space-y-4">
      <div className="card p-5">
        <QuestionHeader q={q} />
        <h1 className="mt-3 text-lg font-semibold">{q.title}</h1>
        {q.scenarioMd && <Markdown className="mt-3">{q.scenarioMd}</Markdown>}
        <Markdown className="mt-3">{q.promptMd}</Markdown>

        {isChoice ? (
          <div className="mt-4 space-y-2" role="radiogroup">
            {q.options!.map((o) => {
              const correct = result && o.id === result.question.solution?.correctOptionId;
              const wrongPick = result && o.id === choice && !correct;
              return (
                <button
                  key={o.id}
                  role="radio"
                  aria-checked={choice === o.id}
                  disabled={!!result}
                  onClick={() => setChoice(o.id)}
                  className={cn(
                    "flex w-full items-start gap-3 rounded-md border px-3 py-2.5 text-left text-sm transition-colors",
                    correct ? "border-ok/50 bg-ok/10" : wrongPick ? "border-danger/50 bg-danger/10" : choice === o.id ? "border-accent bg-accent/5" : "border-border hover:bg-raised",
                  )}
                >
                  <span className="mt-0.5 font-mono text-2xs uppercase text-subtle">{o.id}</span>
                  <span className="flex-1">{o.text}</span>
                  {correct && <CheckCircle2 className="h-4 w-4 text-ok" />}
                  {wrongPick && <XCircle className="h-4 w-4 text-danger" />}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="mt-4">
            <textarea
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              disabled={!!result}
              placeholder="Answer as you would in an interview: explain your reasoning, the commands you'd run and why."
              className="input h-48 resize-y py-2.5 font-sans text-sm leading-relaxed"
            />
            <div className="mt-1 text-right text-2xs text-subtle">{answer.trim().split(/\s+/).filter(Boolean).length} words</div>
          </div>
        )}

        {q.hints.length > 0 && !result && (
          <div className="mt-3 space-y-1.5">
            {q.hints.slice(0, hintsShown).map((h) => (
              <div key={h} className="flex items-start gap-1.5 rounded border border-warn/30 bg-warn/5 px-2.5 py-1.5 text-xs text-warn">
                <Lightbulb className="mt-0.5 h-3 w-3 shrink-0" /> {h}
              </div>
            ))}
            {hintsShown < q.hints.length && (
              <button onClick={() => setHintsShown((n) => n + 1)} className="inline-flex items-center gap-1 text-2xs text-muted hover:text-warn">
                <Lightbulb className="h-3 w-3" /> Show a hint ({q.hints.length - hintsShown} left)
              </button>
            )}
          </div>
        )}

        {error !== null && error !== undefined && <div className="mt-3"><ErrorBox error={error} /></div>}

        {!result && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            {q.practicalLabSlug ? (
              <Link href={labHref({ slug: q.practicalLabSlug })} className="inline-flex items-center gap-1.5 text-xs text-accent hover:underline">
                <FlaskConical className="h-3.5 w-3.5" /> Try it hands-on in a real lab
              </Link>
            ) : (
              <span />
            )}
            <Button variant="primary" loading={submitting} disabled={isChoice ? !choice : answer.trim().length < 15} onClick={() => onSubmit({ answer, selectedOptionId: choice })}>
              Submit answer
            </Button>
          </div>
        )}
      </div>

      {result && <EvaluationPanel result={result} />}
      {!result && solved && (
        <div className="card p-4 text-xs text-muted">
          You've answered this before. <span className="text-fg">Submit again</span> to see fresh feedback and the reference answer.
        </div>
      )}
      {result && footer}
    </div>
  );
}

export function EvaluationPanel({ result }: { result: AttemptResult }) {
  const { evaluation: e, question: q } = result;
  const tone = scoreTone(e.score);
  return (
    <div className="space-y-4">
      <div className={cn("card p-5", tone === "ok" ? "border-ok/30" : tone === "warn" ? "border-warn/30" : "border-danger/30")}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold">
            {e.verdict === "correct" ? <CheckCircle2 className="h-4 w-4 text-ok" /> : <XCircle className={cn("h-4 w-4", tone === "warn" ? "text-warn" : "text-danger")} />}
            {e.verdict === "correct" ? "Strong answer" : e.verdict === "partial" ? "Partially there" : "Needs work"}
          </div>
          <div className="flex items-center gap-2">
            <Badge>{e.evaluator === "ai" ? "AI evaluation" : e.evaluator === "rubric" ? "Rubric (keyword) evaluation" : "Auto-graded"}</Badge>
            <span className="font-mono text-lg tabular-nums">{e.score}</span>
          </div>
        </div>
        {e.feedback && <p className="mt-2 text-xs text-muted">{e.feedback}</p>}
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {e.covered.length > 0 && (
            <div>
              <div className="label mb-1.5 text-ok">Covered</div>
              <ul className="space-y-1 text-xs">{e.covered.map((x) => <li key={x} className="flex gap-1.5"><CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-ok" />{x}</li>)}</ul>
            </div>
          )}
          {e.missing.length > 0 && (
            <div>
              <div className="label mb-1.5 text-warn">Missing concepts</div>
              <ul className="space-y-1 text-xs">{e.missing.map((x) => <li key={x} className="flex gap-1.5"><XCircle className="mt-0.5 h-3 w-3 shrink-0 text-warn" />{x}</li>)}</ul>
            </div>
          )}
          {e.incorrect.length > 0 && (
            <div className="md:col-span-2">
              <div className="label mb-1.5 text-danger">Incorrect assumptions</div>
              <ul className="space-y-1 text-xs">{e.incorrect.map((x) => <li key={x} className="flex gap-1.5"><XCircle className="mt-0.5 h-3 w-3 shrink-0 text-danger" />{x}</li>)}</ul>
            </div>
          )}
        </div>
      </div>

      {e.improvedAnswerMd && (
        <div className="card p-5">
          <div className="label mb-2 flex items-center gap-1.5"><Sparkles className="h-3 w-3" /> A stronger version of your answer</div>
          <Markdown>{e.improvedAnswerMd}</Markdown>
        </div>
      )}

      {q.solution && (
        <div className="card p-5">
          <div className="label mb-2 flex items-center gap-1.5"><BookOpen className="h-3 w-3" /> Reference answer</div>
          <Markdown>{q.solution.referenceAnswerMd}</Markdown>
          {q.solution.explanationMd && (
            <>
              <div className="label mb-1.5 mt-4">Why it matters in interviews</div>
              <Markdown className="text-muted">{q.solution.explanationMd}</Markdown>
            </>
          )}
          {q.solution.keyPoints.length > 0 && (
            <>
              <div className="label mb-1.5 mt-4">Related interview concepts</div>
              <div className="flex flex-wrap gap-1">{q.solution.keyPoints.map((k) => <span key={k} className="rounded bg-raised px-1.5 py-0.5 text-2xs text-muted">{k}</span>)}</div>
            </>
          )}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {result.suggestedLabs.length > 0 && (
          <div className="card p-4">
            <div className="label mb-2 flex items-center gap-1.5"><FlaskConical className="h-3 w-3" /> Practise it for real</div>
            <ul className="space-y-1">{result.suggestedLabs.map((l) => <li key={l.slug}><Link href={labHref(l)} className="text-xs hover:text-accent">{l.title}</Link></li>)}</ul>
          </div>
        )}
        {q.sources.length > 0 && (
          <div className="card p-4">
            <div className="label mb-2">Sources</div>
            <ul className="space-y-1">
              {q.sources.map((s) => (
                <li key={s.url} className="text-xs">
                  <a href={s.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-accent">
                    {s.title} <ExternalLink className="h-3 w-3" />
                  </a>
                  <span className="ml-1 text-2xs text-subtle">· {s.publisher}{s.retrievedAt ? ` · checked ${s.retrievedAt}` : ""}</span>
                </li>
              ))}
            </ul>
            {q.publishedAt && <div className="mt-2 text-2xs text-subtle">Published {new Date(q.publishedAt).toLocaleDateString()}{q.weekKey ? ` · week ${q.weekKey}` : ""}</div>}
          </div>
        )}
      </div>
    </div>
  );
}
