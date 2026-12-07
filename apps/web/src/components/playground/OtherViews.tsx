"use client";
import { useMemo, useState } from "react";
import useSWR from "swr";
import ReactFlow, { Background, Controls, Handle, Position, type Edge, type Node, type NodeProps } from "reactflow";
import { Box, Database, HardDrive } from "lucide-react";
import type { DockerResources, LabContainer, LabImage, LabVolume } from "@/lib/types";
import { bytes, ago } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Badge, EmptyState, Spinner, StatusDot } from "../ui";

/* ───────────── Containers ───────────── */

interface Stat { Name: string; CPUPerc: string; MemUsage: string; MemPerc: string; NetIO: string; PIDs: string }

export function ContainerBoard({ sessionId, data }: { sessionId: string; data: DockerResources }) {
  const { data: stats } = useSWR<Stat[]>(`/api/sessions/${sessionId}/resources/container-stats?id=all`, { refreshInterval: 5000 });
  const byName = new Map((stats ?? []).map((s) => [s.Name, s]));
  const columns: { title: string; match(c: LabContainer): boolean; tone: "ok" | "warn" | "neutral" | "danger" }[] = [
    { title: "Created", match: (c) => c.state === "created", tone: "neutral" },
    { title: "Running", match: (c) => c.state === "running" || c.state === "restarting" || c.state === "paused", tone: "ok" },
    { title: "Exited", match: (c) => c.state === "exited" || c.state === "dead", tone: "danger" },
  ];
  if (!data.containers.length) return <EmptyState icon={<Box className="h-6 w-6" />} title="No containers yet">Run one in the terminal – it appears here with live resource usage.</EmptyState>;
  return (
    <div className="grid h-full min-h-0 grid-cols-3 gap-3 overflow-y-auto p-4">
      {columns.map((col) => {
        const list = data.containers.filter(col.match);
        return (
          <div key={col.title} className="min-w-0">
            <div className="mb-2 flex items-center gap-2 text-xs font-medium">
              <StatusDot tone={col.tone} /> {col.title} <span className="text-subtle">{list.length}</span>
            </div>
            <div className="space-y-2">
              {list.map((c) => {
                const s = byName.get(c.name);
                return (
                  <div key={c.id} className="card p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-mono text-xs font-medium">{c.name}</span>
                      {c.health && <Badge tone={c.health === "healthy" ? "ok" : c.health === "unhealthy" ? "danger" : "warn"}>{c.health}</Badge>}
                    </div>
                    <div className="mt-0.5 truncate font-mono text-2xs text-subtle">{c.image}</div>
                    {c.state === "running" && s && (
                      <div className="mt-2 grid grid-cols-2 gap-2 text-2xs">
                        <div><div className="text-subtle">CPU</div><div className="font-mono">{s.CPUPerc}</div></div>
                        <div><div className="text-subtle">Memory</div><div className="font-mono">{s.MemUsage.split(" / ")[0]}</div></div>
                        <div><div className="text-subtle">Net I/O</div><div className="font-mono">{s.NetIO}</div></div>
                        <div><div className="text-subtle">PIDs</div><div className="font-mono">{s.PIDs}</div></div>
                      </div>
                    )}
                    {c.state === "exited" && <div className="mt-2 text-2xs text-danger">exit code {c.exitCode}</div>}
                    <div className="mt-2 flex flex-wrap gap-1 text-2xs text-muted">
                      {c.ports.map((p) => <span key={p.containerPort + p.hostPort} className="font-mono">:{p.hostPort}→{p.containerPort}</span>)}
                      {c.restartCount > 0 && <span className="text-warn">restarts {c.restartCount}</span>}
                      {c.memoryLimit > 0 && <span>mem limit {bytes(c.memoryLimit, 0)}</span>}
                      {c.nanoCpus > 0 && <span>cpus {c.nanoCpus / 1e9}</span>}
                      <span>user {c.user}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ───────────── Images ───────────── */

interface HistoryRow { ID: string; CreatedBy: string; Size: string; CreatedSince: string }
interface Df { Type: string; TotalCount: string; Active: string; Size: string; Reclaimable: string }

export function ImageExplorer({ sessionId, data }: { sessionId: string; data: DockerResources }) {
  const [sel, setSel] = useState<LabImage | null>(data.images.find((i) => i.tags.length) ?? null);
  const ref = sel ? sel.tags[0] ?? sel.id : null;
  const { data: history, isLoading } = useSWR<HistoryRow[]>(ref ? `/api/sessions/${sessionId}/resources/image-history?id=${encodeURIComponent(ref)}` : null);
  const { data: df } = useSWR<Df[]>(`/api/sessions/${sessionId}/resources/disk-usage?id=all`, { refreshInterval: 15_000 });

  // Images sharing base layers = dependency relationships.
  const shared = useMemo(() => {
    if (!sel) return [];
    return data.images
      .filter((i) => i.id !== sel.id)
      .map((i) => {
        let n = 0;
        while (n < i.layerDigests.length && n < sel.layerDigests.length && i.layerDigests[n] === sel.layerDigests[n]) n++;
        return { img: i, n };
      })
      .filter((x) => x.n > 0)
      .sort((a, b) => b.n - a.n);
  }, [sel, data.images]);

  const toBytes = (s: string) => {
    const m = s.match(/^([\d.]+)\s*([kMG]?B)$/i);
    if (!m) return 0;
    return Number(m[1]) * ({ b: 1, kb: 1e3, mb: 1e6, gb: 1e9 } as Record<string, number>)[m[2].toLowerCase()];
  };
  const layers = (history ?? []).slice().reverse();
  const maxLayer = Math.max(1, ...layers.map((l) => toBytes(l.Size)));

  if (!data.images.length) return <EmptyState title="No images yet">Pull or build an image to explore its layers.</EmptyState>;
  return (
    <div className="flex h-full min-h-0">
      <div className="w-72 shrink-0 overflow-y-auto border-r border-border">
        {data.images.map((i) => (
          <button key={i.id} onClick={() => setSel(i)} className={cn("block w-full border-b border-border px-3 py-2 text-left hover:bg-raised/50", sel?.id === i.id && "bg-raised")}>
            <div className="truncate font-mono text-xs">{i.tags[0] ?? "<none>"}</div>
            <div className="mt-0.5 flex gap-2 text-2xs text-muted">
              <span>{bytes(i.sizeBytes)}</span>
              <span>{i.layers} layers</span>
              <span>{ago(i.createdAt)}</span>
            </div>
          </button>
        ))}
        {df && (
          <div className="p-3">
            <div className="label mb-1.5">Disk usage (docker system df)</div>
            {df.map((d) => (
              <div key={d.Type} className="flex justify-between py-0.5 text-2xs">
                <span className="text-muted">{d.Type}</span>
                <span className="font-mono">{d.Size} <span className="text-subtle">({d.Reclaimable} reclaimable)</span></span>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1 overflow-y-auto p-4">
        {sel && (
          <>
            <div className="flex flex-wrap items-baseline gap-3">
              <h3 className="font-mono text-sm font-semibold">{sel.tags.join(", ") || sel.id}</h3>
              <span className="text-xs text-muted">{bytes(sel.sizeBytes)}</span>
              <Badge tone={sel.user === "root" ? "warn" : "ok"}>user: {sel.user}</Badge>
            </div>
            <div className="mt-1 font-mono text-2xs text-muted">
              {sel.entrypoint && <>ENTRYPOINT {JSON.stringify(sel.entrypoint)} · </>}CMD {JSON.stringify(sel.cmd)} {sel.exposedPorts.length > 0 && <>· EXPOSE {sel.exposedPorts.join(" ")}</>}
            </div>
            <div className="label mb-2 mt-5">Layers (bottom = base) · from docker history</div>
            {isLoading ? (
              <Spinner />
            ) : (
              <div className="space-y-1">
                {layers.map((l, i) => {
                  const b = toBytes(l.Size);
                  const instr = l.CreatedBy.replace(/^\/bin\/sh -c #\(nop\)\s*/, "").replace(/^\/bin\/sh -c /, "RUN ").replace(/\s+# buildkit$/, "");
                  return (
                    <div key={i} className="grid grid-cols-[1fr_200px] items-center gap-3 rounded border border-border bg-bg px-2.5 py-1.5">
                      <div className="truncate font-mono text-2xs" title={l.CreatedBy}>{instr}</div>
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-raised">
                          <div className={cn("h-full rounded-full", b ? "bg-accent" : "bg-transparent")} style={{ width: `${(b / maxLayer) * 100}%` }} />
                        </div>
                        <span className="w-16 text-right font-mono text-2xs text-muted">{l.Size}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            <div className="label mb-2 mt-5">Shares base layers with</div>
            {shared.length === 0 ? (
              <div className="text-2xs text-subtle">No other local image shares layers with this one.</div>
            ) : (
              <ul className="space-y-1">
                {shared.map(({ img, n }) => (
                  <li key={img.id} className="flex justify-between text-2xs">
                    <span className="font-mono">{img.tags[0] ?? img.id}</span>
                    <span className="text-muted">{n} shared layer{n > 1 ? "s" : ""}</span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/* ───────────── Volumes ───────────── */

function VolNode({ data }: NodeProps<{ v: LabVolume }>) {
  return (
    <div className="w-52 rounded-md border border-border bg-panel px-3 py-2">
      <Handle type="target" position={Position.Left} className="!h-1.5 !w-1.5 !border-0 !bg-subtle" />
      <div className="flex items-center gap-1.5"><Database className="h-3.5 w-3.5 text-warn" /><span className="truncate font-mono text-xs">{data.v.name}</span></div>
      <div className="mt-0.5 text-2xs text-muted">{data.v.driver} · {bytes(data.v.sizeBytes)}</div>
    </div>
  );
}
function BindNode({ data }: NodeProps<{ path: string; type: string }>) {
  return (
    <div className="w-52 rounded-md border border-dashed border-border bg-panel px-3 py-2">
      <Handle type="target" position={Position.Left} className="!h-1.5 !w-1.5 !border-0 !bg-subtle" />
      <div className="flex items-center gap-1.5"><HardDrive className="h-3.5 w-3.5 text-info" /><span className="truncate font-mono text-xs">{data.path}</span></div>
      <div className="mt-0.5 text-2xs text-muted">{data.type === "tmpfs" ? "tmpfs (memory, not persisted)" : "bind mount (host path)"}</div>
    </div>
  );
}
function CtrNode({ data }: NodeProps<{ c: LabContainer }>) {
  return (
    <div className={cn("w-48 rounded-md border border-border bg-bg px-3 py-2", data.c.state !== "running" && "opacity-60")}>
      <div className="flex items-center gap-1.5"><Box className={cn("h-3.5 w-3.5", data.c.state === "running" ? "text-ok" : "text-subtle")} /><span className="truncate font-mono text-xs">{data.c.name}</span></div>
      <div className="mt-0.5 text-2xs text-muted">{data.c.state}</div>
      <Handle type="source" position={Position.Right} className="!h-1.5 !w-1.5 !border-0 !bg-subtle" />
    </div>
  );
}
const volTypes = { vol: VolNode, bind: BindNode, ctr: CtrNode };

export function VolumeGraph({ data }: { data: DockerResources }) {
  const { nodes, edges } = useMemo(() => {
    const nodes: Node[] = [];
    const edges: Edge[] = [];
    const withMounts = data.containers.filter((c) => c.mounts.length);
    withMounts.forEach((c, i) => nodes.push({ id: `c:${c.name}`, type: "ctr", position: { x: 0, y: i * 90 }, data: { c } }));
    data.volumes.forEach((v, i) => nodes.push({ id: `v:${v.name}`, type: "vol", position: { x: 380, y: i * 90 }, data: { v } }));
    let extra = data.volumes.length;
    const binds = new Map<string, string>();
    for (const c of withMounts) {
      for (const m of c.mounts) {
        let target: string;
        if (m.type === "volume") target = `v:${m.source}`;
        else {
          const key = `${m.type}:${m.type === "tmpfs" ? c.name + m.destination : m.source}`;
          if (!binds.has(key)) {
            binds.set(key, `b:${key}`);
            nodes.push({ id: `b:${key}`, type: "bind", position: { x: 380, y: extra++ * 90 }, data: { path: m.type === "tmpfs" ? m.destination : m.source, type: m.type } });
          }
          target = binds.get(key)!;
        }
        edges.push({
          id: `${c.name}->${target}->${m.destination}`,
          source: `c:${c.name}`,
          target,
          label: `${m.destination}${m.rw ? "" : " (ro)"}`,
          labelStyle: { fontSize: 10, fill: "rgb(var(--muted))", fontFamily: "var(--font-mono)" },
          labelBgStyle: { fill: "rgb(var(--bg))" },
          style: { stroke: m.type === "volume" ? "rgb(var(--warn))" : "rgb(var(--info))", strokeDasharray: m.rw ? undefined : "4 3" },
        });
      }
    }
    return { nodes, edges };
  }, [data]);

  if (!nodes.length) return <EmptyState icon={<Database className="h-6 w-6" />} title="No volumes or mounts yet">Create a volume or start a container with -v / --mount / --tmpfs.</EmptyState>;
  return (
    <ReactFlow nodes={nodes} edges={edges} nodeTypes={volTypes} fitView fitViewOptions={{ padding: 0.2 }} proOptions={{ hideAttribution: true }}>
      <Background gap={20} size={1} color="rgb(var(--border))" />
      <Controls showInteractive={false} />
    </ReactFlow>
  );
}
