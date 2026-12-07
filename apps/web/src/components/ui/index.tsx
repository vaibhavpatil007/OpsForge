"use client";
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "outline";
type Size = "xs" | "sm" | "md";

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; loading?: boolean; icon?: ReactNode }>(
  function Button({ variant = "secondary", size = "sm", loading, icon, className, children, disabled, ...rest }, ref) {
    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={cn(
          "inline-flex select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-md font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
          size === "xs" && "h-6 px-2 text-2xs",
          size === "sm" && "h-8 px-3 text-xs",
          size === "md" && "h-9 px-4 text-sm",
          variant === "primary" && "bg-accent text-accent-fg hover:bg-accent/90",
          variant === "secondary" && "border border-border bg-raised text-fg hover:bg-raised/70 hover:border-subtle/50",
          variant === "outline" && "border border-border text-fg hover:bg-raised",
          variant === "ghost" && "text-muted hover:bg-raised hover:text-fg",
          variant === "danger" && "border border-danger/40 bg-danger/10 text-danger hover:bg-danger/20",
          className,
        )}
        {...rest}
      >
        {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : icon}
        {children}
      </button>
    );
  },
);

const tones = {
  neutral: "border-border bg-raised text-muted",
  accent: "border-accent/30 bg-accent/10 text-accent",
  ok: "border-ok/30 bg-ok/10 text-ok",
  warn: "border-warn/30 bg-warn/10 text-warn",
  danger: "border-danger/30 bg-danger/10 text-danger",
};
export type Tone = keyof typeof tones;

export function Badge({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={cn("inline-flex h-5 items-center gap-1 rounded border px-1.5 text-2xs font-medium", tones[tone], className)}>{children}</span>;
}

export function ProgressBar({ value, max = 100, tone = "accent", className }: { value: number; max?: number; tone?: "accent" | "ok" | "warn" | "danger"; className?: string }) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  const color = { accent: "bg-accent", ok: "bg-ok", warn: "bg-warn", danger: "bg-danger" }[tone];
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-raised", className)} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn("h-full rounded-full transition-[width] duration-500", color)} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn("h-4 w-4 animate-spin text-muted", className)} />;
}

/** Centered spinner with a label, for full-height areas (workspace, playground, shell). */
export function LoadingBlock({ label = "Loading…", className }: { label?: string; className?: string }) {
  return (
    <div role="status" aria-live="polite" className={cn("flex h-full min-h-[200px] w-full items-center justify-center gap-2 text-xs text-muted", className)}>
      <Spinner /> {label}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("animate-pulse rounded bg-raised", className)} />;
}

/** Placeholder rows for a list or table that is still loading. */
export function ListSkeleton({ rows = 5, className, rowClassName }: { rows?: number; className?: string; rowClassName?: string }) {
  return (
    <div role="status" aria-live="polite" className={cn("space-y-2", className)}>
      <span className="sr-only">Loading…</span>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className={cn("h-8", rowClassName)} />
      ))}
    </div>
  );
}

/** Page-shaped placeholder shown while a page's data loads, so the layout does not jump. */
export function PageSkeleton({ variant = "grid" }: { variant?: "grid" | "list" | "detail" | "dashboard" }) {
  return (
    <div role="status" aria-live="polite">
      <span className="sr-only">Loading…</span>
      <div className="mb-6 space-y-2">
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-6 w-64 max-w-full" />
        <Skeleton className="h-4 w-[28rem] max-w-full" />
      </div>
      {variant === "dashboard" && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="card space-y-2 px-4 py-3">
                <Skeleton className="h-3 w-20" />
                <Skeleton className="h-6 w-12" />
                <Skeleton className="h-3 w-24" />
              </div>
            ))}
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
          </div>
          <Skeleton className="mt-4 h-56" />
        </>
      )}
      {variant === "grid" && (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="card space-y-3 p-4">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-5/6" />
              <Skeleton className="h-1.5 w-full" />
            </div>
          ))}
        </div>
      )}
      {variant === "list" && (
        <div className="card divide-y divide-border">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-3">
              <Skeleton className="h-4 w-4 shrink-0" />
              <Skeleton className="h-3 flex-1" />
              <Skeleton className="h-5 w-16" />
            </div>
          ))}
        </div>
      )}
      {variant === "detail" && (
        <div className="card space-y-3 p-6">
          {["w-1/3", "w-full", "w-11/12", "w-4/5", "w-full", "w-2/3"].map((w, i) => (
            <Skeleton key={i} className={cn("h-3", w, i === 0 && "mb-2 h-4")} />
          ))}
          <Skeleton className="!mt-6 h-32 w-full" />
        </div>
      )}
    </div>
  );
}

export function StatusDot({ tone, pulse }: { tone: "ok" | "warn" | "danger" | "neutral" | "accent"; pulse?: boolean }) {
  const c = { ok: "bg-ok", warn: "bg-warn", danger: "bg-danger", neutral: "bg-subtle", accent: "bg-accent" }[tone];
  return <span className={cn("inline-block h-2 w-2 shrink-0 rounded-full", c, pulse && "animate-pulseDot")} />;
}

export function PageHeader({ title, description, actions, eyebrow }: { title: string; description?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <div className="label mb-1.5">{eyebrow}</div>}
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Section({ title, actions, children, className, bodyClassName }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string }) {
  return (
    <section className={cn("card", className)}>
      {(title || actions) && (
        <header className="flex h-10 items-center justify-between border-b border-border px-4">
          <h2 className="text-xs font-semibold text-fg">{title}</h2>
          {actions}
        </header>
      )}
      <div className={cn("p-4", bodyClassName)}>{children}</div>
    </section>
  );
}

export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      {icon && <div className="mb-3 text-subtle">{icon}</div>}
      <div className="text-sm font-medium">{title}</div>
      {children && <div className="mt-1 max-w-md text-xs text-muted">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const msg = error instanceof Error ? error.message : String(error);
  return (
    <div className="flex items-start justify-between gap-3 rounded-md border border-danger/30 bg-danger/10 px-3 py-2.5 text-xs text-danger">
      <span>{msg}</span>
      {onRetry && (
        <button onClick={onRetry} className="shrink-0 underline underline-offset-2">
          Retry
        </button>
      )}
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange, className, size = "sm" }: { tabs: { id: NoInfer<T>; label: ReactNode; count?: number }[]; value: T; onChange(v: NoInfer<T>): void; className?: string; size?: "sm" | "xs" }) {
  return (
    <div role="tablist" className={cn("flex items-center gap-0.5 overflow-x-auto", className)}>
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={cn(
            "inline-flex shrink-0 items-center gap-1.5 rounded-md font-medium transition-colors",
            size === "sm" ? "h-7 px-2.5 text-xs" : "h-6 px-2 text-2xs",
            value === t.id ? "bg-raised text-fg" : "text-muted hover:text-fg",
          )}
        >
          {t.label}
          {t.count !== undefined && <span className="rounded bg-bg px-1 font-mono text-2xs text-subtle">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export const difficultyTone = (d: string): Tone => (d === "EASY" ? "ok" : d === "MEDIUM" ? "accent" : d === "HARD" ? "warn" : "danger");

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="card px-4 py-3">
      <div className="label">{label}</div>
      <div className="mt-1 text-xl font-semibold tabular-nums tracking-tight">{value}</div>
      {sub && <div className="mt-0.5 text-2xs text-muted">{sub}</div>}
    </div>
  );
}
