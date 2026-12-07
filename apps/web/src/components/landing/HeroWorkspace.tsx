"use client";
import { useEffect, useState } from "react";
import { Boxes, CheckCircle2, Circle, Network, SquareTerminal } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * Animated preview of the lab workspace for the landing page. It replays a
 * scripted session to show what learners do – it is labelled as a preview and
 * does not pretend to be a live environment.
 */
const SCRIPT: { cmd: string; out: string[]; containers?: { name: string; image: string; net: string }[]; checks?: number }[] = [
  { cmd: "docker network create app-net", out: ["4f1c9e2a7b31"] },
  { cmd: "docker run -d --name api --network app-net nginx:alpine", out: ["c41a09e77f12"], containers: [{ name: "api", image: "nginx:alpine", net: "app-net" }], checks: 1 },
  {
    cmd: "docker run -d --name client --network app-net alpine sleep infinity",
    out: ["8be3d0f4a6c9"],
    containers: [
      { name: "api", image: "nginx:alpine", net: "app-net" },
      { name: "client", image: "alpine", net: "app-net" },
    ],
    checks: 2,
  },
  { cmd: "docker exec client wget -qO- http://api | head -n 4", out: ["<!DOCTYPE html>", "<html>", "<head>", "<title>Welcome to nginx!</title>"], checks: 3 },
];

const CHECKS = ["app-net is a bridge network", "api and client on app-net", "client reaches http://api by name"];

export function HeroWorkspace() {
  const [step, setStep] = useState(0);
  const [typed, setTyped] = useState("");
  const [lines, setLines] = useState<{ kind: "cmd" | "out"; text: string }[]>([]);

  useEffect(() => {
    if (step >= SCRIPT.length) {
      const t = setTimeout(() => {
        setStep(0);
        setLines([]);
        setTyped("");
      }, 5000);
      return () => clearTimeout(t);
    }
    const cmd = SCRIPT[step].cmd;
    if (typed.length < cmd.length) {
      const t = setTimeout(() => setTyped(cmd.slice(0, typed.length + 1)), 28 + Math.random() * 40);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => {
      setLines((l) => [...l, { kind: "cmd", text: cmd }, ...SCRIPT[step].out.map((o) => ({ kind: "out" as const, text: o }))]);
      setTyped("");
      setStep((s) => s + 1);
    }, 650);
    return () => clearTimeout(t);
  }, [step, typed]);

  const done = SCRIPT.slice(0, step);
  const containers = [...done].reverse().find((s) => s.containers)?.containers ?? [];
  const checks = Math.max(0, ...done.map((s) => s.checks ?? 0));

  return (
    <div className="relative">
      <div className="absolute -inset-px rounded-xl bg-gradient-to-b from-accent/25 to-transparent opacity-60 blur-sm" aria-hidden />
      <div className="relative overflow-hidden rounded-xl border border-border bg-panel shadow-2xl shadow-black/40">
        <div className="flex h-9 items-center gap-2 border-b border-border px-3">
          <span className="h-2.5 w-2.5 rounded-full bg-subtle/40" />
          <span className="h-2.5 w-2.5 rounded-full bg-subtle/40" />
          <span className="h-2.5 w-2.5 rounded-full bg-subtle/40" />
          <span className="ml-3 text-2xs text-muted">Lab · Create a custom bridge network</span>
          <span className="ml-auto rounded border border-border px-1.5 text-[10px] uppercase tracking-wider text-subtle">Preview</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-[1.45fr_1fr]">
          <div className="min-h-[300px] border-b border-border bg-bg md:border-b-0 md:border-r">
            <div className="flex h-8 items-center gap-1.5 border-b border-border px-3 text-2xs text-muted">
              <SquareTerminal className="h-3.5 w-3.5" /> shell 1
            </div>
            <div className="h-[268px] overflow-hidden px-3 py-2 font-mono text-[11.5px] leading-[1.6]">
              {lines.slice(-12).map((l, i) =>
                l.kind === "cmd" ? (
                  <div key={i} className="truncate">
                    <span className="text-info">lab@opsforge</span>:<span className="text-ok">~/lab</span>$ {l.text}
                  </div>
                ) : (
                  <div key={i} className="truncate text-muted">
                    {l.text}
                  </div>
                ),
              )}
              {step < SCRIPT.length && (
                <div className="truncate">
                  <span className="text-info">lab@opsforge</span>:<span className="text-ok">~/lab</span>$ {typed}
                  <span className="ml-px inline-block h-3.5 w-[7px] translate-y-0.5 animate-pulseDot bg-fg/80" />
                </div>
              )}
            </div>
          </div>
          <div className="flex flex-col">
            <div className="border-b border-border p-3">
              <div className="mb-2 flex items-center gap-1.5 text-2xs font-medium text-muted">
                <Network className="h-3.5 w-3.5" /> Network topology
              </div>
              <svg viewBox="0 0 220 110" className="h-[110px] w-full" aria-hidden>
                <rect x="60" y="78" width="100" height="24" rx="5" className={cn("transition-opacity duration-500", step >= 1 ? "opacity-100" : "opacity-20")} fill="rgb(var(--raised))" stroke="rgb(var(--accent))" />
                <text x="110" y="94" textAnchor="middle" fontSize="10" fill="rgb(var(--fg))" fontFamily="var(--font-mono)">app-net</text>
                {containers.map((c, i) => {
                  const x = containers.length === 1 ? 110 : 60 + i * 100;
                  return (
                    <g key={c.name}>
                      <line x1={x} y1="34" x2="110" y2="78" stroke="rgb(var(--accent))" strokeWidth="1.2" strokeDasharray="4 3">
                        <animate attributeName="stroke-dashoffset" from="14" to="0" dur="1s" repeatCount="indefinite" />
                      </line>
                      <rect x={x - 32} y="10" width="64" height="24" rx="5" fill="rgb(var(--bg))" stroke="rgb(var(--ok))" />
                      <text x={x} y="26" textAnchor="middle" fontSize="10" fill="rgb(var(--fg))" fontFamily="var(--font-mono)">{c.name}</text>
                    </g>
                  );
                })}
              </svg>
            </div>
            <div className="border-b border-border p-3">
              <div className="mb-1.5 flex items-center gap-1.5 text-2xs font-medium text-muted">
                <Boxes className="h-3.5 w-3.5" /> Containers
              </div>
              {containers.length === 0 ? (
                <div className="text-2xs text-subtle">none yet</div>
              ) : (
                containers.map((c) => (
                  <div key={c.name} className="flex items-center justify-between py-0.5 font-mono text-2xs">
                    <span className="flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-ok" /> {c.name}
                    </span>
                    <span className="text-subtle">{c.image}</span>
                  </div>
                ))
              )}
            </div>
            <div className="flex-1 p-3">
              <div className="mb-1.5 text-2xs font-medium text-muted">Validation · live environment state</div>
              <ul className="space-y-1">
                {CHECKS.map((c, i) => (
                  <li key={c} className={cn("flex items-center gap-1.5 text-2xs transition-colors", i < checks ? "text-fg" : "text-subtle")}>
                    {i < checks ? <CheckCircle2 className="h-3 w-3 text-ok" /> : <Circle className="h-3 w-3" />}
                    {c}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
