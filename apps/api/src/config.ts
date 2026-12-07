import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  API_PORT: z.coerce.number().default(4000),
  JWT_SECRET: z.string().min(16, "JWT_SECRET must be at least 16 characters"),
  WEB_ORIGIN: z.string().url().default("http://localhost:3100"),
  COOKIE_SECURE: z
    .string()
    .default("false")
    .transform((v) => v === "true"),

  LAB_PROVIDER: z.enum(["docker-local"]).default("docker-local"),
  DOCKER_HOST_SOCKET: z.string().optional().default(""),
  LAB_IMAGE: z.string().default("dockerlab/lab-docker:latest"),
  LAB_RUNTIME: z.enum(["runc", "sysbox-runc"]).default("runc"),
  LAB_CPU_LIMIT: z.coerce.number().positive().default(1.5),
  LAB_MEMORY_MB: z.coerce.number().int().min(512).default(2048),
  LAB_PIDS_LIMIT: z.coerce.number().int().min(128).default(1024),
  LAB_SESSION_MINUTES: z.coerce.number().int().min(5).default(90),
  LAB_IDLE_MINUTES: z.coerce.number().int().min(5).default(30),
  LAB_MAX_SESSIONS_PER_USER: z.coerce.number().int().min(1).default(1),
  LAB_MAX_SESSIONS_TOTAL: z.coerce.number().int().min(1).default(20),
  DOCKERLAB_REGISTRY_MIRROR: z.string().optional().default(""),

  // Kubernetes labs: same isolation model (one private engine per session), with a
  // k3s cluster created inside it by k3d. Clusters need more memory than Docker labs.
  K8S_LABS_ENABLED: z
    .string()
    .default("true")
    .transform((v) => v === "true"),
  K8S_LAB_IMAGE: z.string().default("dockerlab/lab-k8s:latest"),
  K8S_LAB_CPU_LIMIT: z.coerce.number().positive().default(2),
  K8S_LAB_MEMORY_MB: z.coerce.number().int().min(2048).default(4096),
  K8S_LAB_PIDS_LIMIT: z.coerce.number().int().min(1024).default(4096),

  // AI features (assistant, open-answer evaluation, research drafts). Optional:
  // without a key the platform falls back to rubric grading and manual authoring.
  AI_PROVIDER: z.enum(["anthropic", "none"]).default("none"),
  ANTHROPIC_API_KEY: z.string().optional().default(""),
  AI_MODEL: z.string().default("claude-sonnet-5-5"),
  AI_MAX_TOKENS: z.coerce.number().int().min(256).max(8192).default(1500),

  // Weekly research job (reads public APIs/feeds only; never auto-publishes).
  RESEARCH_ENABLED: z
    .string()
    .default("true")
    .transform((v) => v === "true"),
  RESEARCH_MAX_DRAFTS_PER_RUN: z.coerce.number().int().min(0).max(25).default(5),
  GITHUB_TOKEN: z.string().optional().default(""),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid configuration:\n" + parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n"));
  console.error("Copy .env.example to .env at the repository root and fill it in.");
  process.exit(1);
}

export const config = parsed.data;
export type Config = typeof config;
