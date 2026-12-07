"use client";
import useSWR from "swr";
import { Award, Lock } from "lucide-react";
import { ago } from "@/lib/format";
import { cn } from "@/lib/cn";
import { ErrorBox, PageHeader, PageSkeleton } from "@/components/ui";

interface Achievement {
  slug: string;
  title: string;
  description: string;
  earnedAt: string | null;
}

export default function AchievementsPage() {
  const { data, error } = useSWR<Achievement[]>("/api/progress/achievements");
  const { data: certs } = useSWR<{ id: string; skillLevel: string; verificationCode: string; issuedAt: string; domain: { name: string } }[]>("/api/progress/certificates");
  if (error) return <ErrorBox error={error} />;
  if (!data) return <PageSkeleton variant="grid" />;
  const earned = data.filter((a) => a.earnedAt).length;
  return (
    <>
      <PageHeader eyebrow="Achievements" title="Milestones" description={`${earned} of ${data.length} earned. Milestones track validated practical work – not page views.`} />
      {certs && certs.length > 0 && (
        <div className="mb-6">
          <div className="label mb-2">Certificates</div>
          <div className="grid gap-3 md:grid-cols-3">
            {certs.map((c) => (
              <div key={c.id} className="card border-ok/30 p-4">
                <div className="text-sm font-semibold">
                  {c.domain.name} {c.skillLevel.charAt(0) + c.skillLevel.slice(1).toLowerCase()}
                </div>
                <div className="mt-1 text-2xs text-muted">Issued {new Date(c.issuedAt).toLocaleDateString()}</div>
                <div className="mt-2 font-mono text-2xs text-ok">Verification {c.verificationCode}</div>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {data.map((a) => (
          <div key={a.slug} className={cn("card flex items-start gap-3 p-4", !a.earnedAt && "opacity-55")}>
            <div className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-md border", a.earnedAt ? "border-accent/40 bg-accent/10 text-accent" : "border-border bg-raised text-subtle")}>
              {a.earnedAt ? <Award className="h-4 w-4" /> : <Lock className="h-3.5 w-3.5" />}
            </div>
            <div>
              <div className="text-xs font-semibold">{a.title}</div>
              <div className="mt-0.5 text-2xs text-muted">{a.description}</div>
              {a.earnedAt && <div className="mt-1 text-2xs text-subtle">Earned {ago(a.earnedAt)}</div>}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
