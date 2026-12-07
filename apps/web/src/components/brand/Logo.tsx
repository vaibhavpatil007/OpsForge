import { BRAND } from "@/lib/brand";
import { cn } from "@/lib/cn";

/**
 * Brand mark. With `logo.mark` set in brand.config.json it renders that image;
 * otherwise the built-in OpsForge mark (a terminal prompt forged inside a hex
 * nut), whose colours follow the theme tokens on dark and light surfaces.
 */
export function LogoMark({ className, variant = "solid" }: { className?: string; variant?: "solid" | "outline" }) {
  if (BRAND.logo.mark) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={BRAND.logo.mark} alt="" aria-hidden="true" className={cn("h-6 w-6 shrink-0 object-contain", className)} />;
  }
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
          <Wordmark />
        </span>
      )}
    </span>
  );
}

/** The instance name, with the `wordmarkAccent` part (if it ends the name) in the accent colour. */
function Wordmark() {
  const { name, wordmarkAccent: accent } = BRAND;
  if (!accent || !name.endsWith(accent) || accent === name) return <>{name}</>;
  return (
    <>
      {name.slice(0, -accent.length)}
      <span className="text-accent">{accent}</span>
    </>
  );
}
