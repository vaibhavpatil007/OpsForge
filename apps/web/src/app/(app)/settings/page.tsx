"use client";
import { useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { Moon, Sun } from "lucide-react";
import { api, patch, post } from "@/lib/api";
import type { Session } from "@/lib/types";
import { useUi } from "@/lib/store";
import { duration, titleCase } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useMe } from "@/components/shell/AppShell";
import { Badge, Button, ErrorBox, ListSkeleton, PageHeader, Section, Spinner } from "@/components/ui";

interface AdminDomain {
  slug: string;
  name: string;
  status: "AVAILABLE" | "COMING_SOON" | "DISABLED";
  providerKey: string | null;
  providerRegistered: boolean;
  _count: { labs: number; modules: number };
}
interface AdminStatus {
  providers: { key: string; health: { ok: boolean; detail: string } }[];
  sessions: { status: string; _count: number }[];
  users: number;
  warnings?: string[];
}

function AdminPanel() {
  const { data: domains, mutate } = useSWR<AdminDomain[]>("/api/admin/domains");
  const { data: status } = useSWR<AdminStatus>("/api/admin/status", { refreshInterval: 15_000 });
  const [err, setErr] = useState<unknown>(null);
  const [savingDomain, setSavingDomain] = useState<string | null>(null);
  return (
    <Section title="Administration" className="mt-4">
      {status?.warnings?.map((w) => (
        <div key={w} role="alert" className="mb-3 rounded-md border border-danger/40 bg-danger/10 px-3 py-2.5 text-xs text-danger">
          <strong className="font-semibold">Deployment warning: </strong>
          {w}
        </div>
      ))}
      {!status && <ListSkeleton rows={3} className="mb-4" rowClassName="h-4" />}
      {status && (
        <div className="mb-4 space-y-1.5 text-xs">
          {status.providers.map((p) => (
            <div key={p.key} className="flex items-start gap-2">
              <Badge tone={p.health.ok ? "ok" : "danger"}>{p.key}</Badge>
              <span className="text-muted">{p.health.detail}</span>
            </div>
          ))}
          <div className="text-2xs text-subtle">
            {status.users} users · sessions: {status.sessions.map((s) => `${titleCase(s.status)} ${s._count}`).join(", ") || "none"}
          </div>
        </div>
      )}
      <div className="label mb-2">Technology domains</div>
      {err !== null && <div className="mb-2"><ErrorBox error={err} /></div>}
      {!domains && <ListSkeleton rows={4} />}
      <table className="w-full text-xs">
        <tbody className="divide-y divide-border">
          {(domains ?? []).map((d) => (
            <tr key={d.slug}>
              <td className="py-2">{d.name}</td>
              <td className="py-2 text-2xs text-muted">
                {d._count.modules} modules · {d._count.labs} labs · provider {d.providerKey ?? "none"}
                {d.providerKey && !d.providerRegistered && " (not registered)"}
              </td>
              <td className="py-2 text-right">
                <select
                  className="input h-7 w-36 py-0 text-xs disabled:opacity-50"
                  value={d.status}
                  disabled={savingDomain === d.slug}
                  onChange={async (e) => {
                    setErr(null);
                    setSavingDomain(d.slug);
                    try {
                      await patch(`/api/admin/domains/${d.slug}`, { status: e.target.value });
                    } catch (x) {
                      setErr(x);
                    }
                    await mutate();
                    setSavingDomain(null);
                  }}
                >
                  <option value="AVAILABLE">Available</option>
                  <option value="COMING_SOON">Coming soon</option>
                  <option value="DISABLED">Disabled</option>
                </select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-2xs text-subtle">A domain can only be made available once it has learning content and a registered execution provider.</p>
    </Section>
  );
}

export default function SettingsPage() {
  const { me, refresh } = useMe();
  const theme = useUi((s) => s.theme);
  const setTheme = useUi((s) => s.setTheme);
  const [displayName, setDisplayName] = useState(me.displayName);
  const [bio, setBio] = useState(me.bio);
  const [saving, setSaving] = useState(false);
  const [pw, setPw] = useState({ currentPassword: "", newPassword: "" });
  const [pwMsg, setPwMsg] = useState<unknown>(null);
  const [changingPw, setChangingPw] = useState(false);
  const [exporting, setExporting] = useState(false);
  const { data: history } = useSWR<Session[]>("/api/sessions/history");

  return (
    <>
      <PageHeader eyebrow="Settings" title="Settings" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Profile">
          <label className="block space-y-1.5">
            <span className="label">Display name</span>
            <input className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
          </label>
          <label className="mt-3 block space-y-1.5">
            <span className="label">Bio</span>
            <textarea className="input h-20 resize-none py-2" value={bio} onChange={(e) => setBio(e.target.value)} />
          </label>
          <div className="mt-2 text-2xs text-subtle">{me.email} · {me.role === "ADMIN" ? "Administrator" : "Learner"}</div>
          <Button
            className="mt-3"
            variant="primary"
            loading={saving}
            onClick={async () => {
              setSaving(true);
              await patch("/api/auth/me", { displayName, bio }).finally(() => setSaving(false));
              refresh();
            }}
          >
            Save profile
          </Button>
        </Section>

        <Section title="Appearance">
          <div className="flex gap-2">
            {(["dark", "light"] as const).map((t) => (
              <button
                key={t}
                onClick={() => {
                  setTheme(t);
                  void patch("/api/auth/me", { theme: t });
                }}
                className={cn("flex flex-1 items-center justify-center gap-2 rounded-md border py-6 text-xs", theme === t ? "border-accent bg-accent/5" : "border-border hover:bg-raised")}
              >
                {t === "dark" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />} {titleCase(t)}
              </button>
            ))}
          </div>
          <div className="label mb-1.5 mt-5">Keyboard shortcuts</div>
          <dl className="grid grid-cols-[140px_1fr] gap-y-1 text-2xs text-muted">
            <dt><span className="kbd">Ctrl K</span></dt><dd>Global search</dd>
            <dt><span className="kbd">Ctrl Shift T</span></dt><dd>New terminal tab</dd>
            <dt><span className="kbd">Ctrl Shift C / V</span></dt><dd>Copy / paste in terminal</dd>
            <dt><span className="kbd">Ctrl S</span></dt><dd>Save file in the lab editor</dd>
          </dl>
        </Section>

        <Section title="Password">
          <div className="space-y-2">
            <input className="input" type="password" placeholder="Current password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} autoComplete="current-password" />
            <input className="input" type="password" placeholder="New password (8+ characters)" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} autoComplete="new-password" />
          </div>
          {pwMsg !== null && <div className="mt-2">{pwMsg === "ok" ? <div className="text-xs text-ok">Password changed.</div> : <ErrorBox error={pwMsg} />}</div>}
          <Button
            className="mt-3"
            disabled={!pw.currentPassword || pw.newPassword.length < 8}
            loading={changingPw}
            onClick={async () => {
              setChangingPw(true);
              try {
                await post("/api/auth/change-password", pw);
                setPw({ currentPassword: "", newPassword: "" });
                setPwMsg("ok");
              } catch (e) {
                setPwMsg(e);
              } finally {
                setChangingPw(false);
              }
            }}
          >
            Change password
          </Button>
        </Section>

        <Section title="Lab history" bodyClassName="p-0">
          <ul className="max-h-72 divide-y divide-border overflow-y-auto">
            {!history && <li><ListSkeleton rows={4} className="p-4" rowClassName="h-5" /></li>}
            {(history ?? []).map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-2 text-xs">
                <Link href={s.lab?.kind === "SCENARIO" ? `/challenges/${s.lab.slug}` : s.lab?.kind === "PROJECT" ? `/projects/${s.lab.slug}` : `/labs/${s.lab?.slug}`} className="truncate hover:text-accent">
                  {s.lab?.title}
                </Link>
                <span className="shrink-0 text-2xs text-muted">
                  {new Date(s.startedAt).toLocaleDateString()} · {duration(s.durationSec)} · {titleCase(s.status)}
                </span>
              </li>
            ))}
            {history?.length === 0 && <li className="px-4 py-6 text-center text-xs text-muted">No lab sessions yet.</li>}
          </ul>
        </Section>
      </div>
      {me.role === "ADMIN" && <AdminPanel />}
      <p className="mt-6 text-2xs text-subtle">
        Data export: your progress lives in the platform database. <button className="inline-flex items-center gap-1 underline disabled:opacity-60" disabled={exporting} onClick={async () => { setExporting(true); try { const d = await api("/api/progress/dashboard"); const blob = new Blob([JSON.stringify(d, null, 2)], { type: "application/json" }); const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "dockerlab-progress.json"; a.click(); } finally { setExporting(false); } }}>{exporting && <Spinner className="h-3 w-3" />}Download a JSON snapshot</button>.
      </p>
    </>
  );
}
