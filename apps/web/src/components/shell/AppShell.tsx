"use client";
import { createContext, useContext, useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import useSWR from "swr";
import { ApiError } from "@/lib/api";
import type { Me } from "@/lib/types";
import { useUi } from "@/lib/store";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";
import { LoadingBlock, ErrorBox } from "../ui";

const MeContext = createContext<{ me: Me; refresh(): void } | null>(null);

export function useMe() {
  const v = useContext(MeContext);
  if (!v) throw new Error("useMe outside AppShell");
  return v;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { data: me, error, mutate } = useSWR<Me>("/api/auth/me");
  const setTheme = useUi((s) => s.setTheme);

  useEffect(() => {
    if (error instanceof ApiError && error.status === 401) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [error, router, pathname]);

  useEffect(() => {
    if (me?.theme) {
      try {
        if (!localStorage.getItem("dl-theme")) setTheme(me.theme);
      } catch {
        /* ignore */
      }
    }
  }, [me?.theme, setTheme]);

  if (error && !(error instanceof ApiError && error.status === 401)) {
    return (
      <div className="mx-auto mt-24 max-w-lg p-6">
        <ErrorBox error={error} onRetry={() => mutate()} />
      </div>
    );
  }
  if (!me) {
    return (
      <LoadingBlock className="h-screen" label="Loading your workspace…" />
    );
  }

  // The lab workspace uses the full height and manages its own scrolling.
  const fullBleed = /^\/(labs|challenges|projects)\/[^/]+$/.test(pathname) || pathname.startsWith("/playground") || pathname.startsWith("/assistant");

  return (
    <MeContext.Provider value={{ me, refresh: () => void mutate() }}>
      <div className="flex h-screen overflow-hidden">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar />
          <main className={fullBleed ? "min-h-0 flex-1 overflow-hidden" : "min-h-0 flex-1 overflow-y-auto"}>
            {fullBleed ? children : <div className="mx-auto w-full max-w-[1280px] px-6 py-6">{children}</div>}
          </main>
        </div>
      </div>
    </MeContext.Provider>
  );
}
