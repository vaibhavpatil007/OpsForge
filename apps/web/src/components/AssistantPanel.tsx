"use client";
import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { Bot, Send, ShieldCheck, Trash2, User } from "lucide-react";
import { post } from "@/lib/api";
import { cn } from "@/lib/cn";
import { Markdown } from "./Markdown";
import { Button, ErrorBox, Spinner, LoadingBlock } from "./ui";
import { BRAND } from "@/lib/brand";

interface Msg {
  role: "user" | "assistant";
  content: string;
}

const QUICK = [
  { label: "Explain a terminal error", text: "Explain this error and how I should investigate it:\n\n```\n<paste the error here>\n```" },
  { label: "Review my Dockerfile", text: "Review this Dockerfile for size, caching, security and correctness:\n\n```dockerfile\n<paste here>\n```" },
  { label: "Explain a Compose / YAML file", text: "Explain what this configuration does and point out problems:\n\n```yaml\n<paste here>\n```" },
  { label: "Give me a practice task", text: "Give me one additional hands-on practice task related to what I'm learning, with success criteria I can check myself." },
];

/**
 * AI learning assistant. It only ever returns text: commands it suggests can be
 * pasted into the terminal by the learner (Paste-to-terminal never presses Enter).
 * Context sharing is opt-in per toggle and shown with every message.
 */
export function AssistantPanel({ labSlug, sessionId, inLab }: { labSlug?: string; sessionId?: string; inLab?: boolean }) {
  const { data: status } = useSWR<{ enabled: boolean; provider: string | null; model: string | null }>("/api/assistant/status");
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [shareLab, setShareLab] = useState(false);
  const [shareEnv, setShareEnv] = useState(false);
  const [shareProgress, setShareProgress] = useState<boolean>(!inLab && false);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => end.current?.scrollIntoView({ behavior: "smooth" }), [messages, busy]);

  if (!status) return <LoadingBlock label="Loading assistant…" />;
  if (!status.enabled) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="max-w-md text-center">
          <Bot className="mx-auto h-7 w-7 text-subtle" />
          <div className="mt-3 text-sm font-medium">AI assistant not configured</div>
          <p className="mt-1.5 text-xs text-muted">The server administrator can enable it by setting <code className="font-mono">AI_PROVIDER=anthropic</code> and <code className="font-mono">ANTHROPIC_API_KEY</code> in <code className="font-mono">.env</code>. Everything else on {BRAND.name} works without it.</p>
        </div>
      </div>
    );
  }

  const send = async (text: string) => {
    const content = text.trim();
    if (!content || busy) return;
    const next = [...messages, { role: "user" as const, content }];
    setMessages(next);
    setInput("");
    setBusy(true);
    setError(null);
    try {
      const r = await post<{ reply: string }>("/api/assistant/chat", {
        messages: next.slice(-20),
        context: { labSlug, sessionId, includeLab: shareLab && !!labSlug, includeEnvironment: shareEnv && !!sessionId, includeProgress: shareProgress },
      });
      setMessages([...next, { role: "assistant", content: r.reply }]);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-border px-3 py-2 text-2xs text-muted">
        <span className="inline-flex items-center gap-1 text-fg"><ShieldCheck className="h-3 w-3 text-ok" /> Shares only what you enable · never runs commands</span>
        {labSlug && <label className="flex items-center gap-1"><input type="checkbox" checked={shareLab} onChange={(e) => setShareLab(e.target.checked)} /> lab instructions & last validation</label>}
        {sessionId && <label className="flex items-center gap-1"><input type="checkbox" checked={shareEnv} onChange={(e) => setShareEnv(e.target.checked)} /> live environment snapshot</label>}
        <label className="flex items-center gap-1"><input type="checkbox" checked={shareProgress} onChange={(e) => setShareProgress(e.target.checked)} /> my progress & weak areas</label>
        {messages.length > 0 && (
          <button className="ml-auto inline-flex items-center gap-1 hover:text-fg" onClick={() => setMessages([])}>
            <Trash2 className="h-3 w-3" /> Clear
          </button>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {messages.length === 0 ? (
          <div className="mx-auto max-w-lg py-6 text-center">
            <Bot className="mx-auto h-7 w-7 text-accent" />
            <div className="mt-2 text-sm font-medium">Ask about concepts, errors, Dockerfiles or what to study next</div>
            <p className="mt-1 text-xs text-muted">Suggested commands appear in code blocks{inLab ? " – “Paste to terminal” puts them in your shell; you decide whether to press Enter" : ""}.</p>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {QUICK.map((q) => (
                <button key={q.label} onClick={() => setInput(q.text)} className="rounded-md border border-border px-3 py-2 text-left text-xs hover:bg-raised">
                  {q.label}
                </button>
              ))}
              <button onClick={() => { setShareProgress(true); void send(`Based on my progress and weak areas, what should I study and practise next on ${BRAND.name}?`); }} className="rounded-md border border-border px-3 py-2 text-left text-xs hover:bg-raised sm:col-span-2">
                What should I study next? <span className="text-subtle">(shares your progress)</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {messages.map((m, i) => (
              <div key={i} className={cn("flex gap-2.5", m.role === "user" && "flex-row-reverse")}>
                <div className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full", m.role === "user" ? "bg-raised" : "bg-accent/15 text-accent")}>
                  {m.role === "user" ? <User className="h-3.5 w-3.5" /> : <Bot className="h-3.5 w-3.5" />}
                </div>
                <div className={cn("min-w-0 max-w-[85%] rounded-lg px-3 py-2", m.role === "user" ? "bg-raised" : "border border-border bg-bg")}>
                  {m.role === "user" ? <div className="whitespace-pre-wrap text-sm">{m.content}</div> : <Markdown canPaste={inLab}>{m.content}</Markdown>}
                </div>
              </div>
            ))}
            {busy && <div className="flex items-center gap-2 text-xs text-muted"><Spinner className="h-3.5 w-3.5" /> Thinking…</div>}
            <div ref={end} />
          </div>
        )}
        {error !== null && <div className="mt-3"><ErrorBox error={error} /></div>}
      </div>
      <form
        className="flex shrink-0 items-end gap-2 border-t border-border p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void send(input);
        }}
      >
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send(input);
            }
          }}
          rows={Math.min(8, Math.max(2, input.split("\n").length))}
          placeholder="Ask a question… (Enter to send, Shift+Enter for a new line)"
          className="input min-h-[2.5rem] flex-1 resize-none py-2 text-sm"
        />
        <Button type="submit" variant="primary" disabled={!input.trim() || busy} icon={<Send className="h-3.5 w-3.5" />}>
          Send
        </Button>
      </form>
    </div>
  );
}
