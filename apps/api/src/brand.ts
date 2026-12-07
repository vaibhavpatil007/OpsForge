import { existsSync, readFileSync } from "fs";
import { resolve } from "path";
import { config } from "./config";

/**
 * Instance branding from brand.config.json (repository root, or the file named
 * by BRAND_CONFIG). Only the fields the API needs; see docs/REBRANDING.md.
 */
function loadBrand(): { name: string } {
  const candidates = process.env.BRAND_CONFIG
    ? [resolve(process.env.BRAND_CONFIG)]
    : [resolve(process.cwd(), "brand.config.json"), resolve(process.cwd(), "../../brand.config.json"), resolve(__dirname, "../../../brand.config.json")];
  for (const file of candidates) {
    if (!existsSync(file)) continue;
    try {
      const raw = JSON.parse(readFileSync(file, "utf8")) as { name?: string };
      return { name: raw.name?.trim() || "OpsForge" };
    } catch {
      break;
    }
  }
  return { name: "OpsForge" };
}

export const brand = loadBrand();

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

/**
 * Deployment warnings shown in the logs and to administrators. Privileged
 * Docker-in-Docker labs (LAB_RUNTIME=runc) let a learner reach the host – fine
 * on a developer machine, unsafe once strangers can sign up.
 */
export function deploymentWarnings(): string[] {
  const warnings: string[] = [];
  const host = new URL(config.WEB_ORIGIN).hostname;
  const isPublic = !LOCAL_HOSTS.has(host);
  if (isPublic && config.LAB_PROVIDER === "docker-local" && config.LAB_RUNTIME === "runc") {
    warnings.push(
      `Labs run as privileged containers (LAB_RUNTIME=runc) while the site is served at ${config.WEB_ORIGIN}. A learner could escape a lab onto this server. Use LAB_RUNTIME=sysbox-runc or dedicated lab VMs before letting untrusted users sign up – see docs/DEPLOYMENT.md.`,
    );
  }
  if (isPublic && config.JWT_SECRET === "change-me-to-a-long-random-string") {
    warnings.push("JWT_SECRET still has the example value from .env.example – anyone can forge logins. Generate a new secret.");
  }
  if (isPublic && config.WEB_ORIGIN.startsWith("https://") && !config.COOKIE_SECURE) {
    warnings.push("The site is served over HTTPS but COOKIE_SECURE=false – set COOKIE_SECURE=true.");
  }
  return warnings;
}
