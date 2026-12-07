"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import useSWR from "swr";
import {
  Award,
  Bot,
  CalendarClock,
  MessagesSquare,
  ShieldCheck,
  BookOpen,
  ClipboardCheck,
  FileText,
  FlaskConical,
  FolderGit2,
  LayoutDashboard,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Route,
  Server,
  Settings,
  Siren,
  Terminal,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { Logo } from "../brand/Logo";
import { ListSkeleton } from "../ui";
import { useMe } from "./AppShell";
import { useUi } from "@/lib/store";
import type { Domain } from "@/lib/types";
import { BRAND, IS_UPSTREAM_BRAND } from "@/lib/brand";

const nav = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/learning", label: "Learning Paths", icon: Route },
  { href: "/labs", label: "Labs", icon: FlaskConical },
  { href: "/challenges", label: "Scenario Challenges", icon: Siren },
  { href: "/interview-prep/weekly", label: "Weekly Challenges", icon: CalendarClock },
  { href: "/interview-prep", label: "Interview Prep", icon: MessagesSquare },
  { href: "/assistant", label: "AI Assistant", icon: Bot },
  { href: "/projects", label: "Projects", icon: FolderGit2 },
  { href: "/playground", label: "Docker Playground", icon: Network },
  { href: "/playground/kubernetes", label: "Cluster Playground", icon: Server },
  { href: "/reference", label: "Command Reference", icon: Terminal },
  { href: "/assessments", label: "Assessments", icon: ClipboardCheck },
  { href: "/achievements", label: "Achievements", icon: Award },
  { href: "/docs", label: "Documentation", icon: FileText },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function Sidebar() {
  const pathname = usePathname();
  const collapsed = useUi((s) => s.sidebarCollapsed);
  const toggle = useUi((s) => s.toggleSidebar);
  const { data: domains } = useSWR<Domain[]>("/api/catalog/domains");
  const { me } = useMe();
  const items = me.role === "ADMIN" ? [...nav, { href: "/admin/content", label: "Content Review", icon: ShieldCheck }] : nav;

  return (
    <aside className={cn("flex shrink-0 flex-col border-r border-border bg-panel transition-[width] duration-200", collapsed ? "w-[52px]" : "w-60")}>
      <div className="flex h-12 items-center justify-between border-b border-border px-3">
        {!collapsed && (
          <Link href="/dashboard" aria-label={`${BRAND.name} dashboard`}>
            <Logo markClassName="h-6 w-6" />
          </Link>
        )}
        <button onClick={toggle} className="rounded p-1 text-subtle hover:bg-raised hover:text-fg" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
          {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-2 py-3">
        <ul className="space-y-0.5">
          {items.map(({ href, label, icon: Icon }) => {
            // Most specific match wins (e.g. /interview-prep/weekly vs /interview-prep).
            const matches = (h: string) => pathname === h || pathname.startsWith(h + "/");
            const active =
              (matches(href) && !items.some((n) => n.href !== href && n.href.startsWith(href) && matches(n.href))) ||
              (href === "/learning" && pathname.startsWith("/lessons"));
            return (
              <li key={href}>
                <Link
                  href={href}
                  title={collapsed ? label : undefined}
                  className={cn(
                    "flex h-8 items-center gap-2.5 rounded-md px-2 text-[13px] transition-colors",
                    active ? "bg-raised font-medium text-fg" : "text-muted hover:bg-raised/60 hover:text-fg",
                  )}
                >
                  <Icon className={cn("h-4 w-4 shrink-0", active && "text-accent")} />
                  {!collapsed && <span className="truncate">{label}</span>}
                </Link>
              </li>
            );
          })}
        </ul>

        {!collapsed && (
          <div className="mt-6">
            <Link href="/technologies" className={cn("label flex items-center gap-1.5 px-2 hover:text-fg", pathname === "/technologies" && "text-fg")}>
              <BookOpen className="h-3 w-3" /> Technology Academy
            </Link>
            {!domains && <ListSkeleton rows={4} className="mt-2 px-2" rowClassName="h-5" />}
            <ul className="mt-2 space-y-0.5">
              {(domains ?? []).map((d) => (
                <li key={d.slug}>
                  {d.status === "AVAILABLE" ? (
                    <Link href={d.paths[0] ? `/learning/${d.paths[0].slug}` : "/technologies"} className="flex h-7 items-center justify-between rounded-md px-2 text-xs text-fg hover:bg-raised/60">
                      <span>{d.name}</span>
                      <span className="text-2xs text-ok">Available</span>
                    </Link>
                  ) : (
                    <div className="flex h-7 cursor-default items-center justify-between rounded-md px-2 text-xs text-subtle" aria-disabled>
                      <span>{d.name}</span>
                      <span className="text-2xs">Coming soon</span>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </nav>
      {!collapsed && (
        <a href={BRAND.sourceCodeUrl} target="_blank" rel="noreferrer" className="border-t border-border px-4 py-2 text-2xs text-subtle hover:text-fg">
          Source code · AGPL-3.0{!IS_UPSTREAM_BRAND && " · Powered by OpsForge"}
        </a>
      )}
    </aside>
  );
}
