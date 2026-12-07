import { rule, type EnvironmentSpec } from "../types";

/**
 * Images used by Kubernetes labs. They are preloaded into every lab cluster by
 * the lab image build (infra/lab-images/kubernetes/build.mjs), so labs start
 * fast and keep working when Docker Hub is slow. The content check rejects
 * images outside this list in manifests and setup scripts (except deliberately
 * broken references in troubleshooting scenarios, marked with `# broken-image`).
 */
export const IMG = {
  nginx: "nginx:1.27-alpine",
  nginxNext: "nginx:1.28-alpine",
  busybox: "busybox:1.37",
  redis: "redis:7.4-alpine",
} as const;

export const PRELOADED_IMAGES: string[] = Object.values(IMG);

/** Wraps a manifest into an idempotent `kubectl apply` heredoc for setup scripts. */
export const apply = (manifest: string) => `kubectl apply -f - >/dev/null <<'YAML'\n${manifest.trim()}\nYAML`;

/** Waits for a deployment to become available during setup (keeps scenarios deterministic). */
export const waitFor = (name: string, ns = "default", seconds = 150) => `kubectl -n ${ns} rollout status deploy/${name} --timeout=${seconds}s >/dev/null`;

/** Traefik is installed by k3s a little after the API is up; ingress labs wait for it. */
export const waitTraefik = `for i in $(seq 1 90); do kubectl -n kube-system get deploy traefik >/dev/null 2>&1 && break; sleep 2; done
kubectl -n kube-system rollout status deploy/traefik --timeout=180s >/dev/null`;

export const single: EnvironmentSpec["cluster"] = { profile: "single" };
export const multi: EnvironmentSpec["cluster"] = { profile: "multi" };
export const withIngress: EnvironmentSpec["cluster"] = { profile: "single", ingress: true };

/** Node names in lab clusters (k3d naming: k3d-<cluster>-<role>-<n>). */
export const NODES = { server: "k3d-opsforge-server-0", agent0: "k3d-opsforge-agent-0", agent1: "k3d-opsforge-agent-1" } as const;

// ── Common checks ──
export const deploymentReady = (name: string, namespace = "default", replicas?: number, hint?: string) =>
  rule(
    "k8s_deployment_ready",
    { name, namespace, ...(replicas !== undefined ? { replicas } : {}) },
    `Deployment ${namespace}/${name} is fully rolled out${replicas !== undefined ? ` with ${replicas} ready replicas` : ""}`,
    hint ?? `kubectl -n ${namespace} get deploy ${name} and kubectl -n ${namespace} describe deploy ${name} show what is missing.`,
  );

export const exists = (kind: string, name: string, namespace?: string, hint?: string) =>
  rule("k8s_resource_exists", { kind, name, ...(namespace ? { namespace } : {}) }, `${kind} ${namespace ? namespace + "/" : ""}${name} exists`, hint);

export const field = (kind: string, name: string, namespace: string | undefined, path: string, op: string, value: unknown, description: string, hint?: string) =>
  rule("k8s_field", { kind, name, ...(namespace ? { namespace } : {}), path, op, value }, description, hint);

export const image = (name: string, namespace: string, img: string, container?: string, kind = "deployment") =>
  rule("k8s_container_image", { kind, name, namespace, image: img, ...(container ? { container } : {}) }, `${kind} ${namespace}/${name} runs ${img}`);

export const httpOk = (url: string, namespace: string, description: string, extra: Record<string, unknown> = {}, hint?: string) =>
  rule("k8s_http_ok", { url, namespace, ...extra }, description, hint ?? "Test from inside the cluster: kubectl run tmp --rm -it --image=busybox:1.37 --restart=Never -- wget -qO- <url>");

export const blocked = (url: string, namespace: string, labels: Record<string, string>, description: string, hint?: string) =>
  rule("k8s_connection_blocked", { url, namespace, labels }, description, hint);

export const sh = (command: string, description: string, hint?: string, timeoutSec?: number) =>
  rule("command_succeeds", { command, ...(timeoutSec ? { timeoutSec } : {}) }, description, hint);
