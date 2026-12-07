/**
 * Instance branding, loaded at build time from brand.config.json (repo root,
 * or the file named by BRAND_CONFIG) by next.config.mjs. Forks rebrand by
 * editing that file and replacing apps/web/public/brand/* – see docs/REBRANDING.md.
 */
interface BrandConfig {
  name: string;
  wordmarkAccent: string;
  tagline: string;
  headline: string;
  description: string;
  logo: { mark: string | null; ogImage: string };
  colors: { brand: string | null; accentDark: string | null; accentLight: string | null };
  operator: { name: string; contactEmail: string; url: string };
  sourceCodeUrl: string;
}

const raw = (() => {
  try {
    return JSON.parse(process.env.NEXT_PUBLIC_BRAND || "{}") as Partial<BrandConfig>;
  } catch {
    return {};
  }
})();

const name = raw.name?.trim() || "OpsForge";

export const BRAND = {
  name,
  wordmarkAccent: raw.wordmarkAccent ?? "",
  tagline: raw.tagline || "Build Skills. Break Things. Master Engineering.",
  headline: raw.headline || "Don't just learn DevOps. Practice it.",
  description: raw.description || "A hands-on DevOps engineering academy: real lab environments, production-inspired challenges and validated projects.",
  logo: { mark: raw.logo?.mark || null, ogImage: raw.logo?.ogImage || "/brand/og.png" },
  colors: { brand: raw.colors?.brand ?? null, accentDark: raw.colors?.accentDark ?? null, accentLight: raw.colors?.accentLight ?? null },
  operator: {
    name: raw.operator?.name?.trim() || name,
    contactEmail: raw.operator?.contactEmail?.trim() || "",
    url: raw.operator?.url?.trim() || "",
  },
  sourceCodeUrl: raw.sourceCodeUrl || "https://github.com/vaibhavpatil007/OpsForge",
};

/** True when this instance runs under its original name (shows the "Powered by" credit otherwise). */
export const IS_UPSTREAM_BRAND = name === "OpsForge";

/** "#1f6feb" → "31 111 235" (the RGB-triplet format the theme tokens use). */
function hexToTriplet(hex: string | null): string | null {
  const m = hex?.trim().match(/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  return m ? `${parseInt(m[1], 16)} ${parseInt(m[2], 16)} ${parseInt(m[3], 16)}` : null;
}

/** CSS overriding the theme's brand/accent tokens, or "" when the defaults are kept. */
export function brandThemeCss(): string {
  const brand = hexToTriplet(BRAND.colors.brand);
  const dark = hexToTriplet(BRAND.colors.accentDark);
  const light = hexToTriplet(BRAND.colors.accentLight);
  const rule = (sel: string, accent: string | null) => {
    const decls = [accent && `--accent:${accent}`, brand && `--brand:${brand}`].filter(Boolean).join(";");
    return decls ? `${sel}{${decls}}` : "";
  };
  return rule(":root", dark) + rule("html.light", light);
}
