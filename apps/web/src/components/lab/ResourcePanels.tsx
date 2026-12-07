"use client";
import { useState } from "react";
import useSWR from "swr";
import { Play, RotateCw, Square, Trash2 } from "lucide-react";
import { post } from "@/lib/api";
import { bytes, ago } from "@/lib/format";
import type { DockerResources, LabContainer } from "@/lib/types";
import { cn } from "@/lib/cn";
import { Badge, EmptyState, StatusDot, LoadingBlock } from "../ui";

export function useResources(sessionId: string | null, enabled: boolean) {
  return useSWR<DockerResources>(sessionId && enabled ? `/api/sessions/${sessionId}/resources` : null, { refreshInterval: 5000, keepPreviousData: true });
}

function EngineDown({ r }: { r: DockerResources }) {
  return (
    <div className="m-4 rounded-md border border-warn/30 bg-warn/10 px-3 py-2.5 text-xs text-warn">
      {r.engine.error ?? "The lab's Docker Engine is not responding."}
    </div>
  );
}

const stateTone = (c: LabContainer) => (c.state === "running" ? (c.health === "unhealthy" ? "warn" : "ok") : c.state === "restarting" ? "warn" : c.state === "exited" && c.exitCode !== 0 ? "danger" : "neutral");

/** Runs an explicit, user-clicked action in the lab and shows the equivalent CLI command. */
export function useLabAction(sessionId: string, after?: () => void) {
  const [last, setLast] = useState<{ command: string; output: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (action: Record<string, unknown>) => {
    setBusy(true);
    try {
      const r = await post<{ command: string; exitCode: number; output: string }>(`/api/sessions/${sessionId}/actions`, action);
      setLast({ command: r.command, output: r.output, ok: r.exitCode === 0 });
    } catch (e) {
      setLast({ command: String(action.type), output: (e as Error).message, ok: false });
    } finally {
      setBusy(false);
      after?.();
    }
  };
  return { run, last, busy, clear: () => setLast(null) };
}

export function ActionResult({ last, onClose }: { last: { command: string; output: string; ok: boolean } | null; onClose(): void }) {
  if (!last) return null;
  return (
    <div className={cn("mx-3 mt-3 rounded-md border px-3 py-2 font-mono text-2xs", last.ok ? "border-border bg-bg" : "border-danger/30 bg-danger/10")}>
      <div className="flex items-start justify-between gap-2">
        <span>
          <span className="text-subtle">$ </span>
          {last.command}
        </span>
        <button onClick={onClose} className="text-subtle hover:text-fg">
          ×
        </button>
      </div>
      {last.output && <div className={cn("mt-1 whitespace-pre-wrap", last.ok ? "text-muted" : "text-danger")}>{last.output.slice(0, 600)}</div>}
    </div>
  );
}

export function ContainersPanel({ sessionId, data, refresh }: { sessionId: string; data?: DockerResources; refresh(): void }) {
  const { run, last, busy, clear } = useLabAction(sessionId, refresh);
  if (!data) return <LoadingBlock label="Loading resources…" />;
  if (!data.engine.up) return <EngineDown r={data} />;
  return (
    <div className="h-full overflow-y-auto">
      <ActionResult last={last} onClose={clear} />
      {data.containers.length === 0 ? (
        <EmptyState title="No containers">Containers you create in the terminal appear here within a few seconds.</EmptyState>
      ) : (
        <table className="w-full text-xs">
          <thead className="sticky top-0 bg-panel text-left text-2xs text-subtle">
            <tr>
              <th className="px-3 py-2 font-medium">Name</th>
              <th className="px-3 py-2 font-medium">Image</th>
              <th className="px-3 py-2 font-medium">State</th>
              <th className="px-3 py-2 font-medium">Ports</th>
              <th className="px-3 py-2 font-medium">Networks</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {data.containers.map((c) => (
              <tr key={c.id} className="group hover:bg-raised/40">
                <td className="px-3 py-2">
                  <div className="flex items-center gap-2">
                    <StatusDot tone={stateTone(c)} />
                    <span className="font-mono">{c.name}</span>
                  </div>
                  {c.composeProject && <div className="ml-4 text-2xs text-subtle">compose: {c.composeProject}/{c.composeService}</div>}
                </td>
                <td className="max-w-[160px] truncate px-3 py-2 font-mono text-2xs text-muted">{c.image}</td>
                <td className="px-3 py-2">
                  <span className="text-2xs">{c.state === "exited" ? `exited (${c.exitCode})` : c.state}</span>
                  {c.health && <Badge tone={c.health === "healthy" ? "ok" : c.health === "unhealthy" ? "danger" : "warn"} className="ml-1.5">{c.health}</Badge>}
                  {c.restartCount > 0 && <span className="ml-1.5 text-2xs text-warn">↻{c.restartCount}</span>}
                </td>
                <td className="px-3 py-2 font-mono text-2xs text-muted">{c.ports.map((p) => `${p.hostPort}→${p.containerPort}`).join(", ") || "—"}</td>
                <td className="px-3 py-2 text-2xs text-muted">{c.networks.map((n) => `${n.name}${n.ip ? ` ${n.ip}` : ""}`).join(", ") || "—"}</td>
                <td className="px-3 py-2">
                  <div className="flex justify-end gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                    {c.state === "running" ? (
                      <>
                        <IconBtn title={`docker restart ${c.name}`} disabled={busy} onClick={() => run({ type: "container.restart", name: c.name })}><RotateCw className="h-3 w-3" /></IconBtn>
                        <IconBtn title={`docker stop ${c.name}`} disabled={busy} onClick={() => run({ type: "container.stop", name: c.name })}><Square className="h-3 w-3" /></IconBtn>
                      </>
                    ) : (
                      <IconBtn title={`docker start ${c.name}`} disabled={busy} onClick={() => run({ type: "container.start", name: c.name })}><Play className="h-3 w-3" /></IconBtn>
                    )}
                    <IconBtn title={`docker rm -f ${c.name}`} disabled={busy} danger onClick={() => confirm(`Remove container ${c.name}?`) && run({ type: "container.remove", name: c.name })}><Trash2 className="h-3 w-3" /></IconBtn>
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

function IconBtn({ children, title, onClick, disabled, danger }: { children: React.ReactNode; title: string; onClick(): void; disabled?: boolean; danger?: boolean }) {
  return (
    <button title={title} onClick={onClick} disabled={disabled} className={cn("rounded p-1.5 text-subtle hover:bg-raised disabled:opacity-40", danger ? "hover:text-danger" : "hover:text-fg")}>
      {children}
    </button>
  );
}

export function ImagesPanel({ data }: { data?: DockerResources }) {
  if (!data) return <LoadingBlock label="Loading resources…" />;
  if (!data.engine.up) return <EngineDown r={data} />;
  if (!data.images.length) return <EmptyState title="No images">Pull or build an image and it will appear here.</EmptyState>;
  return (
    <div className="h-full overflow-y-auto">
      <table className="w-full text-xs">
        <thead className="sticky top-0 bg-panel text-left text-2xs text-subtle">
          <tr>
            <th className="px-3 py-2 font-medium">Repository:Tag</th>
            <th className="px-3 py-2 font-medium">ID</th>
            <th className="px-3 py-2 text-right font-medium">Size</th>
            <th className="px-3 py-2 text-right font-medium">Layers</th>
            <th className="px-3 py-2 font-medium">User</th>
            <th className="px-3 py-2 font-medium">Created</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {data.images.map((i) => (
            <tr key={i.id} className="hover:bg-raised/40">
              <td className="px-3 py-2 font-mono">{i.tags.length ? i.tags.join(", ") : <span className="text-subtle">&lt;none&gt;</span>}</td>
              <td className="px-3 py-2 font-mono text-2xs text-muted">{i.id}</td>
              <td className="px-3 py-2 text-right tabular-nums">{bytes(i.sizeBytes)}</td>
              <td className="px-3 py-2 text-right tabular-nums text-muted">{i.layers}</td>
              <td className={cn("px-3 py-2 text-2xs", i.user === "root" ? "text-warn" : "text-ok")}>{i.user}</td>
              <td className="px-3 py-2 text-2xs text-muted">{ago(i.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function NetworksPanel({ data }: { data?: DockerResources }) {
  if (!data) return <LoadingBlock label="Loading resources…" />;
  if (!data.engine.up) return <EngineDown r={data} />;
  return (
    <div className="h-full space-y-2 overflow-y-auto p-3">
      {data.networks.map((n) => (
        <div key={n.id} className="rounded-md border border-border bg-bg">
          <div className="flex items-center justify-between border-b border-border px-3 py-1.5">
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs">{n.name}</span>
              <Badge>{n.driver}</Badge>
              {n.internal && <Badge tone="warn">internal</Badge>}
              {n.builtin && <span className="text-2xs text-subtle">built-in</span>}
            </div>
            <span className="font-mono text-2xs text-muted">{n.subnets.join(", ")}</span>
          </div>
          <div className="px-3 py-1.5">
            {n.containers.length === 0 ? (
              <div className="text-2xs text-subtle">no running containers attached</div>
            ) : (
              n.containers.map((c) => (
                <div key={c.id} className="flex justify-between py-0.5 font-mono text-2xs">
                  <span>{c.name}</span>
                  <span className="text-muted">{c.ipv4}</span>
                </div>
              ))
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

export function VolumesPanel({ data }: { data?: DockerResources }) {
  if (!data) return <LoadingBlock label="Loading resources…" />;
  if (!data.engine.up) return <EngineDown r={data} />;
  if (!data.volumes.length) return <EmptyState title="No volumes">Create one with docker volume create, or mount one with -v.</EmptyState>;
  return (
    <div className="h-full overflow-y-auto">
      <table className="w-full text-xs">
        <thead className="sticky top-0 bg-panel text-left text-2xs text-subtle">
          <tr>
            <th className="px-3 py-2 font-medium">Volume</th>
            <th className="px-3 py-2 font-medium">Driver</th>
            <th className="px-3 py-2 text-right font-medium">Size</th>
            <th className="px-3 py-2 font-medium">Mounted by</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {data.volumes.map((v) => (
            <tr key={v.name} className="hover:bg-raised/40">
              <td className="max-w-[220px] truncate px-3 py-2 font-mono" title={v.name}>{v.name}</td>
              <td className="px-3 py-2 text-2xs text-muted">{v.driver}</td>
              <td className="px-3 py-2 text-right tabular-nums">{bytes(v.sizeBytes)}</td>
              <td className="px-3 py-2 font-mono text-2xs text-muted">{v.usedBy.map((u) => `${u.container}:${u.destination}${u.rw ? "" : ":ro"}`).join(", ") || <span className="text-subtle">unused</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function LogsPanel({ sessionId, data }: { sessionId: string; data?: DockerResources }) {
  const [name, setName] = useState<string>("");
  const [tail, setTail] = useState(300);
  const selected = name || data?.containers[0]?.name || "";
  const { data: logs, error, isLoading } = useSWR<{ stdout: string; stderr: string }>(selected ? `/api/sessions/${sessionId}/resources/container-logs?id=${encodeURIComponent(selected)}&tail=${tail}` : null, { refreshInterval: 3000 });
  if (!data) return <LoadingBlock label="Loading resources…" />;
  if (!data.containers.length) return <EmptyState title="No containers">Container logs appear here once you run a container.</EmptyState>;
  const lines = [...(logs?.stdout.split("\n") ?? []).map((l) => ({ l, err: false })), ...(logs?.stderr.split("\n") ?? []).map((l) => ({ l, err: true }))]
    .filter((x) => x.l)
    .sort((a, b) => a.l.slice(0, 30).localeCompare(b.l.slice(0, 30)));
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-border px-3">
        <select value={selected} onChange={(e) => setName(e.target.value)} className="input h-7 w-auto py-0 font-mono text-2xs">
          {data.containers.map((c) => (
            <option key={c.id} value={c.name}>
              {c.name}
            </option>
          ))}
        </select>
        <select value={tail} onChange={(e) => setTail(Number(e.target.value))} className="input h-7 w-auto py-0 text-2xs">
          {[100, 300, 1000].map((n) => (
            <option key={n} value={n}>
              last {n}
            </option>
          ))}
        </select>
        <span className="ml-auto text-2xs text-subtle">docker logs --timestamps --tail {tail} {selected} · live</span>
      </div>
      <pre className="min-h-0 flex-1 overflow-auto bg-bg px-3 py-2 font-mono text-2xs leading-relaxed">
        {isLoading && !logs ? "loading…" : error ? <span className="text-danger">{(error as Error).message}</span> : lines.length === 0 ? <span className="text-subtle">(no output)</span> : lines.map((x, i) => <div key={i} className={x.err ? "text-warn" : ""}>{x.l}</div>)}
      </pre>
    </div>
  );
}
