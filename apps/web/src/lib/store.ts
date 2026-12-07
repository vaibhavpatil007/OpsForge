"use client";
import { create } from "zustand";

/**
 * Cross-page client state.
 * `pendingPaste` carries a command the learner chose to paste into the lab
 * terminal (from instructions or the command reference). The terminal only
 * pastes it – the learner still presses Enter, so nothing runs without their
 * explicit action.
 */
interface UiState {
  theme: "dark" | "light";
  setTheme(t: "dark" | "light"): void;
  pendingPaste: { id: number; text: string } | null;
  pasteToTerminal(text: string): void;
  consumePaste(id: number): void;
  sidebarCollapsed: boolean;
  toggleSidebar(): void;
}

export const useUi = create<UiState>((set) => ({
  theme: "dark",
  setTheme: (theme) => {
    set({ theme });
    if (typeof document !== "undefined") {
      document.documentElement.classList.toggle("light", theme === "light");
      try {
        localStorage.setItem("dl-theme", theme);
      } catch {
        /* storage unavailable */
      }
    }
  },
  pendingPaste: null,
  pasteToTerminal: (text) => set({ pendingPaste: { id: Date.now(), text } }),
  consumePaste: (id) => set((s) => (s.pendingPaste?.id === id ? { pendingPaste: null } : s)),
  sidebarCollapsed: false,
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
}));
