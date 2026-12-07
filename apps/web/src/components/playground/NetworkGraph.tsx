"use client";
import { useMemo, useState } from "react";
import ReactFlow, { Background, Controls, Handle, MarkerType, Position, type Edge, type Node, type NodeProps } from "reactflow";
import { Box, Globe, Network as NetIcon } from "lucide-react";
import type { DockerResources, LabContainer, LabNetwork } from "@/lib/types";
import { cn } from "@/lib/cn";
import { Button } from "../ui";
import { ActionResult, useLabAction } from "../lab/ResourcePanels";

type NetData = { net: LabNetwork; selected: boolean };
type CtrData = { c: LabContainer; selected: boolean };

function NetworkNode({ data }: NodeProps<NetData>) {
  const n = data.net;
  return (
    <div className={cn("w-56 rounded-md border bg-panel px-3 py-2 shadow-sm", data.selected ? "border-accent" : n.internal ? "border-warn/50" : "border-border")}>
      <Handle type="target" position={Position.Top} className="!h-1.5 !w-1.5 !border-0 !bg-subtle" />
      <div className="flex items-center gap-1.5">
        <NetIcon className="h-3.5 w-3.5 text-accent" />
        <span className="truncate font-mono text-xs font-medium">{n.name}</span>
      </div>
      <div className="mt-1 flex flex-wrap gap-x-2 text-2xs text-muted">
        <span>{n.driver}</span>
        {n.subnets[0] && <span className="font-mono">{n.subnets[0]}</span>}
        {n.internal && <span className="text-warn">internal</span>}
      </div>
    </div>
  );
}

function ContainerNode({ data }: NodeProps<CtrData>) {
  const c = data.c;
  const running = c.state === "running";
  return (
    <div className={cn("w-52 rounded-md border bg-bg px-3 py-2 shadow-sm", data.selected ? "border-accent" : "border-border", !running && "opacity-60")}>
      <div className="flex items-center gap-1.5">
        <Box className={cn("h-3.5 w-3.5", running ? "text-ok" : "text-subtle")} />
        <span className="truncate font-mono text-xs font-medium">{c.name}</span>
      </div>
      <div className="mt-0.5 truncate font-mono text-2xs text-subtle">{c.image}</div>
      {c.ports.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-1">
          {c.ports.map((p) => (
            <span key={p.containerPort + p.hostPort} className="rounded bg-accent/10 px-1 font-mono text-2xs text-accent">
              :{p.hostPort}→{p.containerPort}
            </span>
          ))}
        </div>
      )}
      <Handle type="source" position={Position.Bottom} className="!h-1.5 !w-1.5 !border-0 !bg-subtle" />
    </div>
  );
}

function HostNode() {
  return (
    <div className="flex w-40 items-center gap-1.5 rounded-md border border-dashed border-border bg-panel px-3 py-2 text-xs">
      <Globe className="h-3.5 w-3.5 text-info" /> lab host ports
      <Handle type="target" position={Position.Bottom} className="!h-1.5 !w-1.5 !border-0 !bg-info" />
    </div>
  );
}

const nodeTypes = { network: NetworkNode, container: ContainerNode, host: HostNode };

/**
 * Topology built from `docker inspect` of the learner's real engine: containers
 * (top), networks (bottom), an edge per attachment labelled with the container's
 * IP, and published ports linked to the lab host.
 */
export function NetworkGraph({ sessionId, data, refresh, showBuiltin }: { sessionId: string; data: DockerResources; refresh(): void; showBuiltin: boolean }) {
  const [selected, setSelected] = useState<{ kind: "network" | "container"; id: string } | null>(null);
  const { run, last, busy, clear } = useLabAction(sessionId, refresh);
  const [newNet, setNewNet] = useState({ name: "", driver: "bridge", internal: false, subnet: "" });
  const [link, setLink] = useState({ container: "", network: "", alias: "" });

  const nets = data.networks.filter((n) => showBuiltin || !n.builtin || n.containers.length > 0);
  const ctrs = data.containers;

  const { nodes, edges } = useMemo(() => {
    const nodes: Node[] = [];
    const edges: Edge[] = [];
    const colW = 250;
    const anyPorts = ctrs.some((c) => c.ports.length);
    if (anyPorts) nodes.push({ id: "host", type: "host", position: { x: 0, y: 0 }, data: {}, draggable: true });
    ctrs.forEach((c, i) => {
      nodes.push({ id: `c:${c.name}`, type: "container", position: { x: i * colW, y: anyPorts ? 120 : 0 }, data: { c, selected: selected?.kind === "container" && selected.id === c.name } });
      if (c.ports.length) {
        edges.push({ id: `p:${c.name}`, source: `c:${c.name}`, target: "host", animated: c.state === "running", style: { stroke: "rgb(var(--info))", strokeDasharray: "4 3" }, label: c.ports.map((p) => p.hostPort).join(","), labelStyle: { fontSize: 10, fill: "rgb(var(--info))" }, labelBgStyle: { fill: "rgb(var(--bg))" } });
      }
    });
    const netY = (anyPorts ? 120 : 0) + 200;
    nets.forEach((n, i) => {
      const offset = Math.max(0, (ctrs.length - nets.length) * colW) / 2;
      nodes.push({ id: `n:${n.name}`, type: "network", position: { x: offset + i * (colW + 20), y: netY }, data: { net: n, selected: selected?.kind === "network" && selected.id === n.name } });
    });
    for (const c of ctrs) {
      for (const cn of c.networks) {
        if (!nets.some((n) => n.name === cn.name)) continue;
        edges.push({
          id: `e:${c.name}:${cn.name}`,
          source: `c:${c.name}`,
          target: `n:${cn.name}`,
          label: cn.ip || undefined,
          labelStyle: { fontSize: 10, fill: "rgb(var(--muted))", fontFamily: "var(--font-mono)" },
          labelBgStyle: { fill: "rgb(var(--bg))" },
          style: { stroke: c.state === "running" ? "rgb(var(--accent))" : "rgb(var(--subtle))" },
          markerEnd: { type: MarkerType.ArrowClosed, color: "rgb(var(--accent))" },
        });
      }
    }
    return { nodes, edges };
  }, [ctrs, nets, selected]);

  const selNet = selected?.kind === "network" ? data.networks.find((n) => n.name === selected.id) : null;
  const selCtr = selected?.kind === "container" ? data.containers.find((c) => c.name === selected.id) : null;

  return (
    <div className="flex h-full min-h-0">
      <div className="relative min-w-0 flex-1">
        {ctrs.length === 0 && nets.length === 0 ? (
          <div className="flex h-full items-center justify-center text-xs text-muted">Nothing to show yet – create a network or run a container.</div>
        ) : (
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            fitView
            fitViewOptions={{ padding: 0.2 }}
            minZoom={0.3}
            proOptions={{ hideAttribution: true }}
            onNodeClick={(_, n) => {
              if (n.id.startsWith("n:")) setSelected({ kind: "network", id: n.id.slice(2) });
              else if (n.id.startsWith("c:")) setSelected({ kind: "container", id: n.id.slice(2) });
            }}
            onPaneClick={() => setSelected(null)}
          >
            <Background gap={20} size={1} color="rgb(var(--border))" />
            <Controls showInteractive={false} />
          </ReactFlow>
        )}
      </div>

      <aside className="w-72 shrink-0 overflow-y-auto border-l border-border bg-panel">
        <ActionResult last={last} onClose={clear} />
        {selNet && (
          <div className="border-b border-border p-3">
            <div className="label mb-2">Network · {selNet.name}</div>
            <dl className="grid grid-cols-[70px_1fr] gap-y-1 text-2xs">
              <dt className="text-subtle">Driver</dt><dd>{selNet.driver} ({selNet.scope})</dd>
              <dt className="text-subtle">Subnet</dt><dd className="font-mono">{selNet.subnets.join(", ") || "—"}</dd>
              <dt className="text-subtle">Gateway</dt><dd className="font-mono">{selNet.gateways.join(", ") || "—"}</dd>
              <dt className="text-subtle">Internal</dt><dd>{String(selNet.internal)}</dd>
              <dt className="text-subtle">ID</dt><dd className="font-mono">{selNet.id}</dd>
            </dl>
            <div className="mt-2 space-y-0.5">
              {selNet.containers.map((c) => (
                <div key={c.id} className="flex justify-between font-mono text-2xs"><span>{c.name}</span><span className="text-muted">{c.ipv4}</span></div>
              ))}
            </div>
            {!selNet.builtin && (
              <Button size="xs" variant="danger" className="mt-3" disabled={busy} onClick={() => confirm(`docker network rm ${selNet.name}?`) && run({ type: "network.remove", name: selNet.name })}>
                Remove network
              </Button>
            )}
          </div>
        )}
        {selCtr && (
          <div className="border-b border-border p-3">
            <div className="label mb-2">Container · {selCtr.name}</div>
            <div className="space-y-2 text-2xs">
              {selCtr.networks.map((n) => (
                <div key={n.name} className="rounded border border-border bg-bg p-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-medium">{n.name}</span>
                    {!["host", "none"].includes(n.name) && (
                      <button className="text-subtle hover:text-danger" disabled={busy} onClick={() => run({ type: "network.disconnect", network: n.name, container: selCtr.name })}>
                        disconnect
                      </button>
                    )}
                  </div>
                  <div className="mt-1 font-mono text-muted">eth · {n.ip || "no IP"} · {n.mac || "—"}</div>
                  {n.aliases.length > 0 && <div className="mt-0.5 text-muted">DNS: {n.aliases.join(", ")}</div>}
                </div>
              ))}
              {selCtr.ports.length > 0 && <div className="text-muted">Published: {selCtr.ports.map((p) => `${p.hostIp}:${p.hostPort}→${p.containerPort}`).join(", ")}</div>}
            </div>
          </div>
        )}

        <div className="border-b border-border p-3">
          <div className="label mb-2">Create network</div>
          <input className="input h-7 text-xs" placeholder="name" value={newNet.name} onChange={(e) => setNewNet({ ...newNet, name: e.target.value })} />
          <div className="mt-1.5 flex gap-1.5">
            <select className="input h-7 py-0 text-xs" value={newNet.driver} onChange={(e) => setNewNet({ ...newNet, driver: e.target.value })}>
              <option value="bridge">bridge</option>
              <option value="overlay">overlay (swarm)</option>
              <option value="macvlan">macvlan</option>
            </select>
            <input className="input h-7 text-xs" placeholder="subnet (opt.)" value={newNet.subnet} onChange={(e) => setNewNet({ ...newNet, subnet: e.target.value })} />
          </div>
          <label className="mt-1.5 flex items-center gap-1.5 text-2xs text-muted">
            <input type="checkbox" checked={newNet.internal} onChange={(e) => setNewNet({ ...newNet, internal: e.target.checked })} /> internal (no external access)
          </label>
          <Button
            size="xs"
            className="mt-2 w-full"
            disabled={!newNet.name || busy}
            onClick={() => {
              void run({ type: "network.create", name: newNet.name, driver: newNet.driver, internal: newNet.internal, subnet: newNet.subnet || undefined });
              setNewNet({ name: "", driver: "bridge", internal: false, subnet: "" });
            }}
          >
            docker network create
          </Button>
        </div>

        <div className="p-3">
          <div className="label mb-2">Connect container</div>
          <select className="input h-7 py-0 text-xs" value={link.container} onChange={(e) => setLink({ ...link, container: e.target.value })}>
            <option value="">container…</option>
            {ctrs.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
          </select>
          <select className="input mt-1.5 h-7 py-0 text-xs" value={link.network} onChange={(e) => setLink({ ...link, network: e.target.value })}>
            <option value="">network…</option>
            {data.networks.filter((n) => !["host", "none"].includes(n.name)).map((n) => <option key={n.id} value={n.name}>{n.name}</option>)}
          </select>
          <input className="input mt-1.5 h-7 text-xs" placeholder="alias (optional)" value={link.alias} onChange={(e) => setLink({ ...link, alias: e.target.value })} />
          <Button size="xs" className="mt-2 w-full" disabled={!link.container || !link.network || busy} onClick={() => void run({ type: "network.connect", network: link.network, container: link.container, alias: link.alias || undefined })}>
            docker network connect
          </Button>
          <p className="mt-3 text-2xs text-subtle">Every action runs the shown Docker command inside your lab. The graph refreshes from the engine every few seconds – changes you make in the terminal appear here too.</p>
        </div>
      </aside>
    </div>
  );
}
