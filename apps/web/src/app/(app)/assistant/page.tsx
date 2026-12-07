"use client";
import { AssistantPanel } from "@/components/AssistantPanel";

export default function AssistantPage() {
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-11 shrink-0 items-center border-b border-border bg-panel px-4 text-sm font-semibold">AI learning assistant</div>
      <div className="min-h-0 flex-1">
        <AssistantPanel />
      </div>
    </div>
  );
}
