import type { Exec } from "../docker/validators";
import { waitingReason } from "./validators";

/**
 * Reads the real state of a lab's Kubernetes cluster for the workspace panels,
 * the cluster playground and the assistant. Everything comes from the cluster's
 * API server via kubectl inside the learner's environment. Secret values are
 * never returned – only their key names.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Obj = any;

export interface K8sNode {
  name: string;
  roles: string[];
  ready: boolean;
  unschedulable: boolean;
  ip: string | null;
  kubeletVersion: string;
  taints: string[];
  labels: Record<string, string>;
  allocatable: { cpu: string; memory: string; pods: string };
  conditions: { type: string; status: string }[];
}
export interface K8sContainer {
  name: string;
  image: string;
  ready: boolean;
  restarts: number;
  state: string;
  reason: string | null;
  lastTermination: string | null;
}
export interface K8sPod {
  namespace: string;
  name: string;
  phase: string;
  status: string;
  ready: string;
  restarts: number;
  node: string | null;
  ip: string | null;
  owner: { kind: string; name: string } | null;
  labels: Record<string, string>;
  containers: K8sContainer[];
  createdAt: string;
  terminating: boolean;
}
export interface K8sWorkload {
  kind: "Deployment" | "StatefulSet" | "DaemonSet" | "ReplicaSet" | "Job" | "CronJob";
  namespace: string;
  name: string;
  desired: number;
  ready: number;
  updated: number;
  available: number;
  images: string[];
  selector: Record<string, string>;
  revision: string | null;
  owner: { kind: string; name: string } | null;
  detail: string | null;
}
export interface K8sService {
  namespace: string;
  name: string;
  type: string;
  clusterIP: string | null;
  ports: { name: string | null; port: number; targetPort: string; nodePort: number | null; protocol: string }[];
  selector: Record<string, string>;
  readyEndpoints: number;
  notReadyEndpoints: number;
  endpointPods: string[];
}
export interface K8sIngress {
  namespace: string;
  name: string;
  className: string | null;
  rules: { host: string; paths: { path: string; service: string; port: string }[] }[];
}
export interface K8sResources {
  cluster: { up: boolean; version: string | null; error?: string; nodes: number };
  nodes: K8sNode[];
  namespaces: { name: string; phase: string; labels: Record<string, string> }[];
  pods: K8sPod[];
  workloads: K8sWorkload[];
  services: K8sService[];
  ingresses: K8sIngress[];
  pvcs: { namespace: string; name: string; phase: string; volume: string | null; capacity: string | null; storageClass: string | null; accessModes: string[] }[];
  pvs: { name: string; phase: string; capacity: string | null; claim: string | null; reclaimPolicy: string }[];
  configMaps: { namespace: string; name: string; keys: string[] }[];
  secrets: { namespace: string; name: string; type: string; keys: string[] }[];
  networkPolicies: { namespace: string; name: string; podSelector: Record<string, string>; policyTypes: string[] }[];
  hpas: { namespace: string; name: string; target: string; min: number; max: number; current: number; desired: number; metrics: string }[];
  serviceAccounts: { namespace: string; name: string }[];
  roleBindings: { namespace: string | null; name: string; role: string; subjects: string[] }[];
  events: { namespace: string; type: string; reason: string; object: string; message: string; count: number; lastSeen: string | null }[];
  capturedAt: string;
}

const KINDS = [
  "nodes", "namespaces", "pods", "deployments", "statefulsets", "daemonsets", "replicasets", "jobs", "cronjobs",
  "services", "endpointslices.discovery.k8s.io", "ingresses", "persistentvolumeclaims", "persistentvolumes",
  "configmaps", "secrets", "networkpolicies", "horizontalpodautoscalers", "serviceaccounts", "rolebindings", "clusterrolebindings",
].join(",");

const owner = (o: Obj) => {
  const r = o.metadata?.ownerReferences?.[0];
  return r ? { kind: r.kind as string, name: r.name as string } : null;
};
const sel = (o: Obj): Record<string, string> => o.spec?.selector?.matchLabels ?? o.spec?.selector ?? {};
const images = (spec: Obj): string[] => (spec?.containers ?? []).map((c: Obj) => c.image);

/** Turns a `kubectl get … -o json` List into the panel model. Exported for tests. */
export function normalizeK8s(list: Obj, events: Obj[], version: string | null): K8sResources {
  const items: Obj[] = list?.items ?? [];
  const by = (kind: string) => items.filter((i) => i.kind === kind);

  const nodes: K8sNode[] = by("Node").map((n) => ({
    name: n.metadata.name,
    roles: Object.keys(n.metadata.labels ?? {})
      .filter((l) => l.startsWith("node-role.kubernetes.io/"))
      .map((l) => l.split("/")[1]),
    ready: (n.status?.conditions ?? []).some((c: Obj) => c.type === "Ready" && c.status === "True"),
    unschedulable: !!n.spec?.unschedulable,
    ip: (n.status?.addresses ?? []).find((a: Obj) => a.type === "InternalIP")?.address ?? null,
    kubeletVersion: n.status?.nodeInfo?.kubeletVersion ?? "",
    taints: (n.spec?.taints ?? []).map((t: Obj) => `${t.key}${t.value ? "=" + t.value : ""}:${t.effect}`),
    labels: n.metadata.labels ?? {},
    allocatable: { cpu: n.status?.allocatable?.cpu ?? "", memory: n.status?.allocatable?.memory ?? "", pods: n.status?.allocatable?.pods ?? "" },
    conditions: (n.status?.conditions ?? []).filter((c: Obj) => c.type !== "Ready" && c.status === "True").map((c: Obj) => ({ type: c.type, status: c.status })),
  }));

  const pods: K8sPod[] = by("Pod").map((p) => {
    const statuses: Obj[] = p.status?.containerStatuses ?? [];
    const containers: K8sContainer[] = (p.spec?.containers ?? []).map((c: Obj) => {
      const s = statuses.find((x) => x.name === c.name);
      const state = s?.state ? Object.keys(s.state)[0] : "waiting";
      const term = s?.lastState?.terminated;
      return {
        name: c.name,
        image: c.image,
        ready: !!s?.ready,
        restarts: s?.restartCount ?? 0,
        state,
        reason: s?.state?.[state]?.reason ?? null,
        lastTermination: term ? `${term.reason ?? "Terminated"} (exit ${term.exitCode})` : null,
      };
    });
    const terminating = !!p.metadata.deletionTimestamp;
    const reason = waitingReason(p);
    return {
      namespace: p.metadata.namespace,
      name: p.metadata.name,
      phase: p.status?.phase ?? "Unknown",
      status: terminating ? "Terminating" : reason ?? p.status?.phase ?? "Unknown",
      ready: `${containers.filter((c) => c.ready).length}/${containers.length}`,
      restarts: containers.reduce((s, c) => s + c.restarts, 0),
      node: p.spec?.nodeName ?? null,
      ip: p.status?.podIP ?? null,
      owner: owner(p),
      labels: p.metadata.labels ?? {},
      containers,
      createdAt: p.metadata.creationTimestamp,
      terminating,
    };
  });

  const workloads: K8sWorkload[] = [
    ...by("Deployment").map((d) => ({
      kind: "Deployment" as const,
      namespace: d.metadata.namespace,
      name: d.metadata.name,
      desired: d.spec?.replicas ?? 1,
      ready: d.status?.readyReplicas ?? 0,
      updated: d.status?.updatedReplicas ?? 0,
      available: d.status?.availableReplicas ?? 0,
      images: images(d.spec?.template?.spec),
      selector: sel(d),
      revision: d.metadata.annotations?.["deployment.kubernetes.io/revision"] ?? null,
      owner: owner(d),
      detail: d.spec?.strategy?.type ?? null,
    })),
    ...by("StatefulSet").map((s) => ({
      kind: "StatefulSet" as const,
      namespace: s.metadata.namespace,
      name: s.metadata.name,
      desired: s.spec?.replicas ?? 1,
      ready: s.status?.readyReplicas ?? 0,
      updated: s.status?.updatedReplicas ?? 0,
      available: s.status?.availableReplicas ?? s.status?.readyReplicas ?? 0,
      images: images(s.spec?.template?.spec),
      selector: sel(s),
      revision: s.status?.currentRevision ?? null,
      owner: owner(s),
      detail: s.spec?.serviceName ? `service ${s.spec.serviceName}` : null,
    })),
    ...by("DaemonSet").map((s) => ({
      kind: "DaemonSet" as const,
      namespace: s.metadata.namespace,
      name: s.metadata.name,
      desired: s.status?.desiredNumberScheduled ?? 0,
      ready: s.status?.numberReady ?? 0,
      updated: s.status?.updatedNumberScheduled ?? 0,
      available: s.status?.numberAvailable ?? 0,
      images: images(s.spec?.template?.spec),
      selector: sel(s),
      revision: null,
      owner: owner(s),
      detail: null,
    })),
    ...by("ReplicaSet").map((r) => ({
      kind: "ReplicaSet" as const,
      namespace: r.metadata.namespace,
      name: r.metadata.name,
      desired: r.spec?.replicas ?? 0,
      ready: r.status?.readyReplicas ?? 0,
      updated: r.status?.replicas ?? 0,
      available: r.status?.availableReplicas ?? 0,
      images: images(r.spec?.template?.spec),
      selector: sel(r),
      revision: r.metadata.annotations?.["deployment.kubernetes.io/revision"] ?? null,
      owner: owner(r),
      detail: null,
    })),
    ...by("Job").map((j) => ({
      kind: "Job" as const,
      namespace: j.metadata.namespace,
      name: j.metadata.name,
      desired: j.spec?.completions ?? 1,
      ready: j.status?.succeeded ?? 0,
      updated: j.status?.active ?? 0,
      available: j.status?.succeeded ?? 0,
      images: images(j.spec?.template?.spec),
      selector: {},
      revision: null,
      owner: owner(j),
      detail: `succeeded ${j.status?.succeeded ?? 0}, failed ${j.status?.failed ?? 0}`,
    })),
    ...by("CronJob").map((c) => ({
      kind: "CronJob" as const,
      namespace: c.metadata.namespace,
      name: c.metadata.name,
      desired: 0,
      ready: (c.status?.active ?? []).length,
      updated: 0,
      available: 0,
      images: images(c.spec?.jobTemplate?.spec?.template?.spec),
      selector: {},
      revision: null,
      owner: null,
      detail: `${c.spec?.schedule}${c.spec?.suspend ? " (suspended)" : ""}${c.status?.lastScheduleTime ? ` · last ${c.status.lastScheduleTime}` : ""}`,
    })),
  ];

  const slices = by("EndpointSlice");
  const services: K8sService[] = by("Service").map((s) => {
    const mine = slices.filter((e) => e.metadata.namespace === s.metadata.namespace && e.metadata.labels?.["kubernetes.io/service-name"] === s.metadata.name);
    const eps: Obj[] = mine.flatMap((e) => e.endpoints ?? []);
    return {
      namespace: s.metadata.namespace,
      name: s.metadata.name,
      type: s.spec?.type ?? "ClusterIP",
      clusterIP: s.spec?.clusterIP ?? null,
      ports: (s.spec?.ports ?? []).map((p: Obj) => ({ name: p.name ?? null, port: p.port, targetPort: String(p.targetPort ?? p.port), nodePort: p.nodePort ?? null, protocol: p.protocol ?? "TCP" })),
      selector: s.spec?.selector ?? {},
      readyEndpoints: eps.filter((e) => e.conditions?.ready !== false).length,
      notReadyEndpoints: eps.filter((e) => e.conditions?.ready === false).length,
      endpointPods: eps.map((e) => e.targetRef?.name).filter(Boolean),
    };
  });

  const ingresses: K8sIngress[] = by("Ingress").map((i) => ({
    namespace: i.metadata.namespace,
    name: i.metadata.name,
    className: i.spec?.ingressClassName ?? null,
    rules: (i.spec?.rules ?? []).map((r: Obj) => ({
      host: r.host ?? "*",
      paths: (r.http?.paths ?? []).map((p: Obj) => ({ path: p.path ?? "/", service: p.backend?.service?.name ?? "", port: String(p.backend?.service?.port?.number ?? p.backend?.service?.port?.name ?? "") })),
    })),
  }));

  return {
    cluster: { up: true, version, nodes: nodes.length },
    nodes,
    namespaces: by("Namespace").map((n) => ({ name: n.metadata.name, phase: n.status?.phase ?? "", labels: n.metadata.labels ?? {} })),
    pods,
    workloads,
    services,
    ingresses,
    pvcs: by("PersistentVolumeClaim").map((c) => ({
      namespace: c.metadata.namespace,
      name: c.metadata.name,
      phase: c.status?.phase ?? "",
      volume: c.spec?.volumeName ?? null,
      capacity: c.status?.capacity?.storage ?? c.spec?.resources?.requests?.storage ?? null,
      storageClass: c.spec?.storageClassName ?? null,
      accessModes: c.spec?.accessModes ?? [],
    })),
    pvs: by("PersistentVolume").map((v) => ({
      name: v.metadata.name,
      phase: v.status?.phase ?? "",
      capacity: v.spec?.capacity?.storage ?? null,
      claim: v.spec?.claimRef ? `${v.spec.claimRef.namespace}/${v.spec.claimRef.name}` : null,
      reclaimPolicy: v.spec?.persistentVolumeReclaimPolicy ?? "",
    })),
    configMaps: by("ConfigMap").map((c) => ({ namespace: c.metadata.namespace, name: c.metadata.name, keys: Object.keys(c.data ?? {}) })),
    // Values are deliberately dropped.
    secrets: by("Secret")
      .filter((s) => s.type !== "helm.sh/release.v1")
      .map((s) => ({ namespace: s.metadata.namespace, name: s.metadata.name, type: s.type, keys: Object.keys(s.data ?? {}) })),
    networkPolicies: by("NetworkPolicy").map((n) => ({ namespace: n.metadata.namespace, name: n.metadata.name, podSelector: n.spec?.podSelector?.matchLabels ?? {}, policyTypes: n.spec?.policyTypes ?? [] })),
    hpas: by("HorizontalPodAutoscaler").map((h) => ({
      namespace: h.metadata.namespace,
      name: h.metadata.name,
      target: `${h.spec?.scaleTargetRef?.kind}/${h.spec?.scaleTargetRef?.name}`,
      min: h.spec?.minReplicas ?? 1,
      max: h.spec?.maxReplicas ?? 0,
      current: h.status?.currentReplicas ?? 0,
      desired: h.status?.desiredReplicas ?? 0,
      metrics: (h.status?.currentMetrics ?? [])
        .map((m: Obj) => (m.resource ? `${m.resource.name} ${m.resource.current?.averageUtilization ?? "?"}%` : m.type))
        .join(", "),
    })),
    serviceAccounts: by("ServiceAccount").map((s) => ({ namespace: s.metadata.namespace, name: s.metadata.name })),
    roleBindings: [...by("RoleBinding"), ...by("ClusterRoleBinding")]
      .filter((b) => !String(b.metadata.name).startsWith("system:"))
      .map((b) => ({
        namespace: b.metadata.namespace ?? null,
        name: b.metadata.name,
        role: `${b.roleRef?.kind}/${b.roleRef?.name}`,
        subjects: (b.subjects ?? []).map((s: Obj) => `${s.kind}:${s.namespace ? s.namespace + "/" : ""}${s.name}`),
      })),
    events: events
      .map((e) => ({
        namespace: e.metadata?.namespace ?? "",
        type: e.type ?? "Normal",
        reason: e.reason ?? "",
        object: `${e.involvedObject?.kind ?? ""}/${e.involvedObject?.name ?? ""}`,
        message: String(e.message ?? "").slice(0, 400),
        count: e.count ?? e.series?.count ?? 1,
        lastSeen: e.lastTimestamp ?? e.eventTime ?? e.metadata?.creationTimestamp ?? null,
      }))
      .sort((a, b) => String(b.lastSeen ?? "").localeCompare(String(a.lastSeen ?? "")))
      .slice(0, 80),
    capturedAt: new Date().toISOString(),
  };
}

const EMPTY = (error: string): K8sResources => ({
  cluster: { up: false, version: null, error, nodes: 0 },
  nodes: [], namespaces: [], pods: [], workloads: [], services: [], ingresses: [], pvcs: [], pvs: [], configMaps: [], secrets: [],
  networkPolicies: [], hpas: [], serviceAccounts: [], roleBindings: [], events: [], capturedAt: new Date().toISOString(),
});

export async function inspectK8sResources(exec: Exec): Promise<K8sResources> {
  const [list, ev, ver] = await Promise.all([
    exec(["kubectl", "get", KINDS, "-A", "-o", "json", "--request-timeout=15s"], { timeoutMs: 25_000 }),
    exec(["kubectl", "get", "events", "-A", "-o", "json", "--request-timeout=10s"], { timeoutMs: 15_000 }),
    exec(["kubectl", "version", "-o", "json", "--request-timeout=5s"], { timeoutMs: 10_000 }),
  ]);
  if (list.exitCode !== 0) return EMPTY(list.stderr.trim().split("\n").slice(-2).join(" ").slice(0, 300) || "The cluster's API server is not answering");
  let parsed: Obj;
  try {
    parsed = JSON.parse(list.stdout);
  } catch {
    return EMPTY("Could not read cluster state");
  }
  let events: Obj[] = [];
  try {
    events = ev.exitCode === 0 ? JSON.parse(ev.stdout).items ?? [] : [];
  } catch {
    /* events are optional */
  }
  let version: string | null = null;
  try {
    version = ver.exitCode === 0 ? JSON.parse(ver.stdout).serverVersion?.gitVersion ?? null : null;
  } catch {
    /* optional */
  }
  return normalizeK8s(parsed, events, version);
}

// ── Details (logs, describe, YAML, metrics) ──
const NAME = /^[a-z0-9]([-a-z0-9.]{0,251}[a-z0-9])?$/;
const KIND = /^[a-zA-Z][a-zA-Z0-9.]{0,62}$/;

/** "ns/name" → [ns, name]; "kind/ns/name" for describe and yaml. */
function splitId(id: string, parts: 2 | 3) {
  const s = id.split("/");
  if (s.length !== parts) throw new Error("Invalid resource id");
  if (parts === 3 && !KIND.test(s[0])) throw new Error("Invalid kind");
  for (const x of s.slice(parts === 3 ? 1 : 0)) if (x !== "_" && !NAME.test(x)) throw new Error("Invalid resource id");
  return s;
}

/** Replaces values under top-level data/stringData and the last-applied annotation (which embeds them). */
export function redactSecretYaml(yaml: string): string {
  let inData = false;
  let skipAnnotation = false;
  return yaml
    .split("\n")
    .map((line) => {
      if (/^\S/.test(line)) {
        inData = /^(data|stringData):\s*$/.test(line);
        skipAnnotation = false;
        return line;
      }
      if (skipAnnotation) {
        if (/^\s{6,}/.test(line)) return null;
        skipAnnotation = false;
      }
      const ann = /^(\s+kubectl\.kubernetes\.io\/last-applied-configuration:)/.exec(line);
      if (ann) {
        skipAnnotation = true;
        return `${ann[1]} <redacted>`;
      }
      if (inData) {
        const m = /^(\s+[^\s:]+:)/.exec(line);
        return m ? `${m[1]} <redacted>` : line;
      }
      return line;
    })
    .filter((l) => l !== null)
    .join("\n");
}

export async function k8sDetail(exec: Exec, kind: string, id: string, opts: Record<string, string>) {
  if (kind === "pod-logs") {
    const [ns, name] = splitId(id, 2);
    const tail = Math.min(2000, Math.max(10, Number(opts.tail) || 300));
    const args = ["kubectl", "logs", "-n", ns, name, `--tail=${tail}`, "--timestamps"];
    if (opts.container) {
      if (!NAME.test(opts.container)) throw new Error("Invalid container");
      args.push("-c", opts.container);
    } else args.push("--all-containers=true");
    if (opts.previous === "true") args.push("--previous");
    const r = await exec(args, { timeoutMs: 15_000 });
    return { command: args.join(" "), output: (r.stdout || r.stderr).slice(-200_000), exitCode: r.exitCode };
  }
  if (kind === "describe" || kind === "yaml") {
    const [k, ns, name] = splitId(id, 3);
    const args = kind === "describe" ? ["kubectl", "describe", k, name] : ["kubectl", "get", k, name, "-o", "yaml"];
    if (ns !== "_") args.push("-n", ns);
    const r = await exec(args, { timeoutMs: 15_000 });
    let output = (r.stdout || r.stderr).slice(0, 200_000);
    // Never display secret values in the UI.
    if (kind === "yaml" && /^secrets?$/i.test(k)) output = redactSecretYaml(output);
    return { command: args.join(" "), output, exitCode: r.exitCode };
  }
  if (kind === "top") {
    if (id !== "nodes" && id !== "pods") throw new Error("Invalid metrics target");
    const args = id === "nodes" ? ["kubectl", "top", "nodes"] : ["kubectl", "top", "pods", "-A"];
    const r = await exec(args, { timeoutMs: 15_000 });
    return { command: args.join(" "), output: r.stdout || r.stderr, exitCode: r.exitCode };
  }
  throw new Error(`Unknown resource detail: ${kind}`);
}

// ── Explicit actions from the UI (each maps to one visible kubectl command) ──
export type K8sAction =
  | { type: "deployment.scale"; namespace: string; name: string; replicas: number }
  | { type: "deployment.restart"; namespace: string; name: string }
  | { type: "deployment.undo"; namespace: string; name: string }
  | { type: "pod.delete"; namespace: string; name: string }
  | { type: "node.cordon"; name: string }
  | { type: "node.uncordon"; name: string }
  | { type: "node.drain"; name: string };

export function k8sActionToArgv(a: K8sAction): string[] {
  const n = (v: unknown) => {
    if (typeof v !== "string" || !NAME.test(v)) throw new Error("Invalid name");
    return v;
  };
  switch (a?.type) {
    case "deployment.scale": {
      const r = Number(a.replicas);
      if (!Number.isInteger(r) || r < 0 || r > 20) throw new Error("Replicas must be between 0 and 20");
      return ["kubectl", "scale", "deployment", n(a.name), "-n", n(a.namespace), `--replicas=${r}`];
    }
    case "deployment.restart":
      return ["kubectl", "rollout", "restart", "deployment", n(a.name), "-n", n(a.namespace)];
    case "deployment.undo":
      return ["kubectl", "rollout", "undo", "deployment", n(a.name), "-n", n(a.namespace)];
    case "pod.delete":
      return ["kubectl", "delete", "pod", n(a.name), "-n", n(a.namespace), "--wait=false"];
    case "node.cordon":
      return ["kubectl", "cordon", n(a.name)];
    case "node.uncordon":
      return ["kubectl", "uncordon", n(a.name)];
    case "node.drain":
      return ["kubectl", "drain", n(a.name), "--ignore-daemonsets", "--delete-emptydir-data", "--timeout=90s"];
    default:
      throw new Error("Unknown action");
  }
}

export async function runK8sAction(exec: Exec, a: K8sAction) {
  const argv = k8sActionToArgv(a);
  const r = await exec(argv, { timeoutMs: 120_000 });
  return { command: argv.join(" "), exitCode: r.exitCode, output: (r.stdout + r.stderr).trim().slice(0, 4000) };
}
