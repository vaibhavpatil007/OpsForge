import { cn } from "@/lib/cn";

/**
 * OpsForge brand mark: a terminal prompt forged inside a hex nut –
 * hands-on command-line work on engineered infrastructure.
 * Colours follow the theme tokens so it works on dark and light surfaces.
 */
export function LogoMark({ className, variant = "solid" }: { className?: string; variant?: "solid" | "outline" }) {
  const hex = "M16 2.6 27.6 9.3v13.4L16 29.4 4.4 22.7V9.3z";
  return (
    <svg viewBox="0 0 32 32" className={cn("h-6 w-6 shrink-0", className)} aria-hidden="true">
      {variant === "solid" ? (
        <>
          <path d={hex} fill="rgb(var(--brand))" />
          <path d="M10.6 11.8 15 16l-4.4 4.2" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M17 20.6h5" stroke="#7CC4FF" strokeWidth="2.6" strokeLinecap="round" />
        </>
      ) : (
        <>
          <path d={hex} fill="none" stroke="rgb(var(--accent))" strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M10.6 11.8 15 16l-4.4 4.2" fill="none" stroke="rgb(var(--accent))" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M17 20.6h5" stroke="rgb(var(--accent))" strokeWidth="2.6" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

export function Logo({ className, markClassName, compact }: { className?: string; markClassName?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <LogoMark className={markClassName} />
      {!compact && (
        <span className="text-[15px] font-semibold tracking-tight">
          Ops<span className="text-accent">Forge</span>
        </span>
      )}
    </span>
  );
}

export const BRAND = {
  name: "OpsForge",
  tagline: "Build Skills. Break Things. Master Engineering.",
  description: "OpsForge is a hands-on DevOps engineering academy: real lab environments, production-inspired challenges and validated projects.",
};
