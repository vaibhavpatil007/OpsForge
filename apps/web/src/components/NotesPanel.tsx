"use client";
import { useState } from "react";
import useSWR from "swr";
import { Trash2 } from "lucide-react";
import { del, post } from "@/lib/api";
import { ago } from "@/lib/format";
import { Button, ListSkeleton, Spinner } from "./ui";

interface Note {
  id: string;
  body: string;
  updatedAt: string;
}

/** Personal notes attached to a lab or lesson, persisted per user. */
export function NotesPanel({ labSlug, lessonSlug, compact }: { labSlug?: string; lessonSlug?: string; compact?: boolean }) {
  const key = `/api/notes?${labSlug ? `labSlug=${labSlug}` : `lessonSlug=${lessonSlug}`}`;
  const { data, mutate } = useSWR<Note[]>(key);
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);

  const add = async () => {
    if (!text.trim()) return;
    setSaving(true);
    try {
      await post("/api/notes", { body: text, labSlug, lessonSlug });
      setText("");
      void mutate();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={compact ? "" : "card p-4"}>
      {!compact && <div className="label mb-2">My notes</div>}
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => (e.metaKey || e.ctrlKey) && e.key === "Enter" && void add()}
        placeholder="Write a note… (Ctrl+Enter to save)"
        className="input h-20 resize-none py-2 text-xs"
      />
      <div className="mt-2 flex justify-end">
        <Button size="xs" onClick={add} loading={saving} disabled={!text.trim()}>
          Save note
        </Button>
      </div>
      {!data && <ListSkeleton rows={2} className="mt-3" rowClassName="h-12" />}
      <ul className="mt-3 space-y-2">
        {(data ?? []).map((n) => (
          <li key={n.id} className="group rounded-md border border-border bg-bg px-3 py-2">
            <div className="whitespace-pre-wrap text-xs">{n.body}</div>
            <div className="mt-1 flex items-center justify-between text-2xs text-subtle">
              {ago(n.updatedAt)}
              <button
                className={deleting === n.id ? "opacity-100" : "opacity-0 transition-opacity hover:text-danger group-hover:opacity-100"}
                aria-label="Delete note"
                disabled={deleting === n.id}
                onClick={async () => {
                  setDeleting(n.id);
                  try {
                    await del(`/api/notes/${n.id}`);
                    await mutate();
                  } finally {
                    setDeleting(null);
                  }
                }}
              >
                {deleting === n.id ? <Spinner className="h-3 w-3" /> : <Trash2 className="h-3 w-3" />}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
