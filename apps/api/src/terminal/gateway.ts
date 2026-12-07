import type { Server, IncomingMessage } from "http";
import type { Duplex } from "stream";
import { WebSocketServer, type WebSocket } from "ws";
import { config } from "../config";
import { userFromUpgrade } from "../auth/auth";
import { logger } from "../lib/logger";
import { requireRunning, touch } from "../labs/sessions";

/**
 * Terminal gateway: browser xterm.js ⇄ WebSocket ⇄ TTY exec inside the
 * learner's own lab environment.
 *
 * URL: /ws/terminal?session=<id>&cols=<n>&rows=<n>
 * Client → server messages:
 *   binary / text frames  = keystrokes
 *   JSON {"type":"resize","cols":n,"rows":n}
 *   JSON {"type":"ping"}
 * Server → client: raw terminal output (binary) and JSON control frames
 *   {"type":"ready"} | {"type":"exit"} | {"type":"error","message":…}
 */
const MAX_TERMINALS_PER_SESSION = 6;
const open = new Map<string, number>();

export function attachTerminalGateway(server: Server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });

  server.on("upgrade", (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname !== "/ws/terminal") return socket.destroy();

    // Reject cross-site WebSocket hijacking: only our web origin may connect.
    if (req.headers.origin !== config.WEB_ORIGIN) {
      logger.warn("terminal upgrade rejected: bad origin", { origin: req.headers.origin });
      socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
      return socket.destroy();
    }
    const user = userFromUpgrade(req);
    if (!user) {
      socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
      return socket.destroy();
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      void handle(ws, user.id, url).catch((e) => {
        logger.warn("terminal error", { err: e });
        sendJson(ws, { type: "error", message: (e as Error).message });
        ws.close(1011);
      });
    });
  });
  return wss;
}

function sendJson(ws: WebSocket, msg: unknown) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
}

async function handle(ws: WebSocket, userId: string, url: URL) {
  const sessionId = url.searchParams.get("session") ?? "";
  const cols = Number(url.searchParams.get("cols")) || 120;
  const rows = Number(url.searchParams.get("rows")) || 32;

  // Ownership + running state are checked server-side; the session id alone grants nothing.
  const { provider, handle } = await requireRunning(userId, sessionId);
  if (!provider.capabilities.terminal) throw new Error("This environment has no terminal");

  const count = open.get(sessionId) ?? 0;
  if (count >= MAX_TERMINALS_PER_SESSION) throw new Error(`At most ${MAX_TERMINALS_PER_SESSION} terminals per lab`);
  open.set(sessionId, count + 1);

  const term = await provider.openTerminal(handle, { cols, rows });
  let closed = false;
  let lastTouch = 0;
  const activity = () => {
    const now = Date.now();
    if (now - lastTouch > 30_000) {
      lastTouch = now;
      void touch(sessionId);
    }
  };

  term.onData((chunk) => {
    if (ws.readyState === ws.OPEN) ws.send(chunk, { binary: true });
  });
  term.onExit(() => {
    if (closed) return;
    closed = true;
    sendJson(ws, { type: "exit" });
    ws.close(1000);
  });

  ws.on("message", (data, isBinary) => {
    activity();
    if (!isBinary) {
      const text = data.toString();
      if (text.startsWith("{")) {
        try {
          const msg = JSON.parse(text);
          if (msg.type === "resize") return void term.resize(Number(msg.cols), Number(msg.rows));
          if (msg.type === "ping") return sendJson(ws, { type: "pong" });
          if (msg.type === "input" && typeof msg.data === "string") return term.write(msg.data);
        } catch {
          /* not a control frame – treat as input */
        }
      }
      return term.write(text);
    }
    term.write(data as Buffer);
  });

  ws.on("close", () => {
    closed = true;
    term.close();
    open.set(sessionId, Math.max(0, (open.get(sessionId) ?? 1) - 1));
  });

  sendJson(ws, { type: "ready" });
  void touch(sessionId);
}
