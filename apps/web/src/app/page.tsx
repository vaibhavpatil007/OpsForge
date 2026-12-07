import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  BookX,
  Boxes,
  CalendarClock,
  ClipboardCheck,
  Database,
  FolderGit2,
  Hammer,
  Layers,
  Lock,
  Network,
  PlayCircle,
  RotateCcw,
  Route,
  ShieldCheck,
  Siren,
  SquareTerminal,
  Timer,
  Wrench,
} from "lucide-react";
import { HeroWorkspace } from "@/components/landing/HeroWorkspace";
import { PublicFooter, PublicNav } from "@/components/landing/PublicNav";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = {
  title: { absolute: `${BRAND.name} – ${BRAND.headline}` },
  description:
    "Master Docker, Kubernetes and modern DevOps through real interactive labs, production-inspired troubleshooting challenges and hands-on projects – every exercise runs in a real, isolated environment.",
};

// Landing page facts come from the API so availability claims stay truthful.
export const revalidate = 60;

interface Overview {
  domains: { slug: string; name: string; category: string; description: string; status: "AVAILABLE" | "COMING_SOON" | "DISABLED" }[];
  paths: { slug: string; title: string; description: string; domain: string; modules: number }[];
  counts: { labs: number; scenarios: number; projects: number; interviewQuestions: number };
  projects: { slug: string; title: string; summary: string; architecture: string; difficulty: string }[];
  scenarios: { title: string; difficulty: string; problem: string }[];
}

async function getOverview(): Promise<Overview | null> {
  const base = process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
  try {
    const r = await fetch(`${base}/api/public/overview`, { next: { revalidate: 60 } });
    return r.ok ? ((await r.json()) as Overview) : null;
  } catch {
    return null;
  }
}

function SectionHeading({ eyebrow, title, children }: { eyebrow: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <div className="label text-accent">{eyebrow}</div>
      <h2 className="mt-2 text-2xl font-semibold tracking-tight md:text-3xl">{title}</h2>
      {children && <p className="mt-3 text-sm leading-relaxed text-muted">{children}</p>}
    </div>
  );
}

const difficultyClass: Record<string, string> = {
  EASY: "border-ok/30 bg-ok/10 text-ok",
  MEDIUM: "border-accent/30 bg-accent/10 text-accent",
  HARD: "border-warn/30 bg-warn/10 text-warn",
  EXPERT: "border-danger/30 bg-danger/10 text-danger",
};

export default async function LandingPage() {
  const data = await getOverview();
  const dockerAvailable = data?.domains.some((d) => d.slug === "docker" && d.status === "AVAILABLE") ?? true;
  const k8sAvailable = data?.domains.some((d) => d.slug === "kubernetes" && d.status === "AVAILABLE") ?? false;

  return (
    <div id="top" className="min-h-screen bg-bg">
      {/* Subtle infrastructure grid */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 opacity-[0.35] [background-image:linear-gradient(rgb(var(--border)/0.5)_1px,transparent_1px),linear-gradient(90deg,rgb(var(--border)/0.5)_1px,transparent_1px)] [background-size:48px_48px] [mask-image:radial-gradient(ellipse_at_top,black_20%,transparent_70%)]"
      />
      <PublicNav />

      <main className="relative">
        {/* ── Hero ── */}
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-20 pt-14 lg:grid-cols-[1fr_1.1fr] lg:pt-20">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-border bg-panel px-3 py-1 text-2xs text-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-ok" /> Real environments. Real commands. Validated results.
            </div>
            <h1 className="mt-5 text-4xl font-semibold leading-[1.1] tracking-tight md:text-5xl">
              Stop reading about DevOps.
              <br />
              <span className="text-accent">Start engineering it.</span>
            </h1>
            <p className="mt-5 max-w-xl text-[15px] leading-relaxed text-muted">
              Learn {k8sAvailable ? "Docker, Kubernetes" : "Docker"} and modern infrastructure by working inside real technical environments. Launch interactive labs, solve production-inspired challenges, and build the skills that matter in the real world.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/register" className="inline-flex h-10 items-center gap-2 rounded-md bg-accent px-5 text-sm font-medium text-accent-fg hover:bg-accent/90">
                Start learning free <ArrowRight className="h-4 w-4" />
              </Link>
              <Link href="#labs" className="inline-flex h-10 items-center gap-2 rounded-md border border-border bg-panel px-5 text-sm font-medium hover:bg-raised">
                Explore interactive labs
              </Link>
            </div>
            {data && (
              <dl className="mt-10 grid max-w-md grid-cols-3 gap-6">
                {[
                  ["Hands-on labs", data.counts.labs],
                  ["Incident challenges", data.counts.scenarios],
                  ["Projects", data.counts.projects],
                ].map(([k, v]) => (
                  <div key={k as string}>
                    <dt className="text-2xs text-subtle">{k}</dt>
                    <dd className="mt-0.5 text-2xl font-semibold tabular-nums">{v}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
          <HeroWorkspace />
        </section>

        {/* ── Problem & approach ── */}
        <section id="about" className="border-y border-border bg-panel/60">
          <div className="mx-auto max-w-6xl px-5 py-20">
            <SectionHeading eyebrow="Why practice beats theory" title="Tutorials don't prepare you for production.">
              Engineers are hired to keep systems running – and that skill only comes from working on real systems.
            </SectionHeading>
            <div className="mt-12 grid gap-6 md:grid-cols-2">
              <div className="card p-6">
                <div className="flex items-center gap-2 text-sm font-semibold text-danger">
                  <BookX className="h-4 w-4" /> The usual way
                </div>
                <ul className="mt-4 space-y-3 text-sm text-muted">
                  <li>Watching tutorials doesn't guarantee practical skills.</li>
                  <li>Reading documentation doesn't build troubleshooting experience.</li>
                  <li>Memorized interview answers fall apart during real incidents.</li>
                  <li>Setting up practice environments eats the time you meant to learn in.</li>
                </ul>
              </div>
              <div className="card border-accent/30 p-6">
                <div className="flex items-center gap-2 text-sm font-semibold text-accent">
                  <Hammer className="h-4 w-4" /> The {BRAND.name} way
                </div>
                <ul className="mt-4 space-y-3 text-sm">
                  {["Launch a real, isolated environment in one click.", "Execute actual commands against a real engine.", "Break applications – then fix them.", "Solve realistic engineering incidents.", "Build complete projects, graded automatically."].map((x) => (
                    <li key={x} className="flex items-start gap-2">
                      <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-ok" /> {x}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* ── Technology academy ── */}
        <section id="technologies" className="mx-auto max-w-6xl scroll-mt-16 px-5 py-20">
          <SectionHeading eyebrow="Technology Academy" title="One academy for the whole DevOps toolchain.">
            Each technology gets its own curriculum and its own real execution environment. We only open a track when its labs actually work.
          </SectionHeading>
          <div className="mt-12 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(data?.domains ?? []).map((d) => (
              <div key={d.slug} className={`card flex items-start justify-between gap-3 p-4 ${d.status !== "AVAILABLE" ? "opacity-60" : ""}`}>
                <div>
                  <div className="text-sm font-semibold">{d.name}</div>
                  <p className="mt-1 text-xs text-muted">{d.description}</p>
                </div>
                {d.status === "AVAILABLE" ? (
                  <span className="shrink-0 rounded border border-ok/30 bg-ok/10 px-1.5 py-0.5 text-2xs text-ok">Available</span>
                ) : (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded border border-border bg-raised px-1.5 py-0.5 text-2xs text-muted">
                    <Lock className="h-2.5 w-2.5" /> Coming soon
                  </span>
                )}
              </div>
            ))}
            {!data && <p className="col-span-full text-center text-xs text-subtle">Docker and Kubernetes have live labs. CI/CD, Terraform, Ansible, Linux, Cloud, Observability and DevSecOps are on the roadmap.</p>}
          </div>
        </section>

        {/* ── Labs showcase ── */}
        <section id="labs" className="scroll-mt-16 border-y border-border bg-panel/60">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-20 lg:grid-cols-2">
            <div>
              <div className="label text-accent">Interactive labs</div>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight md:text-3xl">Your own isolated engineering environment – in the browser.</h2>
              <p className="mt-4 text-sm leading-relaxed text-muted">
                Every lab starts a private Linux environment with its own Docker Engine – Kubernetes labs add a real cluster inside it, where you are cluster-admin. Nothing is simulated: the terminal is a real shell, and completion is checked against the actual state of your environment.
              </p>
              <ul className="mt-6 grid gap-3 sm:grid-cols-2">
                {[
                  [SquareTerminal, "Multi-tab browser terminal"],
                  [Boxes, "Live containers & images"],
                  [Network, "Network topology playground"],
                  [Database, "Volumes and persistence"],
                  [Layers, "Dockerfile & Compose editor"],
                  [ShieldCheck, "Automated state validation"],
                  [RotateCcw, "Stop, resume and reset anytime"],
                  [Timer, "Resource and session monitor"],
                ].map(([Icon, label]) => {
                  const I = Icon as typeof Boxes;
                  return (
                    <li key={label as string} className="flex items-center gap-2 text-sm">
                      <I className="h-4 w-4 text-accent" /> {label as string}
                    </li>
                  );
                })}
              </ul>
              <p className="mt-6 text-2xs text-subtle">{k8sAvailable ? "Kubernetes labs add a live cluster view: nodes, Pods, Services, events and logs from your own cluster." : "Kubernetes playground: coming with the Kubernetes track."}</p>
            </div>
            <div className="card overflow-hidden">
              <div className="flex h-9 items-center gap-1 border-b border-border px-3 text-2xs">
                {["Terminal", "Editor", "Containers", "Networks", "Volumes", "Validation"].map((t, i) => (
                  <span key={t} className={`rounded px-2 py-1 ${i === 3 ? "bg-raised text-fg" : "text-muted"}`}>
                    {t}
                  </span>
                ))}
              </div>
              <svg viewBox="0 0 520 260" className="w-full bg-bg" aria-label="Illustration of the network playground">
                {[
                  { x: 70, n: "web", p: ":8090→80" },
                  { x: 260, n: "app", p: "" },
                  { x: 450, n: "db", p: "" },
                ].map((c) => (
                  <g key={c.n}>
                    <rect x={c.x - 55} y="30" width="110" height="46" rx="6" fill="rgb(var(--panel))" stroke="rgb(var(--border))" />
                    <circle cx={c.x - 40} cy="46" r="3.5" fill="rgb(var(--ok))" />
                    <text x={c.x - 30} y="50" fontSize="12" fill="rgb(var(--fg))" fontFamily="var(--font-mono)">{c.n}</text>
                    {c.p && <text x={c.x - 40} y="67" fontSize="10" fill="rgb(var(--accent))" fontFamily="var(--font-mono)">{c.p}</text>}
                  </g>
                ))}
                <rect x="40" y="170" width="250" height="40" rx="6" fill="rgb(var(--panel))" stroke="rgb(var(--accent))" />
                <text x="55" y="195" fontSize="12" fill="rgb(var(--fg))" fontFamily="var(--font-mono)">frontend · 172.20.0.0/16</text>
                <rect x="250" y="210" width="250" height="40" rx="6" fill="rgb(var(--panel))" stroke="rgb(var(--warn))" />
                <text x="265" y="235" fontSize="12" fill="rgb(var(--fg))" fontFamily="var(--font-mono)">backend · internal</text>
                {[
                  [70, 76, 120, 170],
                  [260, 76, 200, 170],
                  [260, 76, 330, 210],
                  [450, 76, 420, 210],
                ].map(([x1, y1, x2, y2], i) => (
                  <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="rgb(var(--accent))" strokeWidth="1.3" strokeDasharray="5 4">
                    <animate attributeName="stroke-dashoffset" from="18" to="0" dur="1.2s" repeatCount="indefinite" />
                  </line>
                ))}
              </svg>
            </div>
          </div>
        </section>

        {/* ── Scenario-based learning ── */}
        <section id="challenges" className="mx-auto max-w-6xl scroll-mt-16 px-5 py-20">
          <SectionHeading eyebrow="Scenario-based learning" title="Learn by fixing what's broken.">
            Each challenge drops you into a broken environment – a crashing container, a misrouted network, a leaked secret – and grades the repaired system, not your notes.
          </SectionHeading>
          <div className="mt-12 grid gap-3 md:grid-cols-2">
            {(data?.scenarios ?? []).map((s) => (
              <div key={s.title} className="card flex items-start gap-3 p-4">
                <Siren className="mt-0.5 h-4 w-4 shrink-0 text-warn" />
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">{s.title}</span>
                    <span className={`rounded border px-1.5 text-2xs ${difficultyClass[s.difficulty] ?? ""}`}>{s.difficulty.toLowerCase()}</span>
                  </div>
                  <p className="mt-1 text-xs text-muted">{s.problem}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ── Roadmaps ── */}
        <section id="paths" className="scroll-mt-16 border-y border-border bg-panel/60">
          <div className="mx-auto max-w-6xl px-5 py-20">
            <SectionHeading eyebrow="Learning roadmaps" title="Structured from first container to production." />
            <div className="mt-12 grid gap-3 md:grid-cols-2 lg:grid-cols-4">
              {[
                { title: "Docker Zero to Hero", desc: "Nine levels from your first container to production, security and Swarm.", status: dockerAvailable ? "Available" : "Coming soon", href: "/register" },
                { title: "Advanced Docker Engineering", desc: "Levels 7–9: BuildKit, hardening, scanning, Swarm, CI/CD and production operations.", status: dockerAvailable ? "Available" : "Coming soon", href: "/register" },
                { title: "Kubernetes Zero to Hero", desc: "Nine levels from your first Pod to production cluster operations – Helm, RBAC, network policies, drains and etcd backups on private clusters.", status: k8sAvailable ? "Available" : "Coming soon", href: "/register" },
                { title: "Complete DevOps Engineer", desc: "Linux, Docker, Kubernetes, CI/CD, IaC, cloud and observability.", status: "Planned" },
              ].map((p) => (
                <div key={p.title} className={`card flex flex-col p-5 ${p.status !== "Available" ? "opacity-60" : ""}`}>
                  <Route className="h-5 w-5 text-accent" />
                  <div className="mt-3 text-sm font-semibold">{p.title}</div>
                  <p className="mt-1.5 flex-1 text-xs text-muted">{p.desc}</p>
                  <span className={`mt-4 inline-flex w-fit rounded border px-1.5 py-0.5 text-2xs ${p.status === "Available" ? "border-ok/30 bg-ok/10 text-ok" : "border-border bg-raised text-muted"}`}>{p.status}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── Weekly interview challenges ── */}
        <section id="interview" className="mx-auto grid max-w-6xl scroll-mt-16 items-center gap-12 px-5 py-20 lg:grid-cols-2">
          <div>
            <div className="label text-accent">Weekly interview challenges</div>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight md:text-3xl">Fresh interview practice, every week.</h2>
            <p className="mt-4 text-sm leading-relaxed text-muted">
              New challenges are published each week: troubleshooting scenarios, explain-the-output puzzles, Dockerfile and YAML debugging, architecture questions and hands-on command-line tasks. Every published answer is reviewed by a human against official documentation before it goes live.
            </p>
            <ul className="mt-6 space-y-2.5 text-sm">
              {["Interview simulation – one question at a time, with feedback", "Practical questions open a real lab environment", "Weak-area tracking across topics", "Source references on every challenge"].map((x) => (
                <li key={x} className="flex items-center gap-2">
                  <CalendarClock className="h-4 w-4 text-accent" /> {x}
                </li>
              ))}
            </ul>
          </div>
          <div className="card p-5">
            <div className="flex items-center justify-between text-2xs text-muted">
              <span className="rounded border border-border px-1.5 py-0.5">Explain the output · Medium</span>
              <span>Docker · Networking</span>
            </div>
            <p className="mt-3 text-sm">Two containers run on the default bridge network. Why does this command fail, and what is the smallest fix?</p>
            <pre className="mt-3 rounded-md border border-border bg-bg p-3 font-mono text-2xs text-muted">
              $ docker exec client ping -c1 api{"\n"}ping: bad address &apos;api&apos;
            </pre>
            <div className="mt-3 space-y-1.5">
              {["The api container is not running", "The default bridge has no embedded DNS for container names", "ICMP is blocked by Docker", "ping is not installed in alpine"].map((o, i) => (
                <div key={o} className={`rounded-md border px-3 py-1.5 text-xs ${i === 1 ? "border-ok/40 bg-ok/10" : "border-border"}`}>
                  {o}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── Projects ── */}
        <section className="border-y border-border bg-panel/60">
          <div className="mx-auto max-w-6xl px-5 py-20">
            <SectionHeading eyebrow="Project-based learning" title="Build a portfolio of real systems.">
              Progressively larger projects with starter code, architecture diagrams and automated evaluation of the running system.
            </SectionHeading>
            <div className="mt-12 grid gap-3 md:grid-cols-2 lg:grid-cols-4">
              {(data?.projects ?? []).map((p, i) => (
                <div key={p.slug} className="card flex flex-col p-4">
                  <div className="flex items-center justify-between">
                    <FolderGit2 className="h-4 w-4 text-accent" />
                    <span className="font-mono text-2xs text-subtle">#{i + 1}</span>
                  </div>
                  <div className="mt-3 text-sm font-medium">{p.title}</div>
                  <p className="mt-1 flex-1 text-xs text-muted">{p.summary}</p>
                  <pre className="mt-3 overflow-hidden text-ellipsis whitespace-nowrap rounded border border-border bg-bg px-2 py-1.5 font-mono text-[10px] text-subtle" title={p.architecture}>
                    {p.architecture}
                  </pre>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── Why us ── */}
        <section className="mx-auto max-w-6xl px-5 py-20">
          <SectionHeading eyebrow={`Why ${BRAND.name}`} title="Built like an engineering environment, not a course." />
          <div className="mt-12 grid gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
            {[
              [Boxes, "Actual Docker environments", "A private engine per learner – nothing simulated."],
              [SquareTerminal, "Interactive terminal", "A real shell with tabs, history and copy/paste."],
              [Wrench, "Practical challenges", "Production-inspired incidents to diagnose and fix."],
              [ShieldCheck, "Automated validation", "Graded on the state you build, never on typed commands."],
              [Siren, "Troubleshooting scenarios", "Crash loops, OOM kills, broken daemons, outages."],
              [Route, "Structured roadmap", "Beginner → Expert with competency levels."],
              [FolderGit2, "Real-world projects", "From a single service to multi-node clusters."],
              [ClipboardCheck, "Interview preparation", "Weekly challenges and simulated interviews."],
            ].map(([Icon, title, body]) => {
              const I = Icon as typeof Boxes;
              return (
                <div key={title as string} className="bg-bg p-5">
                  <I className="h-5 w-5 text-accent" />
                  <div className="mt-3 text-sm font-semibold">{title as string}</div>
                  <p className="mt-1 text-xs text-muted">{body as string}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* ── Final CTA ── */}
        <section className="border-t border-border bg-panel/60">
          <div className="mx-auto max-w-3xl px-5 py-20 text-center">
            <h2 className="text-3xl font-semibold tracking-tight">Your engineering journey starts here.</h2>
            <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-muted">Stop limiting your learning to tutorials. Start building the experience that makes you a better engineer.</p>
            <Link href="/register" className="mt-8 inline-flex h-11 items-center gap-2 rounded-md bg-accent px-6 text-sm font-medium text-accent-fg hover:bg-accent/90">
              <PlayCircle className="h-4 w-4" /> Start your journey
            </Link>
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
