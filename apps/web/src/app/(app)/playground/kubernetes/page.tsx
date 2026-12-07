"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { Play, Server } from "lucide-react";
import { ApiError, post } from "@/lib/api";
import type { Session } from "@/lib/types";
import { NamespaceSelect, useK8sResources, type NsFilter } from "@/components/lab/K8sPanels";
import { ClusterGraph } from "@/components/playground/ClusterGraph";
import { Button, EmptyState, ErrorBox, StatusDot, LoadingBlock } from "@/components/ui";

const labHref = (s: Session) => (s.lab?.kind === "SCENARIO" ? `/challenges/${s.lab.slug}` : s.lab?.kind === "PROJECT" ? `/projects/${s.lab.slug}` : `/labs/${s.lab?.slug}`);

export default function ClusterPlaygroundPage() {
  const { data: active, mutate } = useSWR<Session[]>("/api/sessions/active", { refreshInterval: 5000 });
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [ns, setNs] = useState<NsFilter>("");
  const [launching, setLaunching] = useState(false);
  const [err, setErr] = useState<unknown>(null);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (p.get("session")) setSessionId(p.get("session"));
  }, []);

  const running = (active ?? []).filter((s) => s.status === "RUNNING" && s.providerKey === "kubernetes");
  const session = running.find((s) => s.id === sessionId) ?? running[0] ?? null;
  const { data, error, mutate: refresh } = useK8sResources(session?.id ?? null, true);

  const launchSandbox = async () => {
    setLaunching(true);
    setErr(null);
    try {
      await post("/api/sessions", { labSlug: "kubernetes-sandbox" });
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && confirm("You already have an active lab. End it and open a Kubernetes sandbox instead?")) {
        await post("/api/sessions", { labSlug: "kubernetes-sandbox", replace: true }).catch(setErr);
      } else setErr(e);
    } finally {
      setLaunching(false);
      void mutate();
    }
  };

  if (!active) return <LoadingBlock label="Loading lab sessions…" />;

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-11 shrink-0 items-center gap-3 border-b border-border bg-panel px-4">
        <div className="text-sm font-semibold">Cluster Playground</div>
        <Link href="/playground" className="text-2xs text-muted hover:text-fg">Docker playground</Link>
        {session && (
          <div className="ml-auto flex items-center gap-3 text-2xs text-muted">
            <NamespaceSelect data={data} value={ns} onChange={setNs} />
            <span className="flex items-center gap-1.5">
              <StatusDot tone={data?.cluster.up === false ? "danger" : "ok"} /> live from{" "}
              <Link className="text-accent hover:underline" href={labHref(session)}>{session.lab?.title}</Link>
            </span>
          </div>
        )}
      </div>
      <div className="min-h-0 flex-1">
        {!session ? (
          <EmptyState
            icon={<Server className="h-7 w-7" />}
            title="The cluster playground visualizes a real Kubernetes lab"
            action={
              <div className="flex flex-col items-center gap-2">
                <Button variant="primary" icon={<Play className="h-3.5 w-3.5" />} loading={launching} onClick={launchSandbox}>
                  Launch a Kubernetes sandbox
                </Button>
                <Link href="/learning/kubernetes-zero-to-hero" className="text-2xs text-accent hover:underline">or open a Kubernetes lab</Link>
                {err !== null && <ErrorBox error={err} />}
                {(active ?? []).some((s) => s.status === "PROVISIONING" && s.providerKey === "kubernetes") && <div className="text-2xs text-muted">Your cluster is being created – this takes a minute or two…</div>}
              </div>
            }
          >
            Nodes, Pods, Services and Ingress routes are read live from the API server of your private cluster. Start a Kubernetes lab (or a free sandbox), then keep this open while you work.
          </EmptyState>
        ) : error ? (
          <div className="p-4"><ErrorBox error={error} onRetry={() => refresh()} /></div>
        ) : !data ? (
          <LoadingBlock label="Reading the cluster…" />
        ) : !data.cluster.up ? (
          <div className="p-4"><ErrorBox error={new Error(data.cluster.error ?? "The cluster's API server is not answering")} /></div>
        ) : (
          <ClusterGraph sessionId={session.id} data={data} refresh={() => void refresh()} ns={ns} />
        )}
      </div>
    </div>
  );
}
