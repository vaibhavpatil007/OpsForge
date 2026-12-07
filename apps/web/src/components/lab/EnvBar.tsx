"use client";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { Cpu, HardDrive, MemoryStick, Plug, Timer } from "lucide-react";
import type { ResourceStats, Session } from "@/lib/types";
import { bytes, duration, titleCase } from "@/lib/format";
import { cn } from "@/lib/cn";
import { StatusDot } from "../ui";
import type { ConnState } from "./TerminalView";

function Meter({ icon, label, value, pct }: { icon: React.ReactNode; label: string; value: string; pct: number | null }) {
  return (
    <div className="flex items-center gap-1.5" title={label}>
      <span className="text-subtle">{icon}</span>
      <span className="font-mono text-2xs tabular-nums text-fg">{value}</span>
      {pct !== null && (
        <span className="hidden h-1 w-10 overflow-hidden rounded-full bg-raised xl:block">
          <span className={cn("block h-full rounded-full", pct > 85 ? "bg-danger" : pct > 65 ? "bg-warn" : "bg-ok")} style={{ width: `${Math.min(100, pct)}%` }} />
        </span>
      )}
    </div>
  );
}

/** Live environment status: state, resources, session time and terminal connection. */
export function EnvBar({ session, conn, targetMinutes }: { session: Session | null; conn: ConnState | null; targetMinutes?: number | null }) {
  const running = session?.status === "RUNNING";
  const { data: stats } = useSWR<ResourceStats>(running ? `/api/sessions/${session!.id}/stats` : null, { refreshInterval: 5000 });
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, []);

  if (!session) return null;
  const started = new Date(session.readyAt ?? session.startedAt).getTime();
  const elapsed = (Date.now() - started) / 1000;
  const remaining = Math.max(0, (new Date(session.expiresAt).getTime() - Date.now()) / 1000);
  const tone = running ? "ok" : session.status === "STOPPED" ? "warn" : session.status === "FAILED" ? "danger" : "accent";

  return (
    <div className="flex h-9 shrink-0 items-center gap-4 overflow-x-auto border-b border-border bg-panel px-3 text-2xs">
      <div className="flex items-center gap-1.5">
        <StatusDot tone={tone} pulse={session.status === "PROVISIONING" || session.status === "STARTING"} />
        <span className="font-medium">{titleCase(session.status)}</span>
      </div>
      {running && (
        <>
          <Meter icon={<Cpu className="h-3 w-3" />} label="CPU (of lab allowance)" value={stats ? `${stats.cpuPercent.toFixed(0)}%` : "—"} pct={stats?.cpuPercent ?? null} />
          <Meter
            icon={<MemoryStick className="h-3 w-3" />}
            label="Memory"
            value={stats ? `${bytes(stats.memoryUsedBytes, 0)} / ${bytes(stats.memoryLimitBytes, 0)}` : "—"}
            pct={stats ? (stats.memoryUsedBytes / stats.memoryLimitBytes) * 100 : null}
          />
          <Meter
            icon={<HardDrive className="h-3 w-3" />}
            label="Docker storage"
            value={stats?.storageUsedBytes != null ? bytes(stats.storageUsedBytes, 1) : "—"}
            pct={stats?.storageUsedBytes != null && stats.storageTotalBytes ? (stats.storageUsedBytes / stats.storageTotalBytes) * 100 : null}
          />
        </>
      )}
      <div className="ml-auto flex items-center gap-4">
        {running && (
          <div className="flex items-center gap-1.5" title="Terminal connection">
            <Plug className={cn("h-3 w-3", conn === "connected" ? "text-ok" : conn === "error" ? "text-danger" : "text-warn")} />
            <span className="text-muted">{conn ?? "—"}</span>
          </div>
        )}
        <div className="flex items-center gap-1.5" title={targetMinutes ? `Elapsed vs. target time for this challenge` : "Session duration"}>
          <Timer className={cn("h-3 w-3", targetMinutes && elapsed > targetMinutes * 60 ? "text-warn" : "text-subtle")} />
          <span className={cn("font-mono tabular-nums", targetMinutes && elapsed > targetMinutes * 60 && "text-warn")}>{duration(elapsed)}</span>
          {targetMinutes ? <span className="text-subtle">/ target {targetMinutes}m</span> : null}
        </div>
        {(running || session.status === "STOPPED") && (
          <div className={cn("font-mono tabular-nums", remaining < 600 ? "text-warn" : "text-muted")} title="Time remaining before the environment is destroyed">
            {duration(remaining)} left
          </div>
        )}
      </div>
    </div>
  );
}
