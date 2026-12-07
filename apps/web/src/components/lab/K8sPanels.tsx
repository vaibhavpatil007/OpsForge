"use client";
import { useMemo, useState, type ReactNode } from "react";
import useSWR from "swr";
import { ChevronDown, ChevronUp, RotateCcw, RotateCw, Server, Trash2, Undo2, X } from "lucide-react";
import { ago } from "@/lib/format";
import type { K8sPod, K8sResources, K8sWorkload } from "@/lib/types";
import { cn } from "@/lib/cn";
import { Badge, EmptyState, StatusDot, Tabs, LoadingBlock } from "../ui";
import { ActionResult, useLabAction } from "./ResourcePanels";

/**
 * Kubernetes workspace panels. Everything is read from the lab cluster's API
 * server (kubectl inside the lab); every button runs one visible kubectl
 * command, only when clicked.
 */

export const SYSTEM_NAMESPACES = new Set(["kube-system", "kube-public", "kube-node-lease"]);

export function useK8sResources(sessionId: string | null, enabled: boolean) {
  return useSWR<K8sResources>(sessionId && enabled ? `/api/sessions/${sessionId}/resources` : null, { refreshInterval: 4000, keepPreviousData: true });
}

/** "" = all user namespaces, "*" = everything incl. system namespaces, otherwise one namespace. */
export type NsFilter = string;
export const inNs = (filter: NsFilter, ns: string | null) => (filter === "*" ? true : filter === "" ? !SYSTEM_NAMESPACES.has(ns ?? "") : ns === filter);

export function NamespaceSelect({ data, value, onChange }: { data?: K8sResources; value: NsFilter; onChange(v: NsFilter): void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className="input h-7 w-auto py-0 font-mono text-2xs" title="Namespace filter">
      <option value="">all user namespaces</option>
      <option value="*">all namespaces (incl. system)</option>
      {(data?.namespaces ?? []).map((n) => (
        <option key={n.name} value={n.name}>
          {n.name}
        </option>
      ))}
    </select>
  );
}

function ClusterDown({ r }: { r: K8sResources }) {
  return (
    <div className="m-4 rounded-md border border-warn/30 bg-warn/10 px-3 py-2.5 text-xs text-warn">
      {r.cluster.error ?? "The cluster's API server is not answering."} <span className="text-muted">Try <code>opsforge-cluster status</code> in the terminal.</span>
    </div>
  );
}

const podTone = (p: K8sPod) =>
  p.terminating ? "neutral" : p.status === "Running" && p.ready.split("/")[0] === p.ready.split("/")[1] ? "ok" : p.status === "Succeeded" ? "neutral" : p.status === "Running" || p.status === "Pending" || p.status === "ContainerCreating" ? "warn" : "danger";

function IconBtn({ children, title, onClick, disabled, danger }: { children: ReactNode; title: string; onClick(): void; disabled?: boolean; danger?: boolean }) {
  return (
    <button title={title} onClick={onClick} disabled={disabled} className={cn("rounded p-1.5 text-subtle hover:bg-raised disabled:opacity-40", danger ? "hover:text-danger" : "hover:text-fg")}>
      {children}
    </button>
  );
}

function H({ children, count }: { children: ReactNode; count?: number }) {
  return (
    <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-border bg-panel px-3 py-1.5 text-2xs font-medium uppercase tracking-wide text-subtle">
      {children}
      {count !== undefined && <span className="rounded bg-raised px-1 font-mono normal-case">{count}</span>}
    </div>
  );
}

const th = "px-3 py-1.5 font-medium";
const td = "px-3 py-1.5";

/** Modal showing `kubectl describe` or the object's YAML (secret values redacted by the API). */
export function DescribeDialog({ sessionId, target, onClose }: { sessionId: string; target: { kind: string; namespace: string | null; name: string } | null; onClose(): void }) {
  const [mode, setMode] = useState<"describe" | "yaml">("describe");
  const id = target ? `${target.kind}/${target.namespace ?? "_"}/${target.name}` : null;
  const { data, error, isLoading } = useSWR<{ command: string; output: string }>(id ? `/api/sessions/${sessionId}/resources/${mode}?id=${encodeURIComponent(id)}` : null);
  if (!target) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div className="flex h-[80vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-border bg-panel shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex h-10 shrink-0 items-center gap-3 border-b border-border px-3">
          <span className="truncate font-mono text-xs">
            {target.kind}/{target.name}
            {target.namespace && <span className="text-subtle"> · {target.namespace}</span>}
          </span>
          <Tabs value={mode} onChange={setMode} size="xs" tabs={[{ id: "describe", label: "describe" }, { id: "yaml", label: "YAML" }]} />
          <button onClick={onClose} className="ml-auto rounded p-1 text-subtle hover:bg-raised hover:text-fg" title="Close">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="border-b border-border bg-bg px-3 py-1 font-mono text-2xs text-subtle">$ {data?.command ?? "…"}</div>
        <pre className="min-h-0 flex-1 overflow-auto bg-bg px-3 py-2 font-mono text-2xs leading-relaxed">
          {isLoading && !data ? "loading…" : error ? <span className="text-danger">{(error as Error).message}</span> : data?.output}
        </pre>
      </div>
    </div>
  );
}

type Target = { kind: string; namespace: string | null; name: string };

function NameBtn({ onClick, children }: { onClick(): void; children: ReactNode }) {
  return (
    <button onClick={onClick} className="truncate text-left font-mono hover:text-accent hover:underline" title="describe / YAML">
      {children}
    </button>
  );
}

// ───────────────────────── Cluster: nodes, workloads, pods ─────────────────────────

export function ClusterPanel({ sessionId, data, refresh, ns }: { sessionId: string; data?: K8sResources; refresh(): void; ns: NsFilter }) {
  const { run, last, busy, clear } = useLabAction(sessionId, refresh);
  const [target, setTarget] = useState<Target | null>(null);
  if (!data) return <LoadingBlock label="Loading cluster resources…" />;
  if (!data.cluster.up) return <ClusterDown r={data} />;
  const workloads = data.workloads.filter((w) => inNs(ns, w.namespace) && !(w.kind === "ReplicaSet" && w.desired === 0) && w.owner?.kind !== "CronJob");
  const pods = data.pods.filter((p) => inNs(ns, p.namespace));
  const showNs = ns === "" || ns === "*";

  const workloadActions = (w: K8sWorkload) =>
    w.kind === "Deployment" ? (
      <div className="flex justify-end gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
        <IconBtn title={`kubectl scale deployment ${w.name} --replicas=${w.desired + 1}`} disabled={busy || w.desired >= 20} onClick={() => run({ type: "deployment.scale", namespace: w.namespace, name: w.name, replicas: w.desired + 1 })}><ChevronUp className="h-3 w-3" /></IconBtn>
        <IconBtn title={`kubectl scale deployment ${w.name} --replicas=${Math.max(0, w.desired - 1)}`} disabled={busy || w.desired === 0} onClick={() => run({ type: "deployment.scale", namespace: w.namespace, name: w.name, replicas: w.desired - 1 })}><ChevronDown className="h-3 w-3" /></IconBtn>
        <IconBtn title={`kubectl rollout restart deployment ${w.name}`} disabled={busy} onClick={() => run({ type: "deployment.restart", namespace: w.namespace, name: w.name })}><RotateCw className="h-3 w-3" /></IconBtn>
        <IconBtn title={`kubectl rollout undo deployment ${w.name}`} disabled={busy} onClick={() => confirm(`Roll back deployment ${w.name} to its previous revision?`) && run({ type: "deployment.undo", namespace: w.namespace, name: w.name })}><Undo2 className="h-3 w-3" /></IconBtn>
      </div>
    ) : null;

  return (
    <div className="h-full overflow-y-auto">
      <ActionResult last={last} onClose={clear} />
      <DescribeDialog sessionId={sessionId} target={target} onClose={() => setTarget(null)} />

      <H count={data.nodes.length}>Nodes {data.cluster.version && <span className="font-mono normal-case text-subtle">· {data.cluster.version}</span>}</H>
      <div className="grid gap-2 p-3 sm:grid-cols-2 xl:grid-cols-3">
        {data.nodes.map((n) => {
          const podCount = data.pods.filter((p) => p.node === n.name && !p.terminating).length;
          return (
            <div key={n.name} className={cn("group rounded-md border bg-bg px-3 py-2", n.ready ? "border-border" : "border-danger/50")}>
              <div className="flex items-center gap-1.5">
                <Server className={cn("h-3.5 w-3.5", n.ready ? "text-ok" : "text-danger")} />
                <NameBtn onClick={() => setTarget({ kind: "node", namespace: null, name: n.name })}>{n.name}</NameBtn>
                <div className="ml-auto flex gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                  {n.unschedulable ? (
                    <IconBtn title={`kubectl uncordon ${n.name}`} disabled={busy} onClick={() => run({ type: "node.uncordon", name: n.name })}><RotateCcw className="h-3 w-3" /></IconBtn>
                  ) : (
                    <IconBtn title={`kubectl cordon ${n.name}`} disabled={busy} onClick={() => confirm(`Cordon ${n.name}? New Pods will not be scheduled there.`) && run({ type: "node.cordon", name: n.name })}><X className="h-3 w-3" /></IconBtn>
                  )}
                </div>
              </div>
              <div className="mt-1 flex flex-wrap gap-1 text-2xs">
                <Badge tone={n.ready ? "ok" : "danger"}>{n.ready ? "Ready" : "NotReady"}</Badge>
                {n.unschedulable && <Badge tone="warn">SchedulingDisabled</Badge>}
                {n.roles.map((r) => <Badge key={r}>{r}</Badge>)}
                {n.conditions.map((c) => <Badge key={c.type} tone="warn">{c.type}</Badge>)}
              </div>
              <div className="mt-1.5 font-mono text-2xs text-muted">
                {n.ip ?? "—"} · {podCount} pods · {n.allocatable.cpu} CPU · {n.allocatable.memory}
              </div>
              {n.taints.length > 0 && <div className="mt-1 truncate font-mono text-2xs text-warn" title={n.taints.join(", ")}>taints: {n.taints.join(", ")}</div>}
            </div>
          );
        })}
      </div>

      <H count={workloads.length}>Workloads</H>
      {workloads.length === 0 ? (
        <EmptyState title="No workloads here yet">Deployments, StatefulSets, DaemonSets, Jobs and CronJobs you create appear within a few seconds.</EmptyState>
      ) : (
        <table className="w-full text-xs">
          <thead className="text-left text-2xs text-subtle">
            <tr>
              <th className={th}>Kind / name</th>
              {showNs && <th className={th}>Namespace</th>}
              <th className={th}>Ready</th>
              <th className={th}>Images</th>
              <th className={th}>Info</th>
              <th className={th} />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {workloads.map((w) => {
              const ok = w.kind === "Job" || w.kind === "CronJob" ? true : w.ready === w.desired && w.updated === w.desired;
              return (
                <tr key={`${w.kind}/${w.namespace}/${w.name}`} className="group hover:bg-raised/40">
                  <td className={td}>
                    <div className="flex items-center gap-2">
                      <StatusDot tone={ok ? "ok" : "warn"} />
                      <span className="text-2xs text-subtle">{w.kind}</span>
                      <NameBtn onClick={() => setTarget({ kind: w.kind.toLowerCase(), namespace: w.namespace, name: w.name })}>{w.name}</NameBtn>
                    </div>
                  </td>
                  {showNs && <td className={cn(td, "font-mono text-2xs text-muted")}>{w.namespace}</td>}
                  <td className={cn(td, "font-mono text-2xs")}>{w.kind === "CronJob" ? `${w.ready} active` : w.kind === "Job" ? `${w.ready}/${w.desired} done` : `${w.ready}/${w.desired}`}</td>
                  <td className={cn(td, "max-w-[200px] truncate font-mono text-2xs text-muted")} title={w.images.join(", ")}>{w.images.join(", ")}</td>
                  <td className={cn(td, "max-w-[220px] truncate text-2xs text-muted")}>{[w.revision && w.kind !== "StatefulSet" ? `rev ${w.revision}` : null, w.detail].filter(Boolean).join(" · ") || "—"}</td>
                  <td className={td}>{workloadActions(w)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      <H count={pods.length}>Pods</H>
      {pods.length === 0 ? (
        <EmptyState title="No pods">Pods appear here as soon as the scheduler creates them.</EmptyState>
      ) : (
        <table className="w-full text-xs">
          <thead className="text-left text-2xs text-subtle">
            <tr>
              <th className={th}>Name</th>
              {showNs && <th className={th}>Namespace</th>}
              <th className={th}>Status</th>
              <th className={th}>Ready</th>
              <th className={th}>Restarts</th>
              <th className={th}>Node</th>
              <th className={th}>Age</th>
              <th className={th} />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {pods.map((p) => (
              <tr key={`${p.namespace}/${p.name}`} className={cn("group hover:bg-raised/40", p.terminating && "opacity-50")}>
                <td className={td}>
                  <div className="flex items-center gap-2">
                    <StatusDot tone={podTone(p)} />
                    <NameBtn onClick={() => setTarget({ kind: "pod", namespace: p.namespace, name: p.name })}>{p.name}</NameBtn>
                  </div>
                </td>
                {showNs && <td className={cn(td, "font-mono text-2xs text-muted")}>{p.namespace}</td>}
                <td className={td}>
                  <span className={cn("text-2xs", podTone(p) === "danger" && "text-danger", podTone(p) === "warn" && "text-warn")}>{p.status}</span>
                </td>
                <td className={cn(td, "font-mono text-2xs")}>{p.ready}</td>
                <td className={cn(td, "font-mono text-2xs", p.restarts > 0 && "text-warn")} title={p.containers.map((c) => c.lastTermination).filter(Boolean).join(", ")}>
                  {p.restarts}
                  {p.containers.some((c) => c.lastTermination) && <span className="ml-1 text-subtle">({p.containers.find((c) => c.lastTermination)?.lastTermination})</span>}
                </td>
                <td className={cn(td, "max-w-[150px] truncate font-mono text-2xs text-muted")}>{p.node?.replace("k3d-opsforge-", "") ?? "—"}</td>
                <td className={cn(td, "text-2xs text-muted")}>{ago(p.createdAt)}</td>
                <td className={td}>
                  <div className="flex justify-end opacity-0 transition-opacity group-hover:opacity-100">
                    <IconBtn title={`kubectl delete pod ${p.name} -n ${p.namespace}`} danger disabled={busy || p.terminating} onClick={() => confirm(`Delete pod ${p.name}? If a controller owns it, a replacement is created.`) && run({ type: "pod.delete", namespace: p.namespace, name: p.name })}>
                      <Trash2 className="h-3 w-3" />
                    </IconBtn>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

// ───────────────────────── Networking: services, ingress, policies ─────────────────────────

export function K8sNetworkPanel({ sessionId, data, ns }: { sessionId: string; data?: K8sResources; ns: NsFilter }) {
  const [target, setTarget] = useState<Target | null>(null);
  if (!data) return <LoadingBlock label="Loading cluster resources…" />;
  if (!data.cluster.up) return <ClusterDown r={data} />;
  const services = data.services.filter((s) => inNs(ns, s.namespace));
  const ingresses = data.ingresses.filter((i) => inNs(ns, i.namespace));
  const policies = data.networkPolicies.filter((n) => inNs(ns, n.namespace));
  const fmt = (o: Record<string, string>) => Object.entries(o).map(([k, v]) => `${k}=${v}`).join(", ") || "—";
  return (
    <div className="h-full overflow-y-auto">
      <DescribeDialog sessionId={sessionId} target={target} onClose={() => setTarget(null)} />
      <H count={services.length}>Services</H>
      {services.length === 0 ? (
        <EmptyState title="No services">Expose a workload with kubectl expose or a Service manifest.</EmptyState>
      ) : (
        <table className="w-full text-xs">
          <thead className="text-left text-2xs text-subtle">
            <tr>
              <th className={th}>Name</th>
              <th className={th}>Type</th>
              <th className={th}>Cluster IP</th>
              <th className={th}>Ports</th>
              <th className={th}>Selector</th>
              <th className={th}>Endpoints</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {services.map((s) => (
              <tr key={`${s.namespace}/${s.name}`} className="hover:bg-raised/40">
                <td className={td}>
                  <NameBtn onClick={() => setTarget({ kind: "service", namespace: s.namespace, name: s.name })}>{s.name}</NameBtn>
                  <div className="font-mono text-2xs text-subtle">{s.namespace}</div>
                </td>
                <td className={cn(td, "text-2xs")}>{s.type}</td>
                <td className={cn(td, "font-mono text-2xs text-muted")}>{s.clusterIP}</td>
                <td className={cn(td, "font-mono text-2xs text-muted")}>{s.ports.map((p) => `${p.port}→${p.targetPort}${p.nodePort ? ` (node ${p.nodePort})` : ""}`).join(", ")}</td>
                <td className={cn(td, "max-w-[180px] truncate font-mono text-2xs text-muted")}>{fmt(s.selector)}</td>
                <td className={td}>
                  {Object.keys(s.selector).length === 0 && s.readyEndpoints === 0 ? (
                    <span className="text-2xs text-subtle">no selector</span>
                  ) : (
                    <span className={cn("font-mono text-2xs", s.readyEndpoints === 0 ? "text-danger" : "text-ok")} title={s.endpointPods.join(", ")}>
                      {s.readyEndpoints} ready{s.notReadyEndpoints > 0 && <span className="text-warn"> · {s.notReadyEndpoints} not ready</span>}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <H count={ingresses.length}>Ingresses</H>
      {ingresses.length === 0 ? (
        <p className="px-3 py-3 text-2xs text-subtle">None. In labs with an ingress controller, Traefik answers on localhost:8080 inside the lab.</p>
      ) : (
        <div className="space-y-2 p-3">
          {ingresses.map((i) => (
            <div key={`${i.namespace}/${i.name}`} className="rounded-md border border-border bg-bg px-3 py-2 text-2xs">
              <div className="flex items-center gap-2">
                <NameBtn onClick={() => setTarget({ kind: "ingress", namespace: i.namespace, name: i.name })}>{i.name}</NameBtn>
                <span className="font-mono text-subtle">{i.namespace}</span>
                <Badge tone={i.className === "traefik" || !i.className ? "neutral" : "warn"}>class: {i.className ?? "default"}</Badge>
              </div>
              {i.rules.map((r) =>
                r.paths.map((p) => (
                  <div key={r.host + p.path} className="mt-1 font-mono text-muted">
                    {r.host}
                    {p.path} → {p.service}:{p.port}
                  </div>
                )),
              )}
            </div>
          ))}
        </div>
      )}
      <H count={policies.length}>Network policies</H>
      {policies.length === 0 ? (
        <p className="px-3 py-3 text-2xs text-subtle">None – every Pod can reach every other Pod.</p>
      ) : (
        <table className="w-full text-xs">
          <tbody className="divide-y divide-border">
            {policies.map((n) => (
              <tr key={`${n.namespace}/${n.name}`} className="hover:bg-raised/40">
                <td className={td}>
                  <NameBtn onClick={() => setTarget({ kind: "networkpolicy", namespace: n.namespace, name: n.name })}>{n.name}</NameBtn>
                </td>
                <td className={cn(td, "font-mono text-2xs text-subtle")}>{n.namespace}</td>
                <td className={cn(td, "font-mono text-2xs text-muted")}>selects: {Object.keys(n.podSelector).length ? fmt(n.podSelector) : "all pods"}</td>
                <td className={cn(td, "text-2xs")}>{n.policyTypes.join(" + ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

// ───────────────────────── Config & storage ─────────────────────────

export function K8sConfigPanel({ sessionId, data, ns }: { sessionId: string; data?: K8sResources; ns: NsFilter }) {
  const [target, setTarget] = useState<Target | null>(null);
  if (!data) return <LoadingBlock label="Loading cluster resources…" />;
  if (!data.cluster.up) return <ClusterDown r={data} />;
  const cms = data.configMaps.filter((c) => inNs(ns, c.namespace) && c.name !== "kube-root-ca.crt");
  const secrets = data.secrets.filter((s) => inNs(ns, s.namespace));
  const pvcs = data.pvcs.filter((p) => inNs(ns, p.namespace));
  const hpas = data.hpas.filter((h) => inNs(ns, h.namespace));
  const sas = data.serviceAccounts.filter((s) => inNs(ns, s.namespace) && s.name !== "default");
  const bindings = data.roleBindings.filter((b) => (b.namespace ? inNs(ns, b.namespace) : ns === "*" || ns === "") && !b.subjects.every((s) => s.startsWith("ServiceAccount:kube-system")));
  const row = (kind: string, namespace: string | null, name: string, extra: ReactNode) => (
    <tr key={`${kind}/${namespace}/${name}`} className="hover:bg-raised/40">
      <td className={td}>
        <NameBtn onClick={() => setTarget({ kind, namespace, name })}>{name}</NameBtn>
      </td>
      <td className={cn(td, "font-mono text-2xs text-subtle")}>{namespace ?? "cluster"}</td>
      <td className={cn(td, "font-mono text-2xs text-muted")}>{extra}</td>
    </tr>
  );
  return (
    <div className="h-full overflow-y-auto">
      <DescribeDialog sessionId={sessionId} target={target} onClose={() => setTarget(null)} />
      <H count={cms.length}>ConfigMaps</H>
      <table className="w-full text-xs"><tbody className="divide-y divide-border">{cms.map((c) => row("configmap", c.namespace, c.name, c.keys.join(", ") || "(empty)"))}</tbody></table>
      <H count={secrets.length}>Secrets · key names only</H>
      <table className="w-full text-xs"><tbody className="divide-y divide-border">{secrets.map((s) => row("secret", s.namespace, s.name, `${s.type} · ${s.keys.join(", ") || "(empty)"}`))}</tbody></table>
      <H count={pvcs.length}>PersistentVolumeClaims</H>
      <table className="w-full text-xs">
        <tbody className="divide-y divide-border">
          {pvcs.map((p) =>
            row("pvc", p.namespace, p.name, <span><span className={p.phase === "Bound" ? "text-ok" : "text-warn"}>{p.phase}</span> · {p.capacity ?? "?"} · {p.storageClass ?? "default"} · {p.accessModes.join(",")}</span>),
          )}
        </tbody>
      </table>
      <H count={hpas.length}>HorizontalPodAutoscalers</H>
      <table className="w-full text-xs"><tbody className="divide-y divide-border">{hpas.map((h) => row("hpa", h.namespace, h.name, `${h.target} · ${h.current}/${h.min}–${h.max} · ${h.metrics || "<unknown>"}`))}</tbody></table>
      <H count={sas.length + bindings.length}>Access (ServiceAccounts and bindings)</H>
      <table className="w-full text-xs">
        <tbody className="divide-y divide-border">
          {sas.map((s) => row("serviceaccount", s.namespace, s.name, "ServiceAccount"))}
          {bindings.map((b) => row(b.namespace ? "rolebinding" : "clusterrolebinding", b.namespace, b.name, `${b.role} → ${b.subjects.join(", ")}`))}
        </tbody>
      </table>
    </div>
  );
}

// ───────────────────────── Events ─────────────────────────

export function K8sEventsPanel({ data, ns }: { data?: K8sResources; ns: NsFilter }) {
  const [warningsOnly, setWarningsOnly] = useState(false);
  if (!data) return <LoadingBlock label="Loading cluster resources…" />;
  if (!data.cluster.up) return <ClusterDown r={data} />;
  const events = data.events.filter((e) => inNs(ns, e.namespace) && (!warningsOnly || e.type === "Warning"));
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-8 shrink-0 items-center gap-3 border-b border-border px-3 text-2xs text-muted">
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={warningsOnly} onChange={(e) => setWarningsOnly(e.target.checked)} /> warnings only
        </label>
        <span className="ml-auto text-subtle">kubectl get events · newest first · live</span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {events.length === 0 ? (
          <EmptyState title="No events">Scheduling decisions, image pulls, probe failures and evictions show up here.</EmptyState>
        ) : (
          <table className="w-full text-xs">
            <tbody className="divide-y divide-border">
              {events.map((e, i) => (
                <tr key={i} className={cn("align-top", e.type === "Warning" && "bg-warn/5")}>
                  <td className={cn(td, "whitespace-nowrap text-2xs text-subtle")}>{e.lastSeen ? ago(e.lastSeen) : ""}</td>
                  <td className={cn(td, "whitespace-nowrap text-2xs", e.type === "Warning" ? "text-warn" : "text-muted")}>{e.reason}{e.count > 1 && <span className="text-subtle"> ×{e.count}</span>}</td>
                  <td className={cn(td, "whitespace-nowrap font-mono text-2xs text-muted")}>{e.namespace}/{e.object}</td>
                  <td className={cn(td, "text-2xs")}>{e.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

// ───────────────────────── Pod logs ─────────────────────────

export function K8sLogsPanel({ sessionId, data, ns }: { sessionId: string; data?: K8sResources; ns: NsFilter }) {
  const pods = useMemo(() => (data?.pods ?? []).filter((p) => inNs(ns, p.namespace) && !p.terminating), [data, ns]);
  const [sel, setSel] = useState("");
  const [container, setContainer] = useState("");
  const [tail, setTail] = useState(300);
  const [previous, setPrevious] = useState(false);
  const pod = pods.find((p) => `${p.namespace}/${p.name}` === sel) ?? pods[0];
  const id = pod ? `${pod.namespace}/${pod.name}` : null;
  const qs = id ? `id=${encodeURIComponent(id)}&tail=${tail}${container ? `&container=${encodeURIComponent(container)}` : ""}${previous ? "&previous=true" : ""}` : "";
  const { data: logs, error, isLoading } = useSWR<{ command: string; output: string; exitCode: number }>(id ? `/api/sessions/${sessionId}/resources/pod-logs?${qs}` : null, { refreshInterval: previous ? 0 : 3000 });
  if (!data) return <LoadingBlock label="Loading cluster resources…" />;
  if (!pods.length) return <EmptyState title="No pods">Pod logs appear here once something is running.</EmptyState>;
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-9 shrink-0 flex-wrap items-center gap-2 border-b border-border px-3">
        <select value={id ?? ""} onChange={(e) => { setSel(e.target.value); setContainer(""); }} className="input h-7 w-auto max-w-[260px] py-0 font-mono text-2xs">
          {pods.map((p) => (
            <option key={`${p.namespace}/${p.name}`} value={`${p.namespace}/${p.name}`}>
              {p.namespace}/{p.name}
            </option>
          ))}
        </select>
        {pod && pod.containers.length > 1 && (
          <select value={container} onChange={(e) => setContainer(e.target.value)} className="input h-7 w-auto py-0 font-mono text-2xs">
            <option value="">all containers</option>
            {pod.containers.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
          </select>
        )}
        <select value={tail} onChange={(e) => setTail(Number(e.target.value))} className="input h-7 w-auto py-0 text-2xs">
          {[100, 300, 1000].map((n) => <option key={n} value={n}>last {n}</option>)}
        </select>
        <label className="flex items-center gap-1 text-2xs text-muted" title="Logs of the previous (crashed) container instance">
          <input type="checkbox" checked={previous} onChange={(e) => setPrevious(e.target.checked)} /> --previous
        </label>
        <span className="ml-auto truncate font-mono text-2xs text-subtle">{logs?.command}</span>
      </div>
      <pre className="min-h-0 flex-1 overflow-auto bg-bg px-3 py-2 font-mono text-2xs leading-relaxed">
        {isLoading && !logs ? "loading…" : error ? <span className="text-danger">{(error as Error).message}</span> : logs?.output ? <span className={logs.exitCode !== 0 ? "text-warn" : ""}>{logs.output}</span> : <span className="text-subtle">(no output)</span>}
      </pre>
    </div>
  );
}
