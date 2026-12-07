import { readFileSync, existsSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

// Load NEXT_PUBLIC_* values from the repository-root .env so both apps share one file.
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../.env");
if (existsSync(root)) {
  for (const line of readFileSync(root, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*(NEXT_PUBLIC_[A-Z0-9_]+)\s*=\s*"?([^"]*)"?\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

// Branding (name, logo, colours, operator, source link) from brand.config.json – see docs/REBRANDING.md.
const brandFile = process.env.BRAND_CONFIG ? resolve(process.env.BRAND_CONFIG) : resolve(dirname(fileURLToPath(import.meta.url)), "../../brand.config.json");
const brand = existsSync(brandFile) ? JSON.parse(readFileSync(brandFile, "utf8")) : {};

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  eslint: { ignoreDuringBuilds: true },
  async redirects() {
    // Old routes from before the current route structure.
    return [
      { source: "/overview", destination: "/dashboard", permanent: false },
      { source: "/paths", destination: "/learning", permanent: false },
      { source: "/paths/:slug", destination: "/learning/:slug", permanent: false },
      { source: "/scenarios", destination: "/challenges", permanent: false },
      { source: "/scenarios/:slug", destination: "/challenges/:slug", permanent: false },
      { source: "/academy", destination: "/technologies", permanent: false },
    ];
  },
  env: {
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000",
    NEXT_PUBLIC_WS_URL: process.env.NEXT_PUBLIC_WS_URL ?? "ws://localhost:4000",
    NEXT_PUBLIC_BRAND: JSON.stringify(brand),
  },
};

export default nextConfig;
