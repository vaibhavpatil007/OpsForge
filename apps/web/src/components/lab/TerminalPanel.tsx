"use client";
import { useEffect, useRef, useState } from "react";
import { ClipboardPaste, Copy, Eraser, Plus, RotateCw, X } from "lucide-react";
import { useUi } from "@/lib/store";
import { cn } from "@/lib/cn";
import { StatusDot } from "../ui";
import { TerminalView, type ConnState, type TerminalHandle } from "./TerminalView";

interface Tab {
  id: number;
  title: string;
}

const MAX_TABS = 5;

export function TerminalPanel({ sessionId, visible, onConnState }: { sessionId: string; visible: boolean; onConnState?(s: ConnState): void }) {
  const [tabs, setTabs] = useState<Tab[]>([{ id: 1, title: "shell 1" }]);
  const [active, setActive] = useState(1);
  const [states, setStates] = useState<Record<number, ConnState>>({});
  const handles = useRef<Record<number, TerminalHandle | null>>({});
  const theme = useUi((s) => s.theme);
  const pending = useUi((s) => s.pendingPaste);
  const consume = useUi((s) => s.consumePaste);
  const nextId = useRef(2);

  // Paste commands chosen in the instructions / command reference into the active shell (never auto-run).
  useEffect(() => {
    if (!pending) return;
    const h = handles.current[active];
    if (h && states[active] === "connected") {
      h.paste(pending.text);
      consume(pending.id);
    }
  }, [pending, active, states, consume]);

  useEffect(() => {
    onConnState?.(states[active] ?? "connecting");
  }, [states, active, onConnState]);

  const addTab = () => {
    if (tabs.length >= MAX_TABS) return;
    const id = nextId.current++;
    setTabs((t) => [...t, { id, title: `shell ${id}` }]);
    setActive(id);
  };
  const closeTab = (id: number) => {
    setTabs((t) => {
      const rest = t.filter((x) => x.id !== id);
      if (active === id && rest.length) setActive(rest[rest.length - 1].id);
      return rest.length ? rest : t;
    });
  };
  const h = () => handles.current[active];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!visible) return;
      if (e.ctrlKey && e.shiftKey && e.code === "KeyT") {
        e.preventDefault();
        addTab();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const dot = (s?: ConnState) => (s === "connected" ? "ok" : s === "error" ? "danger" : s === "closed" ? "neutral" : "warn") as "ok" | "danger" | "neutral" | "warn";

  return (
    <div className={cn("flex h-full min-h-0 flex-col", !visible && "hidden")}>
      <div className="flex h-9 shrink-0 items-center gap-1 border-b border-border bg-panel px-2">
        <div className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto">
          {tabs.map((t) => (
            <div
              key={t.id}
              className={cn("group flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-md pl-2.5 pr-1 font-mono text-2xs", t.id === active ? "bg-raised text-fg" : "text-muted hover:text-fg")}
              onClick={() => setActive(t.id)}
            >
              <StatusDot tone={dot(states[t.id])} pulse={states[t.id] === "connecting" || states[t.id] === "reconnecting"} />
              {t.title}
              {tabs.length > 1 && (
                <button
                  className="rounded p-0.5 opacity-0 hover:bg-bg group-hover:opacity-100"
                  aria-label={`Close ${t.title}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    closeTab(t.id);
                  }}
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          ))}
          <button onClick={addTab} disabled={tabs.length >= MAX_TABS} className="ml-1 rounded p-1 text-subtle hover:bg-raised hover:text-fg disabled:opacity-40" title="New terminal (Ctrl+Shift+T)">
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="flex shrink-0 items-center gap-0.5 text-subtle">
          <button className="rounded p-1.5 hover:bg-raised hover:text-fg" title="Copy selection (Ctrl+Shift+C)" onClick={() => void h()?.copySelection()}>
            <Copy className="h-3.5 w-3.5" />
          </button>
          <button className="rounded p-1.5 hover:bg-raised hover:text-fg" title="Paste (Ctrl+Shift+V)" onClick={() => void h()?.pasteClipboard()}>
            <ClipboardPaste className="h-3.5 w-3.5" />
          </button>
          <button className="rounded p-1.5 hover:bg-raised hover:text-fg" title="Clear scrollback" onClick={() => h()?.clear()}>
            <Eraser className="h-3.5 w-3.5" />
          </button>
          <button className="rounded p-1.5 hover:bg-raised hover:text-fg" title="Reconnect" onClick={() => h()?.reconnect()}>
            <RotateCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      <div className="relative min-h-0 flex-1">
        {tabs.map((t) => (
          <div key={t.id} className={cn("absolute inset-0", t.id !== active && "invisible")}>
            <TerminalView
              ref={(x) => {
                handles.current[t.id] = x;
              }}
              sessionId={sessionId}
              active={visible && t.id === active}
              themeName={theme}
              onState={(s) => setStates((m) => (m[t.id] === s ? m : { ...m, [t.id]: s }))}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
