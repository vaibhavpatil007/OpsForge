"use client";
import { useEffect, useMemo, useState } from "react";
import { Tabs } from "./ui";

type WithDomain = { domain: { slug: string; name: string } };

/**
 * Technology track filter (Docker, Kubernetes, …) for catalog pages. The
 * selection is kept in the URL (?track=kubernetes) so links and reloads keep it.
 */
export function useTrack(items: WithDomain[] | undefined) {
  const [track, setTrackState] = useState("");
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("track");
    if (t) setTrackState(t);
  }, []);
  const tracks = useMemo(() => [...new Map((items ?? []).map((i) => [i.domain.slug, i.domain])).values()], [items]);
  const current = tracks.find((t) => t.slug === track)?.slug ?? tracks[0]?.slug ?? "";
  const setTrack = (t: string) => {
    setTrackState(t);
    const url = new URL(window.location.href);
    url.searchParams.set("track", t);
    window.history.replaceState(null, "", url.toString());
  };
  return { tracks, track: current, setTrack, name: tracks.find((t) => t.slug === current)?.name ?? "" };
}

export function TrackTabs({ tracks, value, onChange, counts }: { tracks: { slug: string; name: string }[]; value: string; onChange(v: string): void; counts?: Record<string, number> }) {
  if (tracks.length < 2) return null;
  return <Tabs value={value} onChange={onChange} tabs={tracks.map((t) => ({ id: t.slug, label: t.name, count: counts?.[t.slug] }))} />;
}
