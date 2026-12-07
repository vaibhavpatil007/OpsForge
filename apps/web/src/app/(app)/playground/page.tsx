"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { Boxes, Database, Layers, Network, Play } from "lucide-react";
import { ApiError, post } from "@/lib/api";
import type { Session } from "@/lib/types";
import { useResources } from "@/components/lab/ResourcePanels";
import { NetworkGraph } from "@/components/playground/NetworkGraph";
import { ContainerBoard, ImageExplorer, VolumeGraph } from "@/components/playground/OtherViews";
import { Button, EmptyState, ErrorBox, StatusDot, Tabs, LoadingBlock } from "@/components/ui";

type View = "network" | "containers" | "images" | "volumes";

export default function PlaygroundPage() {
  const { data: active, mutate } = useSWR<Session[]>("/api/sessions/active", { refreshInterval: 5000 });
  const [view, setView] = useState<View>("network");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [showBuiltin, setShowBuiltin] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [err, setErr] = useState<unknown>(null);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const v = p.get("view");
    if (v === "network" || v === "containers" || v === "images" || v === "volumes") setView(v);
    if (p.get("session")) setSessionId(p.get("session"));
  }, []);

  // Kubernetes sessions have their own playground (/playground/kubernetes).
  const running = (active ?? []).filter((s) => s.status === "RUNNING" && s.providerKey !== "kubernetes");
  const session = running.find((s) => s.id === sessionId) ?? running[0] ?? null;
  const { data, error, mutate: refresh } = useResources(session?.id ?? null, true);

  const launchSandbox = async () => {
    setLaunching(true);
    setErr(null);
    try {
      await post("/api/sessions", { labSlug: "docker-sandbox" });
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && confirm("You already have an active lab. End it and open a sandbox instead?")) {
        await post("/api/sessions", { labSlug: "docker-sandbox", replace: true }).catch(setErr);
      } else setErr(e);
    } finally {
      setLaunching(false);
      void mutate();
    }
  };

  const header = (
    <div className="flex h-11 shrink-0 items-center gap-3 border-b border-border bg-panel px-4">
      <div className="text-sm font-semibold">Docker Playground</div>
      <Link href="/playground/kubernetes" className="text-2xs text-muted hover:text-fg">Cluster playground</Link>
      <Tabs
        value={view}
        onChange={setView}
        tabs={[
          { id: "network", label: <><Network className="h-3.5 w-3.5" /> Networks</> },
          { id: "containers", label: <><Boxes className="h-3.5 w-3.5" /> Containers</> },
          { id: "images", label: <><Layers className="h-3.5 w-3.5" /> Images</> },
          { id: "volumes", label: <><Database className="h-3.5 w-3.5" /> Volumes</> },
        ]}
      />
      {session && (
        <div className="ml-auto flex items-center gap-3 text-2xs text-muted">
          {view === "network" && (
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={showBuiltin} onChange={(e) => setShowBuiltin(e.target.checked)} /> show empty built-in networks
            </label>
          )}
          <span className="flex items-center gap-1.5">
            <StatusDot tone="ok" /> live from <Link className="text-accent hover:underline" href={session.lab?.kind === "SCENARIO" ? `/challenges/${session.lab.slug}` : session.lab?.kind === "PROJECT" ? `/projects/${session.lab.slug}` : `/labs/${session.lab?.slug}`}>{session.lab?.title}</Link>
          </span>
        </div>
      )}
    </div>
  );

  if (!active) return <LoadingBlock label="Loading lab sessions…" />;

  return (
    <div className="flex h-full flex-col">
      {header}
      <div className="min-h-0 flex-1">
        {!session ? (
          <EmptyState
            icon={<Network className="h-7 w-7" />}
            title="The playground visualizes a real lab environment"
            action={
              <div className="flex flex-col items-center gap-2">
                <Button variant="primary" icon={<Play className="h-3.5 w-3.5" />} loading={launching} onClick={launchSandbox}>
                  Launch a free sandbox
                </Button>
                <Link href="/labs" className="text-2xs text-accent hover:underline">or open a lab</Link>
                {err !== null && <ErrorBox error={err} />}
                {(active ?? []).some((s) => s.status === "PROVISIONING") && <div className="text-2xs text-muted">Your environment is being prepared…</div>}
              </div>
            }
          >
            Everything shown here is read from the Docker Engine of your running lab session – containers, networks, IPs, ports, volumes and image layers. Start a lab (or a free sandbox), then come back while you work.
          </EmptyState>
        ) : error ? (
          <div className="p-4"><ErrorBox error={error} onRetry={() => refresh()} /></div>
        ) : !data ? (
          <LoadingBlock label="Reading the lab environment…" />
        ) : !data.engine.up ? (
          <div className="p-4"><ErrorBox error={new Error(data.engine.error ?? "Engine not running")} /></div>
        ) : view === "network" ? (
          <NetworkGraph sessionId={session.id} data={data} refresh={() => void refresh()} showBuiltin={showBuiltin} />
        ) : view === "containers" ? (
          <ContainerBoard sessionId={session.id} data={data} />
        ) : view === "images" ? (
          <ImageExplorer sessionId={session.id} data={data} />
        ) : (
          <VolumeGraph data={data} />
        )}
      </div>
    </div>
  );
}
