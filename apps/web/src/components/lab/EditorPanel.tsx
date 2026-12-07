"use client";
import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import useSWR from "swr";
import { FileCode2, Folder, FilePlus, RefreshCw, Save } from "lucide-react";
import { api, put } from "@/lib/api";
import { useUi } from "@/lib/store";
import { cn } from "@/lib/cn";
import { Button, ErrorBox, Spinner, LoadingBlock } from "../ui";

const Monaco = dynamic(() => import("@monaco-editor/react").then((m) => m.default), { ssr: false, loading: () => <LoadingBlock label="Loading editor…" /> });

interface Entry {
  type: "dir" | "file";
  size: number;
  path: string;
}

function languageFor(path: string) {
  const name = path.split("/").pop() ?? "";
  if (/^Dockerfile/i.test(name) || name.endsWith(".dockerfile")) return "dockerfile";
  const ext = name.split(".").pop()?.toLowerCase();
  return (
    { yaml: "yaml", yml: "yaml", json: "json", js: "javascript", jsx: "javascript", mjs: "javascript", ts: "typescript", sh: "shell", go: "go", html: "html", css: "css", md: "markdown", py: "python", conf: "ini", ini: "ini", toml: "ini" } as Record<string, string>
  )[ext ?? ""] ?? "plaintext";
}

/** Dockerfile / Compose / source editor working directly on files inside the lab environment. */
export function EditorPanel({ sessionId, visible }: { sessionId: string; visible: boolean }) {
  const theme = useUi((s) => s.theme);
  const { data: entries, mutate: refreshTree, error: treeError } = useSWR<Entry[]>(visible ? `/api/sessions/${sessionId}/files?list=1&path=/root/lab/` : null);
  const [path, setPath] = useState<string | null>(null);
  const [content, setContent] = useState("");
  const [original, setOriginal] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const dirty = content !== original;

  const open = async (p: string) => {
    if (dirty && !confirm("Discard unsaved changes?")) return;
    setLoading(true);
    setError(null);
    try {
      const r = await api<{ content: string }>(`/api/sessions/${sessionId}/files?path=${encodeURIComponent(p)}`);
      setPath(p);
      setContent(r.content);
      setOriginal(r.content);
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  };

  const save = useCallback(async () => {
    if (!path) return;
    setSaving(true);
    setError(null);
    try {
      await put(`/api/sessions/${sessionId}/files`, { path, content });
      setOriginal(content);
      void refreshTree();
    } catch (e) {
      setError(e);
    } finally {
      setSaving(false);
    }
  }, [path, content, sessionId, refreshTree]);

  const create = async () => {
    const name = prompt("New file path (relative to /root/lab)", "Dockerfile");
    if (!name) return;
    const p = "/root/lab/" + name.replace(/^\/+/, "").replace(/^root\/lab\//, "");
    try {
      await put(`/api/sessions/${sessionId}/files`, { path: p, content: "" });
      await refreshTree();
      setPath(p);
      setContent("");
      setOriginal("");
    } catch (e) {
      setError(e);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (visible && (e.ctrlKey || e.metaKey) && e.key === "s") {
        e.preventDefault();
        void save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible, save]);

  const files = (entries ?? []).filter((e) => !e.path.includes("/.git/"));

  return (
    <div className={cn("flex h-full min-h-0", !visible && "hidden")}>
      <div className="flex w-56 shrink-0 flex-col border-r border-border bg-panel">
        <div className="flex h-9 items-center justify-between border-b border-border px-2">
          <span className="label">/root/lab</span>
          <div className="flex">
            <button onClick={create} className="rounded p-1 text-subtle hover:bg-raised hover:text-fg" title="New file"><FilePlus className="h-3.5 w-3.5" /></button>
            <button onClick={() => void refreshTree()} className="rounded p-1 text-subtle hover:bg-raised hover:text-fg" title="Refresh"><RefreshCw className="h-3.5 w-3.5" /></button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto py-1">
          {treeError ? (
            <div className="p-2"><ErrorBox error={treeError} /></div>
          ) : !entries ? (
            <div className="p-3"><Spinner /></div>
          ) : files.length === 0 ? (
            <div className="p-3 text-2xs text-subtle">No files yet. Create one, or use the terminal.</div>
          ) : (
            files.map((e) => {
              const rel = e.path.replace("/root/lab/", "");
              const depth = rel.split("/").length - 1;
              return e.type === "dir" ? (
                <div key={e.path} className="flex items-center gap-1.5 px-2 py-0.5 font-mono text-2xs text-muted" style={{ paddingLeft: 8 + depth * 12 }}>
                  <Folder className="h-3 w-3" /> {rel.split("/").pop()}
                </div>
              ) : (
                <button key={e.path} onClick={() => void open(e.path)} className={cn("flex w-full items-center gap-1.5 px-2 py-0.5 text-left font-mono text-2xs hover:bg-raised", path === e.path ? "bg-raised text-fg" : "text-fg/90")} style={{ paddingLeft: 8 + depth * 12 }}>
                  <FileCode2 className="h-3 w-3 shrink-0 text-subtle" /> <span className="truncate">{rel.split("/").pop()}</span>
                </button>
              );
            })
          )}
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-9 shrink-0 items-center justify-between border-b border-border px-3">
          <span className="truncate font-mono text-2xs text-muted">
            {path ?? "Select a file"}
            {dirty && <span className="ml-1 text-warn">●</span>}
          </span>
          <Button size="xs" variant={dirty ? "primary" : "secondary"} icon={<Save className="h-3 w-3" />} onClick={save} loading={saving} disabled={!path || !dirty}>
            Save
          </Button>
        </div>
        {error !== null && <div className="p-2"><ErrorBox error={error} /></div>}
        <div className="min-h-0 flex-1">
          {loading ? (
            <LoadingBlock label="Loading editor…" />
          ) : path ? (
            <Monaco
              height="100%"
              path={path}
              language={languageFor(path)}
              value={content}
              onChange={(v) => setContent(v ?? "")}
              theme={theme === "dark" ? "vs-dark" : "light"}
              options={{ fontSize: 13, minimap: { enabled: false }, scrollBeyondLastLine: false, tabSize: 2, renderWhitespace: "boundary", automaticLayout: true }}
            />
          ) : (
            <div className="flex h-full items-center justify-center text-xs text-subtle">Files are read from and saved to your lab environment. Ctrl+S saves.</div>
          )}
        </div>
      </div>
    </div>
  );
}
