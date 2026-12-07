"use client";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { Terminal as XTerm } from "@xterm/xterm";
import type { FitAddon } from "@xterm/addon-fit";
import { WS_URL } from "@/lib/api";

export type ConnState = "connecting" | "connected" | "reconnecting" | "closed" | "error";

export interface TerminalHandle {
  paste(text: string): void;
  clear(): void;
  copySelection(): Promise<boolean>;
  pasteClipboard(): Promise<void>;
  focus(): void;
  reconnect(): void;
}

const theme = {
  dark: { background: "#0d0f12", foreground: "#e4e7ec", cursor: "#388bfd", selectionBackground: "#388bfd55", black: "#1b1f26", brightBlack: "#5f6775" },
  light: { background: "#ffffff", foreground: "#181c22", cursor: "#0969da", selectionBackground: "#0969da33", black: "#181c22", brightBlack: "#5c6573" },
};

/**
 * One interactive shell inside the learner's lab environment, streamed over
 * the terminal gateway WebSocket. Output is the real TTY – nothing simulated.
 */
export const TerminalView = forwardRef<TerminalHandle, { sessionId: string; active: boolean; themeName: "dark" | "light"; onState?(s: ConnState): void }>(function TerminalView(
  { sessionId, active, themeName, onState },
  ref,
) {
  const host = useRef<HTMLDivElement>(null);
  const term = useRef<XTerm | null>(null);
  const fit = useRef<FitAddon | null>(null);
  const ws = useRef<WebSocket | null>(null);
  const retries = useRef(0);
  const disposed = useRef(false);
  const [, force] = useState(0);
  const onStateRef = useRef(onState);
  onStateRef.current = onState;

  const send = (data: string) => {
    if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify({ type: "input", data }));
  };

  const connect = () => {
    const t = term.current;
    if (!t || disposed.current) return;
    ws.current?.close();
    onStateRef.current?.(retries.current ? "reconnecting" : "connecting");
    const sock = new WebSocket(`${WS_URL}/ws/terminal?session=${encodeURIComponent(sessionId)}&cols=${t.cols}&rows=${t.rows}`);
    sock.binaryType = "arraybuffer";
    ws.current = sock;
    sock.onmessage = (ev) => {
      if (typeof ev.data === "string") {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === "ready") {
            retries.current = 0;
            onStateRef.current?.("connected");
          } else if (msg.type === "exit") {
            t.write("\r\n\x1b[90m[shell exited – press Enter to start a new one]\x1b[0m\r\n");
            onStateRef.current?.("closed");
          } else if (msg.type === "error") {
            t.write(`\r\n\x1b[31m[terminal error] ${msg.message}\x1b[0m\r\n`);
            onStateRef.current?.("error");
          }
          return;
        } catch {
          t.write(ev.data);
          return;
        }
      }
      t.write(new Uint8Array(ev.data as ArrayBuffer));
    };
    sock.onclose = (ev) => {
      if (disposed.current || ws.current !== sock) return;
      if (ev.code === 1000) return; // clean shell exit
      if (retries.current < 5) {
        const delay = Math.min(8000, 500 * 2 ** retries.current++);
        onStateRef.current?.("reconnecting");
        setTimeout(connect, delay);
      } else {
        onStateRef.current?.("error");
        t.write("\r\n\x1b[31m[disconnected – use Reconnect]\x1b[0m\r\n");
      }
    };
  };

  useImperativeHandle(ref, () => ({
    paste: (text) => {
      term.current?.focus();
      send(text);
    },
    clear: () => term.current?.clear(),
    copySelection: async () => {
      const sel = term.current?.getSelection();
      if (!sel) return false;
      await navigator.clipboard.writeText(sel);
      return true;
    },
    pasteClipboard: async () => {
      const text = await navigator.clipboard.readText();
      if (text) send(text);
      term.current?.focus();
    },
    focus: () => term.current?.focus(),
    reconnect: () => {
      retries.current = 0;
      connect();
    },
  }));

  useEffect(() => {
    disposed.current = false;
    let ro: ResizeObserver | null = null;
    let cancelled = false;
    (async () => {
      const [{ Terminal }, { FitAddon }, { WebLinksAddon }] = await Promise.all([import("@xterm/xterm"), import("@xterm/addon-fit"), import("@xterm/addon-web-links")]);
      if (cancelled || !host.current) return;
      const t = new Terminal({
        // xterm renders to canvas, so resolve the CSS variable to the real font family name.
        fontFamily: `${getComputedStyle(document.documentElement).getPropertyValue("--font-mono").trim() || "JetBrains Mono"}, Menlo, Consolas, monospace`,
        fontSize: 13,
        lineHeight: 1.25,
        cursorBlink: true,
        scrollback: 5000,
        allowProposedApi: false,
        theme: theme[themeName],
      });
      const f = new FitAddon();
      t.loadAddon(f);
      t.loadAddon(new WebLinksAddon());
      t.open(host.current);
      f.fit();
      term.current = t;
      fit.current = f;

      // Ctrl+Shift+C / Ctrl+Shift+V copy & paste (Ctrl+C stays SIGINT, as in a real terminal).
      t.attachCustomKeyEventHandler((e) => {
        if (e.type === "keydown" && e.ctrlKey && e.shiftKey && e.code === "KeyC") {
          const sel = t.getSelection();
          if (sel) void navigator.clipboard.writeText(sel);
          return false;
        }
        if (e.type === "keydown" && e.ctrlKey && e.shiftKey && e.code === "KeyV") {
          void navigator.clipboard.readText().then((x) => x && send(x));
          return false;
        }
        return true;
      });
      t.onData((d) => {
        if (ws.current?.readyState === WebSocket.OPEN) send(d);
        else if (d === "\r") {
          retries.current = 0;
          connect();
        }
      });
      t.onResize(({ cols, rows }) => {
        if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify({ type: "resize", cols, rows }));
      });
      ro = new ResizeObserver(() => {
        try {
          f.fit();
        } catch {
          /* hidden */
        }
      });
      ro.observe(host.current);
      connect();
      force((n) => n + 1);
    })();
    return () => {
      cancelled = true;
      disposed.current = true;
      ro?.disconnect();
      ws.current?.close();
      term.current?.dispose();
      term.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  useEffect(() => {
    if (term.current) term.current.options.theme = theme[themeName];
  }, [themeName]);

  useEffect(() => {
    if (active) {
      setTimeout(() => {
        try {
          fit.current?.fit();
        } catch {
          /* ignore */
        }
        term.current?.focus();
      }, 30);
    }
  }, [active]);

  // Keep-alive so proxies don't drop idle sockets.
  useEffect(() => {
    const id = setInterval(() => {
      if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify({ type: "ping" }));
    }, 25_000);
    return () => clearInterval(id);
  }, []);

  return <div ref={host} className="h-full w-full bg-bg" />;
});
