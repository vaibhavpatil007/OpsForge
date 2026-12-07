"use client";
import Link from "next/link";
import useSWR from "swr";
import { useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, FlaskConical } from "lucide-react";
import { post } from "@/lib/api";
import { Markdown } from "@/components/Markdown";
import { Button, ErrorBox, PageHeader, PageSkeleton } from "@/components/ui";
import { NotesPanel } from "@/components/NotesPanel";

interface LessonDetail {
  slug: string;
  title: string;
  contentMd: string;
  estimatedMinutes: number;
  completed: boolean;
  module: { slug: string; title: string; pathSlug: string; lessons: { slug: string; title: string }[]; labs: { slug: string; title: string }[] };
}

export default function LessonPage({ params }: { params: { slug: string } }) {
  const { data, error, mutate } = useSWR<LessonDetail>(`/api/catalog/lessons/${params.slug}`);
  const [saving, setSaving] = useState(false);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <PageSkeleton variant="detail" />;
  const idx = data.module.lessons.findIndex((l) => l.slug === data.slug);
  const prev = data.module.lessons[idx - 1];
  const next = data.module.lessons[idx + 1];

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
      <article>
        <Link href={`/learning/${data.module.pathSlug}#${data.module.slug}`} className="mb-3 inline-flex items-center gap-1 text-2xs text-muted hover:text-fg">
          <ArrowLeft className="h-3 w-3" /> {data.module.title}
        </Link>
        <PageHeader title={data.title} description={`${data.estimatedMinutes} min read · Concepts are short on purpose – the labs are where you learn.`} />
        <div className="card px-6 py-5">
          <Markdown>{data.contentMd}</Markdown>
        </div>
        <div className="mt-4 flex items-center justify-between">
          {prev ? (
            <Link href={`/lessons/${prev.slug}`}>
              <Button variant="ghost" icon={<ArrowLeft className="h-3.5 w-3.5" />}>
                {prev.title}
              </Button>
            </Link>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            {data.completed ? (
              <span className="inline-flex items-center gap-1 text-xs text-ok">
                <CheckCircle2 className="h-3.5 w-3.5" /> Read
              </span>
            ) : (
              <Button
                loading={saving}
                onClick={async () => {
                  setSaving(true);
                  await post(`/api/catalog/lessons/${data.slug}/complete`).finally(() => setSaving(false));
                  void mutate();
                }}
              >
                Mark as read
              </Button>
            )}
            {next && (
              <Link href={`/lessons/${next.slug}`}>
                <Button variant="primary" icon={<ArrowRight className="h-3.5 w-3.5" />}>
                  {next.title}
                </Button>
              </Link>
            )}
          </div>
        </div>
      </article>
      <aside className="space-y-4">
        <div className="card p-4">
          <div className="label mb-2 flex items-center gap-1.5">
            <FlaskConical className="h-3 w-3" /> Practice this in a lab
          </div>
          <ul className="space-y-1">
            {data.module.labs.map((l) => (
              <li key={l.slug}>
                <Link href={`/labs/${l.slug}`} className="block rounded px-1.5 py-1 text-xs hover:bg-raised hover:text-accent">
                  {l.title}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <NotesPanel lessonSlug={data.slug} />
      </aside>
    </div>
  );
}
