"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { CalendarClock, CheckCircle2, FlaskConical, MessagesSquare, Play, Target } from "lucide-react";
import { post } from "@/lib/api";
import type { InterviewLevel, InterviewProgress, InterviewQuestion, QuestionFormat } from "@/lib/types";
import { FORMAT_LABEL, labHref, scoreTone } from "@/lib/interview";
import { ago, titleCase } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Badge, Button, difficultyTone, EmptyState, ErrorBox, PageHeader, ProgressBar, Section, Stat, ListSkeleton, PageSkeleton } from "@/components/ui";

interface Meta {
  tracks: { slug: string; name: string; count: number }[];
  formats: QuestionFormat[];
  levels: InterviewLevel[];
  topics: string[];
  total: number;
  aiEvaluation: boolean;
}

const LEVEL_INFO: Record<InterviewLevel, string> = {
  BEGINNER: "Fundamentals: containers, images, Pods, kubectl",
  INTERMEDIATE: "Networking, storage, configuration, troubleshooting",
  ADVANCED: "Security, performance, scheduling, incidents",
  SENIOR: "Architecture, multi-tenancy, production operations",
};

function SimulationStarter({ meta }: { meta: Meta }) {
  const router = useRouter();
  const [level, setLevel] = useState<InterviewLevel>("INTERMEDIATE");
  const [count, setCount] = useState(6);
  const [focus, setFocus] = useState("");
  const [track, setTrack] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  return (
    <Section title={<span className="inline-flex items-center gap-1.5"><MessagesSquare className="h-3.5 w-3.5" /> Interview simulation</span>}>
      <p className="text-xs text-muted">One question at a time, like a real technical interview. Questions favour your weak topics and ones you haven't seen; you get feedback after each answer and a summary at the end.</p>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {meta.levels.map((l) => (
          <button key={l} onClick={() => setLevel(l)} className={cn("rounded-md border p-3 text-left", level === l ? "border-accent bg-accent/5" : "border-border hover:bg-raised")}>
            <div className="text-xs font-medium">{l === "SENIOR" ? "Senior DevOps Engineer" : `${titleCase(l)} interview`}</div>
            <div className="mt-0.5 text-2xs text-muted">{LEVEL_INFO[l]}</div>
          </button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        {(meta.tracks?.length ?? 0) > 1 && (
          <label className="space-y-1">
            <span className="label">Technology</span>
            <select className="input h-8 w-36 py-0 text-xs" value={track} onChange={(e) => setTrack(e.target.value)}>
              <option value="">All</option>
              {meta.tracks.map((t) => <option key={t.slug} value={t.slug}>{t.name}</option>)}
            </select>
          </label>
        )}
        <label className="space-y-1">
          <span className="label">Questions</span>
          <select className="input h-8 w-24 py-0 text-xs" value={count} onChange={(e) => setCount(Number(e.target.value))}>
            {[4, 6, 8, 10].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <label className="flex-1 space-y-1">
          <span className="label">Focus topic (optional)</span>
          <select className="input h-8 py-0 text-xs" value={focus} onChange={(e) => setFocus(e.target.value)}>
            <option value="">Mixed</option>
            {meta.topics.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        <Button
          variant="primary"
          icon={<Play className="h-3.5 w-3.5" />}
          loading={busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              const s = await post<{ id: string }>("/api/interview/sessions", { level, count, focus: focus || undefined, track: track || undefined });
              router.push(`/interview-prep/session/${s.id}`);
            } catch (e) {
              setError(e);
              setBusy(false);
            }
          }}
        >
          Start interview
        </Button>
      </div>
      {error !== null && <div className="mt-3"><ErrorBox error={error} /></div>}
      <p className="mt-3 text-2xs text-subtle">{meta.aiEvaluation ? "Open answers are evaluated by AI against a reference answer and rubric." : "Open answers are scored with a keyword rubric (AI evaluation is not configured on this server); always compare with the reference answer."}</p>
    </Section>
  );
}

export default function InterviewPrepPage() {
  const { data: meta } = useSWR<Meta>("/api/interview/meta");
  const { data: progress } = useSWR<InterviewProgress>("/api/interview/progress");
  const [format, setFormat] = useState<QuestionFormat | "">("");
  const [level, setLevel] = useState<InterviewLevel | "">("");
  const [topic, setTopic] = useState("");
  const [track, setTrack] = useState("");
  const qs = useMemo(() => new URLSearchParams({ ...(format ? { format } : {}), ...(level ? { level } : {}), ...(topic ? { topic } : {}), ...(track ? { track } : {}) }).toString(), [format, level, topic, track]);
  const { data: questions, error } = useSWR<InterviewQuestion[]>(`/api/interview/questions?${qs}`);

  if (!meta) return <PageSkeleton variant="dashboard" />;

  return (
    <>
      <PageHeader
        eyebrow="Interview Preparation"
        title="Prepare for DevOps interviews"
        description="Practise the formats real interviews use – troubleshooting, explain-the-output, config debugging, architecture and incidents – and turn weak spots into lab practice."
        actions={
          <Link href="/interview-prep/weekly">
            <Button icon={<CalendarClock className="h-3.5 w-3.5" />}>This week's challenges</Button>
          </Link>
        }
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Questions answered" value={progress?.answered ?? 0} sub={`of ${meta.total} published`} />
        <Stat label="Average score" value={progress?.averageScore ?? "—"} sub="latest attempt per question" />
        <Stat label="Weak topics" value={progress?.weakTopics.length ?? 0} sub="average below 60" />
        <Stat label="Weekly challenges" value={progress?.weeklyParticipation ?? 0} sub="weeks participated" />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <SimulationStarter meta={meta} />
        <Section title={<span className="inline-flex items-center gap-1.5"><Target className="h-3.5 w-3.5" /> Knowledge by topic</span>}>
          {!progress || progress.topics.length === 0 ? (
            <EmptyState title="No answers yet">Answer a few questions to see your strengths and weak areas.</EmptyState>
          ) : (
            <div className="space-y-2">
              {progress.topics.slice(0, 10).map((t) => (
                <div key={t.topic}>
                  <div className="flex justify-between text-xs">
                    <span>{t.topic}</span>
                    <span className="tabular-nums text-2xs text-muted">{t.average} · {t.answered} answered</span>
                  </div>
                  <ProgressBar value={t.average} tone={scoreTone(t.average) === "ok" ? "ok" : scoreTone(t.average) === "warn" ? "warn" : "danger"} className="mt-1" />
                </div>
              ))}
              {progress.recommendedLabs.length > 0 && (
                <div className="mt-4 border-t border-border pt-3">
                  <div className="label mb-1.5 flex items-center gap-1.5"><FlaskConical className="h-3 w-3" /> Strengthen weak areas in a lab</div>
                  <ul className="space-y-1">{progress.recommendedLabs.map((l) => <li key={l.slug}><Link href={labHref(l)} className="text-xs hover:text-accent">{l.title}</Link></li>)}</ul>
                </div>
              )}
            </div>
          )}
        </Section>
      </div>

      {progress && progress.sessions.length > 0 && (
        <Section title="Interview history" className="mt-4" bodyClassName="p-0">
          <ul className="divide-y divide-border">
            {progress.sessions.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-2 text-xs">
                <Link href={`/interview-prep/session/${s.id}`} className="hover:text-accent">{titleCase(s.level)} interview · {s.answered}/{s.questions} answered</Link>
                <span className="flex items-center gap-3 text-2xs text-muted">
                  {s.average !== null && <span className="font-mono">{s.average}</span>}
                  <Badge tone={s.status === "COMPLETED" ? "ok" : s.status === "ACTIVE" ? "accent" : "neutral"}>{titleCase(s.status)}</Badge>
                  {ago(s.startedAt)}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <div className="mb-3 mt-8 flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-sm font-semibold">Question bank</h2>
        <div className="flex flex-wrap gap-2">
          {(meta.tracks?.length ?? 0) > 1 && (
            <select className="input h-8 w-auto py-0 text-xs" value={track} onChange={(e) => setTrack(e.target.value)}>
              <option value="">All technologies</option>
              {meta.tracks.map((t) => <option key={t.slug} value={t.slug}>{t.name} ({t.count})</option>)}
            </select>
          )}
          <select className="input h-8 w-auto py-0 text-xs" value={format} onChange={(e) => setFormat(e.target.value as QuestionFormat | "")}>
            <option value="">All formats</option>
            {meta.formats.map((f) => <option key={f} value={f}>{FORMAT_LABEL[f]}</option>)}
          </select>
          <select className="input h-8 w-auto py-0 text-xs" value={level} onChange={(e) => setLevel(e.target.value as InterviewLevel | "")}>
            <option value="">All levels</option>
            {meta.levels.map((l) => <option key={l} value={l}>{titleCase(l)}</option>)}
          </select>
          <select className="input h-8 w-auto py-0 text-xs" value={topic} onChange={(e) => setTopic(e.target.value)}>
            <option value="">All topics</option>
            {meta.topics.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
      </div>
      {error ? (
        <ErrorBox error={error} />
      ) : !questions ? (
        <ListSkeleton rows={6} className="grid gap-2 space-y-0 md:grid-cols-2" rowClassName="h-16" />
      ) : (
        <div className="grid gap-2 md:grid-cols-2">
          {questions.map((q) => (
            <Link key={q.slug} href={`/interview-prep/q/${q.slug}`} className="card flex items-start gap-3 p-3.5 transition-colors hover:border-subtle/60">
              {q.attempted ? <CheckCircle2 className={cn("mt-0.5 h-4 w-4 shrink-0", q.bestScore !== null && q.bestScore! >= 80 ? "text-ok" : "text-warn")} /> : <span className="mt-0.5 h-4 w-4 shrink-0 rounded-full border border-border" />}
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium">{q.title}</div>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  <Badge tone="accent">{FORMAT_LABEL[q.format]}</Badge>
                  <Badge tone={difficultyTone(q.difficulty)}>{titleCase(q.difficulty)}</Badge>
                  <Badge>{titleCase(q.level)}</Badge>
                </div>
              </div>
              {q.bestScore !== null && q.bestScore !== undefined && <span className="font-mono text-xs text-muted">{q.bestScore}</span>}
            </Link>
          ))}
          {questions.length === 0 && <div className="col-span-full py-8 text-center text-xs text-muted">No questions match these filters.</div>}
        </div>
      )}
    </>
  );
}
