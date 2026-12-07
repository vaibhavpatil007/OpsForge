"use client";
import { useEffect } from "react";
import { SWRConfig } from "swr";
import { fetcher, ApiError } from "@/lib/api";
import { useUi } from "@/lib/store";

export function Providers({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    try {
      const t = localStorage.getItem("dl-theme");
      if (t === "light" || t === "dark") useUi.setState({ theme: t });
    } catch {
      /* ignore */
    }
  }, []);
  return (
    <SWRConfig
      value={{
        fetcher,
        revalidateOnFocus: false,
        shouldRetryOnError: (e) => !(e instanceof ApiError && [401, 403, 404].includes(e.status)),
        errorRetryCount: 2,
      }}
    >
      {children}
    </SWRConfig>
  );
}
