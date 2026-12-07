"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { Activity, Bot, Boxes, Code2, Database, FileText, KeyRound, Layers, Network, PanelLeftClose, PanelLeftOpen, Pause, Play, Power, RotateCcw, Server, ShieldCheck, SquareTerminal, Workflow } from "lucide-react";
import { ApiError, post } from "@/lib/api";
import { useUi } from "@/lib/store";
import type { LabDetail, Session, ValidationReport } from "@/lib/types";
import { cn } from "@/lib/cn";
import { Button, ErrorBox, Spinner, Tabs, LoadingBlock } from "../ui";
import { LabGuide } from "./LabGuide";
import { EnvBar } from "./EnvBar";
import { TerminalPanel } from "./TerminalPanel";
import { EditorPanel } from "./EditorPanel";
import { ValidationPanel } from "./ValidationPanel";
import { AssistantPanel } from "../AssistantPanel";
import { ContainersPanel, ImagesPanel, LogsPanel, NetworksPanel, useResources, VolumesPanel } from "./ResourcePanels";
import { ClusterPanel, K8sConfigPanel, K8sEventsPanel, K8sLogsPanel, K8sNetworkPanel, NamespaceSelect, useK8sResources, type NsFilter } from "./K8sPanels";
import type { ConnState } from "./TerminalView";

type RightTab = "terminal" | "editor" | "containers" | "images" | "networks" | "volumes" | "logs" | "validation" | "assistant" | "cluster" | "k8s-network" | "k8s-config" | "events" | "pod-logs";
const RESOURCE_TABS: RightTab[] = ["containers", "images", "networks", "volumes", "logs"];
const K8S_TABS: RightTab[] = ["cluster", "k8s-network", "k8s-config", "events", "pod-logs"];
const ACTIVE = ["PROVISIONING", "STARTING", "RUNNING", "STOPPED"];

function Provisioning({ session, k8s }: { session: Session; k8s: boolean }) {
  const steps = k8s
    ? ["Queued", "Creating isolated environment", "Starting Docker Engine", "Creating Kubernetes cluster", "Preparing lab files", "Preparing lab scenario", "Ready"]
    : ["Queued", "Creating isolated environment", "Starting Docker Engine", "Preparing lab files", "Preparing lab scenario", "Ready"];
  const idx = Math.max(0, steps.findIndex((s) => session.statusMessage?.startsWith(s)));
  return (
    <div className="flex h-full items-center justify-center">
      <div className="w-80">
        <div className="mb-4 flex items-center gap-2 text-sm font-medium">
          <Spinner /> {session.status === "STARTING" ? "Starting your environment" : "Provisioning your lab environment"}
        </div>
        <ol className="space-y-2">
          {steps.slice(1, -1).map((s, i) => (
            <li key={s} className={cn("flex items-center gap-2 text-xs", i + 1 < idx ? "text-ok" : i + 1 === idx ? "text-fg" : "text-subtle")}>
              <span className={cn("h-1.5 w-1.5 rounded-full", i + 1 < idx ? "bg-ok" : i + 1 === idx ? "animate-pulseDot bg-accent" : "bg-border")} />
              {s}
            </li>
          ))}
        </ol>
        <p className="mt-4 text-2xs text-subtle">
          {k8s
            ? "A private Kubernetes cluster is being created for you inside an isolated environment. This usually takes one to two minutes (multi-node labs a little longer)."
            : "A private Linux environment with its own Docker Engine is being created for you. First launches can take up to a minute while images are pulled."}
        </p>
      </div>
    </div>
  );
}

export function Workspace({ slug }: { slug: string }) {
  const { data: lab, error: labError, mutate: refreshLab } = useSWR<LabDetail>(`/api/catalog/labs/${slug}`);
  const { data: active, mutate: refreshActive } = useSWR<Session[]>("/api/sessions/active");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const { data: session, mutate: refreshSession } = useSWR<Session>(sessionId ? `/api/sessions/${sessionId}` : null, {
    refreshInterval: (s) => (s && ["PROVISIONING", "STARTING"].includes(s.status) ? 1500 : 10_000),
  });
  const [tab, setTab] = useState<RightTab>("terminal");
  const [leftOpen, setLeftOpen] = useState(true);
  const [leftWidth, setLeftWidth] = useState(440);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [conn, setConn] = useState<ConnState | null>(null);
  const [report, setReport] = useState<ValidationReport | null>(null);
  const [validating, setValidating] = useState(false);
  const [validationError, setValidationError] = useState<unknown>(null);
  const [mobilePane, setMobilePane] = useState<"guide" | "work">("guide");
  const dragging = useRef(false);
  const pendingPaste = useUi((s) => s.pendingPaste);

  // When the learner pastes a command from the instructions, bring the terminal forward.
  useEffect(() => {
    if (pendingPaste) {
      setTab("terminal");
      setMobilePane("work");
    }
  }, [pendingPaste]);

  // Resume an existing session for this lab (session persistence across reloads/devices).
  useEffect(() => {
    if (sessionId || !active) return;
    const s = active.find((x) => x.lab?.slug === slug);
    if (s) setSessionId(s.id);
  }, [active, slug, sessionId]);

  const running = session?.status === "RUNNING";
  const k8s = lab?.domain.slug === "kubernetes";
  const [ns, setNs] = useState<NsFilter>("");
  const { data: resources, mutate: refreshResources } = useResources(sessionId, !k8s && running && RESOURCE_TABS.includes(tab));
  const { data: cluster, mutate: refreshCluster } = useK8sResources(sessionId, k8s && running && K8S_TABS.includes(tab));

  const act = async (name: string, fn: () => Promise<unknown>) => {
    setBusy(name);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
      void refreshSession();
      void refreshActive();
    }
  };

  const launch = (replace = false) =>
    act("launch", async () => {
      try {
        const r = await post<{ session: Session }>("/api/sessions", { labSlug: slug, replace });
        setSessionId(r.session.id);
        setMobilePane("work");
      } catch (e) {
        if (e instanceof ApiError && e.status === 409 && e.code === "conflict") {
          const other = (e.details as { activeSessions?: Session[] })?.activeSessions?.[0];
          if (confirm(`You already have an active lab environment${other?.lab ? ` for "${other.lab.title}"` : ""}. End it and start this lab?`)) {
            const r = await post<{ session: Session }>("/api/sessions", { labSlug: slug, replace: true });
            setSessionId(r.session.id);
            return;
          }
          return;
        }
        throw e;
      }
    });

  const validate = useCallback(async () => {
    if (!sessionId) return;
    setValidating(true);
    setValidationError(null);
    setTab("validation");
    try {
      setReport(await post<ValidationReport>(`/api/sessions/${sessionId}/validate`));
      void refreshLab();
    } catch (e) {
      setValidationError(e);
    } finally {
      setValidating(false);
    }
  }, [sessionId, refreshLab]);

  // Draggable splitter
  useEffect(() => {
    const move = (e: MouseEvent) => {
      if (dragging.current) setLeftWidth(Math.min(720, Math.max(320, e.clientX - 60)));
    };
    const up = () => (dragging.current = false);
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    return () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
  }, []);

  if (labError) return <div className="p-6"><ErrorBox error={labError} /></div>;
  if (!lab) return <LoadingBlock label="Loading lab…" />;

  const hasSession = !!session && ACTIVE.includes(session.status);
  const rightTabs: { id: RightTab; label: React.ReactNode }[] = k8s
    ? [
        { id: "terminal", label: <><SquareTerminal className="h-3.5 w-3.5" /> Terminal</> },
        { id: "editor", label: <><Code2 className="h-3.5 w-3.5" /> Editor</> },
        { id: "cluster", label: <><Server className="h-3.5 w-3.5" /> Cluster</> },
        { id: "k8s-network", label: <><Network className="h-3.5 w-3.5" /> Services</> },
        { id: "k8s-config", label: <><KeyRound className="h-3.5 w-3.5" /> Config & storage</> },
        { id: "events", label: <><Activity className="h-3.5 w-3.5" /> Events</> },
        { id: "pod-logs", label: <><FileText className="h-3.5 w-3.5" /> Logs</> },
        { id: "validation", label: <><ShieldCheck className="h-3.5 w-3.5" /> Validation</> },
        { id: "assistant", label: <><Bot className="h-3.5 w-3.5" /> Assistant</> },
      ]
    : [
    { id: "terminal", label: <><SquareTerminal className="h-3.5 w-3.5" /> Terminal</> },
    { id: "editor", label: <><Code2 className="h-3.5 w-3.5" /> Editor</> },
    { id: "containers", label: <><Boxes className="h-3.5 w-3.5" /> Containers</> },
    { id: "images", label: <><Layers className="h-3.5 w-3.5" /> Images</> },
    { id: "networks", label: <><Network className="h-3.5 w-3.5" /> Networks</> },
    { id: "volumes", label: <><Database className="h-3.5 w-3.5" /> Volumes</> },
    { id: "logs", label: <><FileText className="h-3.5 w-3.5" /> Logs</> },
    { id: "validation", label: <><ShieldCheck className="h-3.5 w-3.5" /> Validation</> },
    { id: "assistant", label: <><Bot className="h-3.5 w-3.5" /> Assistant</> },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Mobile pane switcher */}
      <div className="flex shrink-0 border-b border-border lg:hidden">
        {(["guide", "work"] as const).map((p) => (
          <button key={p} onClick={() => setMobilePane(p)} className={cn("flex-1 py-2 text-xs", mobilePane === p ? "border-b-2 border-accent text-fg" : "text-muted")}>
            {p === "guide" ? "Instructions" : "Workspace"}
          </button>
        ))}
      </div>

      <div className="flex min-h-0 flex-1">
        {leftOpen && (
          <>
            <aside
              className={cn("min-h-0 shrink-0 border-r border-border bg-panel lg:block lg:w-[var(--guide-w)]", mobilePane === "guide" ? "block w-full" : "hidden")}
              style={{ ["--guide-w" as string]: `${leftWidth}px` }}
            >
              <LabGuide lab={lab} report={report} onHintUsed={() => void refreshLab()} />
            </aside>
            <div className="hidden w-1 shrink-0 cursor-col-resize bg-transparent transition-colors hover:bg-accent/40 lg:block" onMouseDown={() => (dragging.current = true)} role="separator" aria-orientation="vertical" />
          </>
        )}

        <section className={cn("min-w-0 flex-1 flex-col lg:flex", mobilePane === "work" ? "flex" : "hidden")}>
          {/* Workspace header */}
          <div className="flex h-11 shrink-0 items-center gap-2 border-b border-border bg-panel px-2">
            <button onClick={() => setLeftOpen((o) => !o)} className="hidden rounded p-1.5 text-subtle hover:bg-raised hover:text-fg lg:block" title={leftOpen ? "Hide instructions" : "Show instructions"}>
              {leftOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
            </button>
            <Tabs tabs={rightTabs} value={tab} onChange={setTab} className="min-w-0 flex-1" />
            <div className="flex shrink-0 items-center gap-1.5">
              {!hasSession && (
                <Button variant="primary" icon={<Play className="h-3.5 w-3.5" />} loading={busy === "launch"} onClick={() => void launch()}>
                  Launch lab
                </Button>
              )}
              {session?.status === "RUNNING" && (
                <>
                  <Button variant="primary" size="sm" icon={<ShieldCheck className="h-3.5 w-3.5" />} onClick={validate} loading={validating}>
                    Validate
                  </Button>
                  <Button size="sm" variant="ghost" icon={<Pause className="h-3.5 w-3.5" />} title="Stop the environment (state is kept)" loading={busy === "stop"} onClick={() => act("stop", () => post(`/api/sessions/${session.id}/stop`))}>
                    Stop
                  </Button>
                </>
              )}
              {session?.status === "STOPPED" && (
                <Button size="sm" variant="primary" icon={<Play className="h-3.5 w-3.5" />} loading={busy === "resume"} onClick={() => act("resume", () => post(`/api/sessions/${session.id}/resume`))}>
                  Resume
                </Button>
              )}
              {session && ["RUNNING", "STOPPED", "FAILED"].includes(session.status) && (
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<RotateCcw className="h-3.5 w-3.5" />}
                  title="Destroy everything and start this lab from scratch"
                  loading={busy === "reset"}
                  onClick={() => confirm("Reset the lab? Your environment is destroyed and recreated from the lab's starting state.") && act("reset", async () => { setReport(null); await post(`/api/sessions/${session.id}/reset`); })}
                >
                  Reset
                </Button>
              )}
              {hasSession && (
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Power className="h-3.5 w-3.5" />}
                  title="End the session and destroy the environment"
                  loading={busy === "end"}
                  onClick={() => confirm("End this lab session? The environment and everything in it will be destroyed. Your progress is saved.") && act("end", async () => { await post(`/api/sessions/${session!.id}/end`); setSessionId(null); setReport(null); })}
                >
                  End
                </Button>
              )}
            </div>
          </div>

          <EnvBar session={hasSession ? session! : null} conn={running ? conn : null} targetMinutes={lab.scenario?.timeLimitMinutes ?? null} />
          {error !== null && <div className="border-b border-border p-2"><ErrorBox error={error} /></div>}

          <div className="relative min-h-0 flex-1">
            {!hasSession ? (
              session?.status === "FAILED" ? (
                <div className="flex h-full items-center justify-center p-6">
                  <div className="max-w-md text-center">
                    <div className="text-sm font-medium text-danger">The lab environment could not be prepared</div>
                    <p className="mt-2 whitespace-pre-wrap text-left font-mono text-2xs text-muted">{session.statusMessage}</p>
                    <div className="mt-4 flex justify-center gap-2">
                      <Button variant="primary" onClick={() => act("reset", () => post(`/api/sessions/${session.id}/reset`))} loading={busy === "reset"}>Try again</Button>
                      <Link href="/docs#troubleshooting"><Button variant="ghost">Troubleshooting</Button></Link>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex h-full items-center justify-center p-6">
                  <div className="max-w-md text-center">
                    <Workflow className="mx-auto h-8 w-8 text-subtle" />
                    <div className="mt-3 text-sm font-medium">Launch your lab environment</div>
                    <p className="mt-1.5 text-xs text-muted">
                      {k8s ? "You get a private Kubernetes cluster where you are cluster-admin" : "You get an isolated Linux environment with its own Docker Engine"}
                      {lab.scenario ? ", pre-loaded with the broken system you need to fix" : ""}. Everything you run is real. Sessions last up to the platform's time limit and can be stopped, resumed and reset.
                    </p>
                    <Button variant="primary" size="md" className="mt-5" icon={<Play className="h-4 w-4" />} loading={busy === "launch"} onClick={() => void launch()}>
                      Launch lab
                    </Button>
                  </div>
                </div>
              )
            ) : session!.status === "PROVISIONING" || session!.status === "STARTING" ? (
              <Provisioning session={session!} k8s={k8s} />
            ) : session!.status === "STOPPED" ? (
              <div className="flex h-full items-center justify-center p-6 text-center">
                <div>
                  <div className="text-sm font-medium">Environment stopped</div>
                  <p className="mt-1 text-xs text-muted">{session!.statusMessage}</p>
                  <Button className="mt-4" variant="primary" icon={<Play className="h-3.5 w-3.5" />} loading={busy === "resume"} onClick={() => act("resume", () => post(`/api/sessions/${session!.id}/resume`))}>
                    Resume
                  </Button>
                </div>
              </div>
            ) : (
              <>
                {/* Terminal and editor stay mounted so shells and unsaved edits survive tab switches. */}
                <div className={cn("absolute inset-0", tab !== "terminal" && "pointer-events-none invisible")}>
                  <TerminalPanel key={session!.id + (session!.readyAt ?? "")} sessionId={session!.id} visible={tab === "terminal"} onConnState={setConn} />
                </div>
                <div className={cn("absolute inset-0", tab !== "editor" && "pointer-events-none invisible")}>
                  <EditorPanel key={session!.id + (session!.readyAt ?? "")} sessionId={session!.id} visible={tab === "editor"} />
                </div>
                {tab === "containers" && <ContainersPanel sessionId={session!.id} data={resources} refresh={() => void refreshResources()} />}
                {tab === "images" && <ImagesPanel data={resources} />}
                {tab === "networks" && (
                  <div className="flex h-full flex-col">
                    <div className="flex h-8 shrink-0 items-center justify-end border-b border-border px-3">
                      <Link href={`/playground?session=${session!.id}&view=network`} className="text-2xs text-accent hover:underline">
                        Open visual network playground →
                      </Link>
                    </div>
                    <div className="min-h-0 flex-1"><NetworksPanel data={resources} /></div>
                  </div>
                )}
                {tab === "volumes" && <VolumesPanel data={resources} />}
                {K8S_TABS.includes(tab) && (
                  <div className="flex h-full flex-col">
                    <div className="flex h-8 shrink-0 items-center gap-2 border-b border-border px-3">
                      <NamespaceSelect data={cluster} value={ns} onChange={setNs} />
                      <Link href={`/playground/kubernetes?session=${session!.id}`} className="ml-auto text-2xs text-accent hover:underline">
                        Open cluster playground →
                      </Link>
                    </div>
                    <div className="min-h-0 flex-1">
                      {tab === "cluster" && <ClusterPanel sessionId={session!.id} data={cluster} refresh={() => void refreshCluster()} ns={ns} />}
                      {tab === "k8s-network" && <K8sNetworkPanel sessionId={session!.id} data={cluster} ns={ns} />}
                      {tab === "k8s-config" && <K8sConfigPanel sessionId={session!.id} data={cluster} ns={ns} />}
                      {tab === "events" && <K8sEventsPanel data={cluster} ns={ns} />}
                      {tab === "pod-logs" && <K8sLogsPanel sessionId={session!.id} data={cluster} ns={ns} />}
                    </div>
                  </div>
                )}
                {tab === "logs" && <LogsPanel sessionId={session!.id} data={resources} />}
                {tab === "assistant" && <AssistantPanel labSlug={lab.slug} sessionId={session!.id} inLab />}
                {tab === "validation" && (
                  <ValidationPanel lab={lab} sessionRunning={running} report={report} validating={validating} onValidate={validate} error={validationError} onRefreshLab={() => void refreshLab()} />
                )}
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
