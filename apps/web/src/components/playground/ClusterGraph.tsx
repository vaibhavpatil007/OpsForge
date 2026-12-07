"use client";
import { useMemo, useState } from "react";
import ReactFlow, { Background, Controls, Handle, MarkerType, Position, type Edge, type Node, type NodeProps } from "reactflow";
import { Box, Globe, Server, Waypoints } from "lucide-react";
import type { K8sNode, K8sPod, K8sResources, K8sService } from "@/lib/types";
import { cn } from "@/lib/cn";
import { Badge, Button } from "../ui";
import { ActionResult, useLabAction } from "../lab/ResourcePanels";
import { DescribeDialog, inNs, type NsFilter } from "../lab/K8sPanels";

type NodeData = { node: K8sNode | null; pods: number };
type PodData = { pod: K8sPod; selected: boolean };
type SvcData = { svc: K8sService; selected: boolean };
type IngData = { label: string; className: string | null };

const podColor = (p: K8sPod) => {
  if (p.terminating) return "text-subtle";
  const [r, t] = p.ready.split("/");
  if (p.status === "Running" && r === t) return "text-ok";
  if (p.status === "Succeeded") return "text-subtle";
  if (p.status === "Running" || p.status === "Pending" || p.status === "ContainerCreating") return "text-warn";
  return "text-danger";
};

function ClusterNodeHeader({ data }: NodeProps<NodeData>) {
  const n = data.node;
  return (
    <div className={cn("w-60 rounded-md border bg-panel px-3 py-2", !n ? "border-dashed border-warn/60" : n.ready ? "border-border" : "border-danger/60")}>
      <div className="flex items-center gap-1.5">
        <Server className={cn("h-3.5 w-3.5", !n ? "text-warn" : n.ready ? "text-ok" : "text-danger")} />
        <span className="truncate font-mono text-xs font-medium">{n ? n.name.replace("k3d-opsforge-", "") : "unscheduled"}</span>
        <span className="ml-auto text-2xs text-subtle">{data.pods} pods</span>
      </div>
      {n && (
        <div className="mt-1 flex flex-wrap gap-1">
          {n.roles.map((r) => <Badge key={r}>{r}</Badge>)}
          {!n.ready && <Badge tone="danger">NotReady</Badge>}
          {n.unschedulable && <Badge tone="warn">cordoned</Badge>}
          {n.taints.length > 0 && <Badge tone="warn">{n.taints.length} taint{n.taints.length > 1 ? "s" : ""}</Badge>}
        </div>
      )}
      {!n && <div className="mt-1 text-2xs text-warn">Pending – no node accepted these Pods</div>}
    </div>
  );
}

function PodNode({ data }: NodeProps<PodData>) {
  const p = data.pod;
  return (
    <div className={cn("w-60 rounded-md border bg-bg px-3 py-1.5 shadow-sm", data.selected ? "border-accent" : "border-border", p.terminating && "opacity-50")}>
      <Handle type="target" position={Position.Top} className="!h-1.5 !w-1.5 !border-0 !bg-subtle" />
      <div className="flex items-center gap-1.5">
        <Box className={cn("h-3.5 w-3.5 shrink-0", podColor(p))} />
        <span className="truncate font-mono text-2xs font-medium">{p.name}</span>
      </div>
      <div className="mt-0.5 flex gap-2 text-2xs text-muted">
        <span className="font-mono">{p.namespace}</span>
        <span className={podColor(p)}>{p.status}</span>
        <span>{p.ready}</span>
        {p.restarts > 0 && <span className="text-warn">↻{p.restarts}</span>}
      </div>
    </div>
  );
}

function ServiceNode({ data }: NodeProps<SvcData>) {
  const s = data.svc;
  return (
    <div className={cn("w-56 rounded-md border bg-panel px-3 py-2", data.selected ? "border-accent" : s.readyEndpoints === 0 && Object.keys(s.selector).length ? "border-danger/60" : "border-border")}>
      <Handle type="target" position={Position.Top} className="!h-1.5 !w-1.5 !border-0 !bg-subtle" />
      <div className="flex items-center gap-1.5">
        <Waypoints className="h-3.5 w-3.5 text-accent" />
        <span className="truncate font-mono text-xs font-medium">{s.name}</span>
        <span className="ml-auto text-2xs text-subtle">{s.type}</span>
      </div>
      <div className="mt-0.5 truncate font-mono text-2xs text-muted">
        {s.namespace} · {s.ports.map((p) => `${p.port}→${p.targetPort}${p.nodePort ? `/${p.nodePort}` : ""}`).join(", ")}
      </div>
      <div className={cn("text-2xs", s.readyEndpoints ? "text-ok" : "text-danger")}>{s.readyEndpoints} ready endpoint{s.readyEndpoints === 1 ? "" : "s"}</div>
      <Handle type="source" position={Position.Bottom} className="!h-1.5 !w-1.5 !border-0 !bg-subtle" />
    </div>
  );
}

function IngressNode({ data }: NodeProps<IngData>) {
  return (
    <div className="w-56 rounded-md border border-info/50 bg-panel px-3 py-2">
      <div className="flex items-center gap-1.5">
        <Globe className="h-3.5 w-3.5 text-info" />
        <span className="truncate font-mono text-xs">{data.label}</span>
      </div>
      <div className="text-2xs text-subtle">Ingress · class {data.className ?? "default"}</div>
      <Handle type="source" position={Position.Bottom} className="!h-1.5 !w-1.5 !border-0 !bg-info" />
    </div>
  );
}

const nodeTypes = { clusterNode: ClusterNodeHeader, pod: PodNode, service: ServiceNode, ingress: IngressNode };

const COL = 290;

/**
 * Cluster topology built from the lab cluster's API: one column per node with
 * its Pods, Services above them linked to their ready endpoints, and Ingress
 * routes linked to Services. Nothing is simulated.
 */
export function ClusterGraph({ sessionId, data, refresh, ns }: { sessionId: string; data: K8sResources; refresh(): void; ns: NsFilter }) {
  const [selected, setSelected] = useState<{ type: "pod" | "service"; key: string } | null>(null);
  const [describe, setDescribe] = useState<{ kind: string; namespace: string | null; name: string } | null>(null);
  const { run, last, busy, clear } = useLabAction(sessionId, refresh);

  const { nodes, edges } = useMemo(() => {
    const pods = data.pods.filter((p) => inNs(ns, p.namespace));
    const services = data.services.filter((s) => inNs(ns, s.namespace) && !(s.namespace === "default" && s.name === "kubernetes"));
    const ingresses = data.ingresses.filter((i) => inNs(ns, i.namespace));
    const columns: (K8sNode | null)[] = [...data.nodes];
    if (pods.some((p) => !p.node)) columns.push(null);
    const n: Node[] = [];
    const e: Edge[] = [];

    const svcY = ingresses.length ? 130 : 0;
    const nodeY = svcY + (services.length ? 150 : 0);
    columns.forEach((cn_, ci) => {
      const colPods = pods.filter((p) => (cn_ ? p.node === cn_.name : !p.node));
      n.push({ id: `node:${cn_?.name ?? "pending"}`, type: "clusterNode", position: { x: ci * COL, y: nodeY }, data: { node: cn_, pods: colPods.length }, draggable: false, selectable: false });
      colPods.forEach((p, pi) => {
        const key = `${p.namespace}/${p.name}`;
        n.push({ id: `pod:${key}`, type: "pod", position: { x: ci * COL, y: nodeY + 90 + pi * 62 }, data: { pod: p, selected: selected?.type === "pod" && selected.key === key } });
      });
    });
    const width = Math.max(1, columns.length) * COL;
    const svcStep = services.length > 1 ? Math.min(COL, (width - COL) / (services.length - 1)) : 0;
    services.forEach((s, si) => {
      const key = `${s.namespace}/${s.name}`;
      n.push({ id: `svc:${key}`, type: "service", position: { x: si * svcStep, y: svcY }, data: { svc: s, selected: selected?.type === "service" && selected.key === key } });
      for (const podName of s.endpointPods) {
        if (!pods.some((p) => p.namespace === s.namespace && p.name === podName)) continue;
        e.push({ id: `e:${key}:${podName}`, source: `svc:${key}`, target: `pod:${s.namespace}/${podName}`, style: { stroke: "rgb(var(--ok))", strokeWidth: 1.2 }, markerEnd: { type: MarkerType.ArrowClosed, width: 12, height: 12 } });
      }
    });
    let ii = 0;
    for (const ing of ingresses)
      for (const r of ing.rules)
        for (const p of r.paths) {
          const id = `ing:${ing.namespace}/${ing.name}/${r.host}${p.path}`;
          n.push({ id, type: "ingress", position: { x: ii++ * COL, y: 0 }, data: { label: `${r.host}${p.path}`, className: ing.className } });
          if (services.some((s) => s.namespace === ing.namespace && s.name === p.service))
            e.push({ id: `e:${id}`, source: id, target: `svc:${ing.namespace}/${p.service}`, label: `:${p.port}`, labelStyle: { fontSize: 10 }, style: { stroke: "rgb(var(--info))" }, markerEnd: { type: MarkerType.ArrowClosed, width: 12, height: 12 } });
        }
    return { nodes: n, edges: e };
  }, [data, ns, selected]);

  const selPod = selected?.type === "pod" ? data.pods.find((p) => `${p.namespace}/${p.name}` === selected.key) : null;
  const selSvc = selected?.type === "service" ? data.services.find((s) => `${s.namespace}/${s.name}` === selected.key) : null;

  return (
    <div className="flex h-full">
      <div className="min-w-0 flex-1">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          fitView
          minZoom={0.2}
          proOptions={{ hideAttribution: true }}
          onNodeClick={(_, node) => {
            if (node.id.startsWith("pod:")) setSelected({ type: "pod", key: node.id.slice(4) });
            else if (node.id.startsWith("svc:")) setSelected({ type: "service", key: node.id.slice(4) });
          }}
          onPaneClick={() => setSelected(null)}
        >
          <Background gap={20} size={1} />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>
      <aside className="w-72 shrink-0 overflow-y-auto border-l border-border bg-panel p-3 text-xs">
        <DescribeDialog sessionId={sessionId} target={describe} onClose={() => setDescribe(null)} />
        <ActionResult last={last} onClose={clear} />
        {selPod ? (
          <div className="space-y-2">
            <div className="font-mono text-xs font-medium">{selPod.name}</div>
            <div className="text-2xs text-muted">
              {selPod.namespace} · {selPod.status} · ready {selPod.ready} · node {selPod.node ?? "none"} · IP {selPod.ip ?? "—"}
            </div>
            {selPod.owner && <div className="text-2xs text-muted">owned by {selPod.owner.kind}/{selPod.owner.name}</div>}
            <div className="label mt-2">Containers</div>
            {selPod.containers.map((c) => (
              <div key={c.name} className="rounded border border-border bg-bg px-2 py-1.5 font-mono text-2xs">
                <div>{c.name} <span className={c.ready ? "text-ok" : "text-warn"}>{c.state}{c.reason ? ` (${c.reason})` : ""}</span></div>
                <div className="truncate text-subtle">{c.image}</div>
                {c.lastTermination && <div className="text-warn">last: {c.lastTermination}</div>}
              </div>
            ))}
            <div className="label mt-2">Labels</div>
            <div className="flex flex-wrap gap-1">{Object.entries(selPod.labels).map(([k, v]) => <Badge key={k}>{k}={v}</Badge>)}</div>
            <div className="flex gap-1.5 pt-2">
              <Button size="xs" onClick={() => setDescribe({ kind: "pod", namespace: selPod.namespace, name: selPod.name })}>describe / YAML</Button>
              <Button size="xs" variant="danger" disabled={busy || selPod.terminating} onClick={() => confirm(`kubectl delete pod ${selPod.name}?`) && run({ type: "pod.delete", namespace: selPod.namespace, name: selPod.name })}>
                Delete pod
              </Button>
            </div>
          </div>
        ) : selSvc ? (
          <div className="space-y-2">
            <div className="font-mono text-xs font-medium">{selSvc.name}</div>
            <div className="text-2xs text-muted">{selSvc.namespace} · {selSvc.type} · {selSvc.clusterIP}</div>
            <div className="label mt-2">Selector</div>
            <div className="flex flex-wrap gap-1">{Object.entries(selSvc.selector).map(([k, v]) => <Badge key={k}>{k}={v}</Badge>)}</div>
            <div className="label mt-2">Endpoints</div>
            <div className="font-mono text-2xs text-muted">{selSvc.endpointPods.join(", ") || "none – the selector matches no ready Pod"}</div>
            <Button size="xs" className="mt-2" onClick={() => setDescribe({ kind: "service", namespace: selSvc.namespace, name: selSvc.name })}>describe / YAML</Button>
          </div>
        ) : (
          <div className="space-y-2 text-2xs text-muted">
            <p>Columns are the cluster's nodes; boxes are Pods placed on them by the scheduler. Services sit above, with an arrow to every <span className="text-ok">ready endpoint</span>; Ingress routes are at the top.</p>
            <p>Click a Pod or Service for details. Changes you make in the terminal show up within a few seconds.</p>
          </div>
        )}
      </aside>
    </div>
  );
}
