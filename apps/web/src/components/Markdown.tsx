"use client";
import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Check, Copy, TerminalSquare } from "lucide-react";
import { useUi } from "@/lib/store";
import { cn } from "@/lib/cn";

const SHELL_LANGS = new Set(["bash", "sh", "shell", "console", ""]);

function CodeBlock({ code, lang, canPaste }: { code: string; lang: string; canPaste: boolean }) {
  const [copied, setCopied] = useState(false);
  const paste = useUi((s) => s.pasteToTerminal);
  const isShell = SHELL_LANGS.has(lang);
  return (
    <div className="group relative my-3 overflow-hidden rounded-md border border-border bg-bg">
      <div className="flex h-7 items-center justify-between border-b border-border px-3">
        <span className="font-mono text-2xs text-subtle">{lang || "shell"}</span>
        <div className="flex items-center gap-1 opacity-70 transition-opacity group-hover:opacity-100">
          {canPaste && isShell && (
            <button
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-2xs text-muted hover:bg-raised hover:text-fg"
              title="Paste into the lab terminal (you press Enter to run it)"
              onClick={() => paste(code.replace(/\n$/, ""))}
            >
              <TerminalSquare className="h-3 w-3" /> Paste to terminal
            </button>
          )}
          <button
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-2xs text-muted hover:bg-raised hover:text-fg"
            onClick={() => {
              void navigator.clipboard.writeText(code);
              setCopied(true);
              setTimeout(() => setCopied(false), 1200);
            }}
          >
            {copied ? <Check className="h-3 w-3 text-ok" /> : <Copy className="h-3 w-3" />} {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </div>
      <pre className="overflow-x-auto px-3 py-2.5 font-mono text-[0.78rem] leading-relaxed text-fg">
        <code>{code}</code>
      </pre>
    </div>
  );
}

const PASTEABLE = /^(docker|curl|cat|ls|cd|jq|tar|git|vim|nano|watch|ip|ps|dockerlab-restart-engine)\b/;

function InlineCommand({ text }: { text: string }) {
  const paste = useUi((s) => s.pasteToTerminal);
  return (
    <code
      role="button"
      tabIndex={0}
      title="Click to paste into the lab terminal (you press Enter to run it)"
      className="cursor-pointer hover:border-accent/60 hover:text-accent"
      onClick={() => paste(text)}
      onKeyDown={(e) => e.key === "Enter" && paste(text)}
    >
      {text}
    </code>
  );
}

/** Renders curriculum markdown. `canPaste` enables "Paste to terminal" on shell code blocks inside a lab workspace. */
export function Markdown({ children, className, canPaste = false }: { children: string; className?: string; canPaste?: boolean }) {
  return (
    <div className={cn("md", className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          pre: ({ children }) => <>{children}</>,
          // eslint-disable-next-line @typescript-eslint/no-unused-vars
          code: ({ className: cls, children: c, node: _node, ...props }) => {
            const text = String(c ?? "");
            const m = /language-(\w+)/.exec(cls ?? "");
            const block = !!m || text.includes("\n");
            if (!block) {
              if (canPaste && PASTEABLE.test(text)) return <InlineCommand text={text} />;
              return <code {...props}>{c}</code>;
            }
            return <CodeBlock code={text.replace(/\n$/, "")} lang={m?.[1] ?? ""} canPaste={canPaste} />;
          },
          a: ({ href, children: c }) => (
            <a href={href} target={href?.startsWith("http") ? "_blank" : undefined} rel="noreferrer">
              {c}
            </a>
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
