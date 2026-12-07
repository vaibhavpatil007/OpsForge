import type { K8sRuleType } from "@dockerlab/curriculum";
import type { RuleResult, RuleSpec } from "../types";
import { normalizeRef, type Exec } from "../docker/validators";

/**
 * Kubernetes validation rules. Every check reads the live cluster of the
 * learner's lab through kubectl/helm inside the lab environment – the commands
 * the learner typed are never looked at.
 */

type Check = { passed: boolean; observed?: string };

/* eslint-disable @typescript-eslint/no-explicit-any */
type Obj = any;

export interface K8sCtx {
  exec: Exec;
  sh(script: string, env?: Record<string, string>, timeoutMs?: number): ReturnType<Exec>;
  kubectl(args: string[], timeoutMs?: number): ReturnType<Exec>;
  get(kind: string, name: string, namespace?: string): Promise<Obj | null>;
  list(kind: string, namespace?: string, selector?: string): Promise<Obj[]>;
}

// ── parameter helpers (rule params are authored content, but are still validated
//    because they end up as argv entries) ──
const NAME = /^[a-z0-9]([-a-z0-9.]{0,251}[a-z0-9])?$/;
const KIND = /^[a-zA-Z][a-zA-Z0-9.]{0,62}$/;
const SELECTOR = /^[a-zA-Z0-9_.\/=,!() -]{1,300}$/;
const LABEL_KEY = /^([a-z0-9.-]{1,253}\/)?[a-zA-Z0-9]([-a-zA-Z0-9_.]{0,61}[a-zA-Z0-9])?$/;
const LABEL_VALUE = /^([a-zA-Z0-9]([-a-zA-Z0-9_.]{0,61}[a-zA-Z0-9])?)?$/;

const p = {
  str(params: Record<string, unknown>, key: string, re?: RegExp): string {
    const v = params[key];
    if (typeof v !== "string" || !v) throw new Error(`rule parameter "${key}" missing`);
    if (re && !re.test(v)) throw new Error(`rule parameter "${key}" is invalid`);
    return v;
  },
  optStr(params: Record<string, unknown>, key: string, re?: RegExp): string | undefined {
    const v = params[key];
    if (v === undefined || v === null || v === "") return undefined;
    return p.str(params, key, re);
  },
  num(params: Record<string, unknown>, key: string, dflt?: number): number {
    const raw = params[key];
    if (raw === undefined && dflt !== undefined) return dflt;
    const v = Number(raw);
    if (!Number.isFinite(v)) throw new Error(`rule parameter "${key}" missing`);
    return v;
  },
  ns(params: Record<string, unknown>): string {
    return p.optStr(params, "namespace", NAME) ?? "default";
  },
  name(params: Record<string, unknown>, key = "name"): string {
    return p.str(params, key, NAME);
  },
  kind(params: Record<string, unknown>): string {
    return p.str(params, "kind", KIND).toLowerCase();
  },
  selector(params: Record<string, unknown>): string {
    return p.str(params, "selector", SELECTOR);
  },
};

/**
 * Reads a value from a Kubernetes object with a small path language:
 *   spec.replicas
 *   spec.template.spec.containers[0].image
 *   spec.template.spec.containers[name=app].resources.limits.memory
 *   metadata.labels["app.kubernetes.io/name"]
 */
export function getPath(obj: unknown, path: string): unknown {
  const tokens: (string | number | { key: string; value: string })[] = [];
  const re = /([^.[\]]+)|\[(\d+)\]|\["([^"]+)"\]|\[([^=\]]+)=([^\]]*)\]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(path))) {
    if (m[1] !== undefined) tokens.push(m[1]);
    else if (m[2] !== undefined) tokens.push(Number(m[2]));
    else if (m[3] !== undefined) tokens.push(m[3]);
    else tokens.push({ key: m[4], value: m[5] });
  }
  let cur: unknown = obj;
  for (const t of tokens) {
    if (cur === null || cur === undefined) return undefined;
    if (typeof t === "object") {
      if (!Array.isArray(cur)) return undefined;
      cur = cur.find((x) => x && String((x as Record<string, unknown>)[t.key]) === t.value);
    } else if (typeof t === "number") {
      cur = Array.isArray(cur) ? cur[t] : undefined;
    } else {
      cur = (cur as Record<string, unknown>)[t];
    }
  }
  return cur;
}

/** Kubernetes quantities → numbers (CPU in cores, memory in bytes). */
export function parseQuantity(q: unknown): number | null {
  if (typeof q === "number") return q;
  if (typeof q !== "string") return null;
  const m = /^([0-9.]+)([a-zA-Z]*)$/.exec(q.trim());
  if (!m) return null;
  const n = Number(m[1]);
  const mult: Record<string, number> = {
    "": 1, m: 1e-3, k: 1e3, K: 1e3, M: 1e6, G: 1e9, T: 1e12,
    Ki: 1024, Mi: 1024 ** 2, Gi: 1024 ** 3, Ti: 1024 ** 4,
  };
  return m[2] in mult ? n * mult[m[2]] : null;
}

const show = (v: unknown) => (v === undefined ? "not set" : typeof v === "string" ? `"${v}"` : JSON.stringify(v));

/** Compares an observed field with the expected one using the rule's operator. */
export function compare(actual: unknown, op: string, expected: unknown): boolean {
  switch (op) {
    case "exists":
      return actual !== undefined && actual !== null;
    case "absent":
      return actual === undefined || actual === null;
    case "equals":
      if (typeof expected === "number" || typeof expected === "boolean") return actual === expected || String(actual) === String(expected);
      return String(actual) === String(expected);
    case "contains":
      return actual !== undefined && (Array.isArray(actual) ? actual.map(String).includes(String(expected)) : String(typeof actual === "object" ? JSON.stringify(actual) : actual).includes(String(expected)));
    case "matches":
      return actual !== undefined && new RegExp(String(expected)).test(String(actual));
    case "json":
      return JSON.stringify(actual ?? null) === JSON.stringify(expected ?? null);
    case "gte":
    case "lte": {
      const a = typeof actual === "number" ? actual : parseQuantity(actual);
      const e = typeof expected === "number" ? expected : parseQuantity(expected);
      if (a === null || e === null) return false;
      return op === "gte" ? a >= e : a <= e;
    }
    case "quantity": {
      const a = parseQuantity(actual);
      const e = parseQuantity(expected);
      return a !== null && e !== null && Math.abs(a - e) < 1e-9 * Math.max(1, Math.abs(e));
    }
    default:
      throw new Error(`unknown operator ${op}`);
  }
}

const podReady = (pod: Obj) => (pod.status?.conditions ?? []).some((c: Obj) => c.type === "Ready" && c.status === "True");
const podActive = (pod: Obj) => !pod.metadata?.deletionTimestamp;
const podLabel = (pod: Obj) => `${pod.metadata?.name}(${pod.status?.phase}${waitingReason(pod) ? `, ${waitingReason(pod)}` : ""})`;
export function waitingReason(pod: Obj): string | null {
  for (const cs of [...(pod.status?.initContainerStatuses ?? []), ...(pod.status?.containerStatuses ?? [])]) {
    const r = cs.state?.waiting?.reason ?? (cs.state?.terminated && cs.state.terminated.exitCode !== 0 ? cs.state.terminated.reason : null);
    if (r) return r;
  }
  const unsched = (pod.status?.conditions ?? []).find((c: Obj) => c.type === "PodScheduled" && c.status === "False");
  return unsched ? unsched.reason ?? "Unschedulable" : null;
}

function labelsArg(labels: unknown): string {
  if (labels === undefined || labels === null) return "";
  if (typeof labels !== "object") throw new Error("rule parameter \"labels\" must be an object");
  return Object.entries(labels as Record<string, unknown>)
    .map(([k, v]) => {
      if (!LABEL_KEY.test(k) || !LABEL_VALUE.test(String(v))) throw new Error(`invalid probe label ${k}`);
      return `${k}=${v}`;
    })
    .join(",");
}

export interface ProbeResult {
  status: number | null;
  body: string;
  error: string | null;
}

/** Parses the output of the probe pod (busybox wget -S). */
export function parseProbeOutput(out: string): ProbeResult {
  const exit = /__EXIT:(\d+)/.exec(out);
  const statuses = [...out.matchAll(/HTTP\/[0-9.]+ (\d{3})/g)].map((m) => Number(m[1]));
  const status = statuses.length ? statuses[statuses.length - 1] : null;
  const body = out.replace(/__EXIT:\d+\s*$/, "");
  let error: string | null = null;
  if (exit && exit[1] !== "0") {
    const line = out.split("\n").find((l) => /wget:|bad address|timed out|refused|unreachable/i.test(l));
    error = (line ?? `wget exited with ${exit[1]}`).trim().slice(0, 200);
  }
  return { status, body, error };
}

const PROBE_SCRIPT = `
set -u
P="opsforge-probe-$(head -c4 /dev/urandom | od -An -tx1 | tr -d ' \\n')"
kubectl run "$P" -n "$NS" --image=busybox:1.37 --restart=Never --labels="$LABELS" --overrides="$(echo "$OVR" | sed "s/__NAME__/$P/")" >/dev/null 2>/tmp/probe.err || { cat /tmp/probe.err; echo "__EXIT:99"; exit 0; }
for i in $(seq 1 40); do
  phase=$(kubectl get pod "$P" -n "$NS" -o jsonpath='{.status.phase}' 2>/dev/null)
  case "$phase" in Succeeded|Failed) break ;; esac
  sleep 1
done
kubectl logs "$P" -n "$NS" 2>&1 | tail -c 20000
case "$phase" in Succeeded|Failed) ;; *) echo "probe pod did not finish (phase: \${phase:-unknown})"; echo "__EXIT:98" ;; esac
kubectl delete pod "$P" -n "$NS" --now --wait=false >/dev/null 2>&1
`;

/**
 * Sends an HTTP request from a short-lived pod inside the cluster, so the check
 * sees exactly what workloads see (DNS, Services, NetworkPolicies). The pod is
 * compliant with the "restricted" Pod Security Standard and carries the given
 * labels, which lets network policy checks probe "as" a specific client.
 */
export async function probe(ctx: K8sCtx, namespace: string, url: string, labels: unknown): Promise<ProbeResult> {
  if (!/^https?:\/\/[a-zA-Z0-9.:\-/_?=&%]+$/.test(url)) throw new Error("invalid probe url");
  const lbl = ["opsforge.io/probe=true", labelsArg(labels)].filter(Boolean).join(",");
  const overrides = {
    spec: {
      terminationGracePeriodSeconds: 0,
      securityContext: { runAsNonRoot: true, runAsUser: 65534, seccompProfile: { type: "RuntimeDefault" } },
      containers: [
        {
          name: "__NAME__",
          image: "busybox:1.37",
          command: ["sh", "-c", 'wget -S -O - -T 4 "$URL" 2>&1; echo "__EXIT:$?"'],
          env: [{ name: "URL", value: url }],
          securityContext: { allowPrivilegeEscalation: false, capabilities: { drop: ["ALL"] } },
          resources: { requests: { cpu: "10m", memory: "16Mi" }, limits: { cpu: "100m", memory: "32Mi" } },
        },
      ],
    },
  };
  const r = await ctx.sh(PROBE_SCRIPT, { NS: namespace, LABELS: lbl, OVR: JSON.stringify(overrides) }, 70_000);
  return parseProbeOutput(r.stdout + r.stderr);
}

type Validator = (params: Record<string, unknown>, ctx: K8sCtx) => Promise<Check>;

const where = (kind: string, name: string, ns?: string) => `${kind} "${name}"${ns ? ` in namespace ${ns}` : ""}`;

export const validators: Record<K8sRuleType, Validator> = {
  async k8s_resource_exists(params, ctx) {
    const kind = p.kind(params);
    const name = p.name(params);
    const ns = p.ns(params);
    const o = await ctx.get(kind, name, ns);
    return { passed: !!o, observed: `${where(kind, name, ns)} not found` };
  },

  async k8s_resource_absent(params, ctx) {
    const kind = p.kind(params);
    const name = p.name(params);
    const ns = p.ns(params);
    const o = await ctx.get(kind, name, ns);
    return { passed: !o || !!o.metadata?.deletionTimestamp, observed: `${where(kind, name, ns)} still exists` };
  },

  async k8s_field(params, ctx) {
    const kind = p.kind(params);
    const name = p.name(params);
    const ns = p.ns(params);
    const path = p.str(params, "path");
    const op = typeof params.op === "string" ? params.op : "equals";
    const o = await ctx.get(kind, name, ns);
    if (!o) return { passed: false, observed: `${where(kind, name, ns)} not found` };
    const actual = getPath(o, path);
    return { passed: compare(actual, op, params.value), observed: `${path} is ${show(actual)}` };
  },

  async k8s_resource_count(params, ctx) {
    const kind = p.kind(params);
    const ns = p.optStr(params, "namespace", NAME);
    const selector = p.optStr(params, "selector", SELECTOR);
    const items = (await ctx.list(kind, ns ?? "default", selector)).filter((i) => !i.metadata?.deletionTimestamp);
    const min = p.num(params, "min", 0);
    const max = params.max === undefined ? Infinity : p.num(params, "max");
    return { passed: items.length >= min && items.length <= max, observed: `found ${items.length} ${kind}${selector ? ` matching ${selector}` : ""}` };
  },

  async k8s_pods_running(params, ctx) {
    const ns = p.ns(params);
    const selector = p.selector(params);
    const min = p.num(params, "min", 1);
    const exact = params.exact === true;
    const pods = (await ctx.list("pods", ns, selector)).filter(podActive);
    const ok = pods.filter((x) => x.status?.phase === "Running" && podReady(x));
    const passed = exact ? ok.length === min && pods.length === min : ok.length >= min;
    return {
      passed,
      observed: pods.length ? `${ok.length}/${pods.length} pods running and ready: ${pods.slice(0, 6).map(podLabel).join(", ")}` : `no pods match ${selector} in ${ns}`,
    };
  },

  async k8s_deployment_ready(params, ctx) {
    const name = p.name(params);
    const ns = p.ns(params);
    const d = await ctx.get("deployment", name, ns);
    if (!d) return { passed: false, observed: `${where("deployment", name, ns)} not found` };
    const want = params.replicas === undefined ? d.spec?.replicas ?? 1 : p.num(params, "replicas");
    const st = d.status ?? {};
    const passed =
      (d.spec?.replicas ?? 1) === want &&
      (st.observedGeneration ?? 0) >= (d.metadata?.generation ?? 0) &&
      (st.updatedReplicas ?? 0) === want &&
      (st.readyReplicas ?? 0) === want &&
      (st.availableReplicas ?? 0) === want &&
      (st.replicas ?? 0) === want;
    return { passed, observed: `desired ${d.spec?.replicas ?? 1}, updated ${st.updatedReplicas ?? 0}, ready ${st.readyReplicas ?? 0}, available ${st.availableReplicas ?? 0}${want !== (d.spec?.replicas ?? 1) ? ` (expected ${want} replicas)` : ""}` };
  },

  async k8s_workload_ready(params, ctx) {
    const kind = p.kind(params);
    const name = p.name(params);
    const ns = p.ns(params);
    const o = await ctx.get(kind, name, ns);
    if (!o) return { passed: false, observed: `${where(kind, name, ns)} not found` };
    const st = o.status ?? {};
    if (kind.startsWith("statefulset") || kind === "sts") {
      const want = o.spec?.replicas ?? 1;
      return { passed: (st.readyReplicas ?? 0) === want && (st.updatedReplicas ?? want) === want, observed: `${st.readyReplicas ?? 0}/${want} ready` };
    }
    if (kind.startsWith("daemonset") || kind === "ds") {
      const want = st.desiredNumberScheduled ?? 0;
      return { passed: want > 0 && st.numberReady === want && (st.updatedNumberScheduled ?? want) === want, observed: `${st.numberReady ?? 0}/${want} ready` };
    }
    throw new Error(`k8s_workload_ready does not support ${kind}`);
  },

  async k8s_container_image(params, ctx) {
    const kind = (p.optStr(params, "kind", KIND) ?? "deployment").toLowerCase();
    const name = p.name(params);
    const ns = p.ns(params);
    const expected = p.str(params, "image");
    const o = await ctx.get(kind, name, ns);
    if (!o) return { passed: false, observed: `${where(kind, name, ns)} not found` };
    const spec = kind === "pod" || kind === "pods" ? o.spec : o.spec?.template?.spec ?? o.spec?.jobTemplate?.spec?.template?.spec;
    const containers: Obj[] = spec?.containers ?? [];
    const container = typeof params.container === "string" ? containers.find((c) => c.name === params.container) : containers[0];
    if (!container) return { passed: false, observed: `container ${params.container ?? ""} not found` };
    return { passed: normalizeRef(container.image) === normalizeRef(expected), observed: `image is ${container.image}` };
  },

  async k8s_service_endpoints(params, ctx) {
    const name = p.name(params);
    const ns = p.ns(params);
    const min = p.num(params, "min", 1);
    const svc = await ctx.get("service", name, ns);
    if (!svc) return { passed: false, observed: `${where("service", name, ns)} not found` };
    const slices = await ctx.list("endpointslices.discovery.k8s.io", ns, `kubernetes.io/service-name=${name}`);
    const ready = slices.flatMap((s) => s.endpoints ?? []).filter((e: Obj) => e.conditions?.ready !== false).length;
    return { passed: ready >= min, observed: ready ? `${ready} ready endpoint(s)` : `no ready endpoints – selector ${JSON.stringify(svc.spec?.selector ?? {})} matches no ready pods` };
  },

  async k8s_http_ok(params, ctx) {
    const ns = p.ns(params);
    const url = p.str(params, "url");
    const r = await probe(ctx, ns, url, params.labels);
    const want = params.status === undefined ? null : p.num(params, "status");
    if (r.status === null) return { passed: false, observed: `no HTTP response from ${url}${r.error ? `: ${r.error}` : ""}` };
    if (want !== null ? r.status !== want : r.status >= 400) return { passed: false, observed: `${url} answered HTTP ${r.status}` };
    if (typeof params.contains === "string" && !r.body.includes(params.contains)) return { passed: false, observed: `HTTP ${r.status}, but the response does not contain the expected text` };
    return { passed: true };
  },

  async k8s_connection_blocked(params, ctx) {
    const ns = p.ns(params);
    const url = p.str(params, "url");
    const r = await probe(ctx, ns, url, params.labels);
    return { passed: r.status === null, observed: r.status === null ? undefined : `${url} is reachable (HTTP ${r.status}) – it should be blocked` };
  },

  async k8s_pvc_bound(params, ctx) {
    const name = p.name(params);
    const ns = p.ns(params);
    const pvc = await ctx.get("pvc", name, ns);
    if (!pvc) return { passed: false, observed: `${where("pvc", name, ns)} not found` };
    if (pvc.status?.phase !== "Bound") return { passed: false, observed: `status is ${pvc.status?.phase ?? "unknown"}` };
    if (typeof params.minSize === "string") {
      const cap = parseQuantity(pvc.status?.capacity?.storage);
      const min = parseQuantity(params.minSize);
      if (cap === null || min === null || cap < min) return { passed: false, observed: `capacity is ${pvc.status?.capacity?.storage}` };
    }
    return { passed: true };
  },

  async k8s_configmap_key(params, ctx) {
    const name = p.name(params);
    const ns = p.ns(params);
    const key = p.str(params, "key");
    const cm = await ctx.get("configmap", name, ns);
    if (!cm) return { passed: false, observed: `${where("configmap", name, ns)} not found` };
    const v = cm.data?.[key];
    if (v === undefined) return { passed: false, observed: `key "${key}" not present (keys: ${Object.keys(cm.data ?? {}).join(", ") || "none"})` };
    if (typeof params.equals === "string" && v.trim() !== params.equals) return { passed: false, observed: `${key} = ${show(v.slice(0, 80))}` };
    if (typeof params.contains === "string" && !v.includes(params.contains)) return { passed: false, observed: `${key} does not contain the expected text` };
    return { passed: true };
  },

  async k8s_secret_key(params, ctx) {
    const name = p.name(params);
    const ns = p.ns(params);
    const key = p.str(params, "key");
    const s = await ctx.get("secret", name, ns);
    if (!s) return { passed: false, observed: `${where("secret", name, ns)} not found` };
    if (typeof params.type === "string" && s.type !== params.type) return { passed: false, observed: `type is ${s.type}` };
    const raw = s.data?.[key];
    if (raw === undefined) return { passed: false, observed: `key "${key}" not present (keys: ${Object.keys(s.data ?? {}).join(", ") || "none"})` };
    const v = Buffer.from(raw, "base64").toString("utf8");
    // Never echo secret values back – only say whether they match.
    if (typeof params.equals === "string" && v.trim() !== params.equals) return { passed: false, observed: `${key} has a different value` };
    if (typeof params.contains === "string" && !v.includes(params.contains)) return { passed: false, observed: `${key} does not contain the expected value` };
    return { passed: true };
  },

  async k8s_rbac_can_i(params, ctx) {
    const as = p.str(params, "as", /^[a-zA-Z0-9:._@-]{1,200}$/);
    const verb = p.str(params, "verb", /^[a-z*]{1,20}$/);
    const resource = p.str(params, "resource", /^[a-z0-9.*\/-]{1,100}$/);
    const ns = p.ns(params);
    const expect = params.expect !== false;
    const r = await ctx.kubectl(["auth", "can-i", verb, resource, "--as", as, "-n", ns]);
    const yes = r.stdout.trim().startsWith("yes");
    return { passed: yes === expect, observed: `${as} ${yes ? "CAN" : "cannot"} ${verb} ${resource} in ${ns}` };
  },

  async k8s_node_tainted(params, ctx) {
    const node = p.name(params, "node");
    const key = p.str(params, "key", LABEL_KEY);
    const n = await ctx.get("node", node);
    if (!n) return { passed: false, observed: `node ${node} not found` };
    const taints: Obj[] = n.spec?.taints ?? [];
    const t = taints.find((x) => x.key === key && (params.effect === undefined || x.effect === params.effect) && (params.value === undefined || x.value === params.value));
    const expect = params.expect !== false;
    return { passed: !!t === expect, observed: `taints: ${taints.map((x) => `${x.key}${x.value ? "=" + x.value : ""}:${x.effect}`).join(", ") || "none"}` };
  },

  async k8s_node_schedulable(params, ctx) {
    const node = p.name(params, "node");
    const n = await ctx.get("node", node);
    if (!n) return { passed: false, observed: `node ${node} not found` };
    const schedulable = !n.spec?.unschedulable;
    const expect = params.expect !== false;
    return { passed: schedulable === expect, observed: schedulable ? "node is schedulable" : "node is cordoned (SchedulingDisabled)" };
  },

  async k8s_pods_spread(params, ctx) {
    const ns = p.ns(params);
    const selector = p.selector(params);
    const minNodes = p.num(params, "minNodes", 2);
    const pods = (await ctx.list("pods", ns, selector)).filter((x) => podActive(x) && x.status?.phase === "Running");
    const nodes = new Set(pods.map((x) => x.spec?.nodeName).filter(Boolean));
    return { passed: nodes.size >= minNodes, observed: `${pods.length} running pods on ${nodes.size} node(s): ${[...nodes].join(", ") || "none"}` };
  },

  async k8s_pods_on_node(params, ctx) {
    const ns = p.ns(params);
    const selector = p.selector(params);
    const pods = (await ctx.list("pods", ns, selector)).filter((x) => podActive(x) && x.status?.phase === "Running");
    if (!pods.length) return { passed: false, observed: `no running pods match ${selector}` };
    let allowed: Set<string>;
    if (typeof params.node === "string") allowed = new Set([p.name(params, "node")]);
    else {
      const key = p.str(params, "nodeLabelKey", LABEL_KEY);
      const value = p.str(params, "nodeLabelValue", LABEL_VALUE);
      allowed = new Set((await ctx.list("nodes", undefined, `${key}=${value}`)).map((n) => n.metadata.name));
    }
    const off = pods.filter((x) => !allowed.has(x.spec?.nodeName));
    const expect = params.expect !== false;
    return { passed: expect ? off.length === 0 : off.length === pods.length, observed: `pods on: ${pods.map((x) => `${x.metadata.name}→${x.spec?.nodeName}`).join(", ")}` };
  },

  async k8s_job_succeeded(params, ctx) {
    const name = p.name(params);
    const ns = p.ns(params);
    const job = await ctx.get("job", name, ns);
    if (!job) return { passed: false, observed: `${where("job", name, ns)} not found` };
    const min = p.num(params, "minSucceeded", 1);
    return { passed: (job.status?.succeeded ?? 0) >= min, observed: `succeeded ${job.status?.succeeded ?? 0}, failed ${job.status?.failed ?? 0}, active ${job.status?.active ?? 0}` };
  },

  async k8s_rollout_revision_min(params, ctx) {
    const name = p.name(params);
    const ns = p.ns(params);
    const d = await ctx.get("deployment", name, ns);
    if (!d) return { passed: false, observed: `${where("deployment", name, ns)} not found` };
    const rev = Number(d.metadata?.annotations?.["deployment.kubernetes.io/revision"] ?? 0);
    return { passed: rev >= p.num(params, "min"), observed: `current revision is ${rev}` };
  },

  async k8s_helm_release(params, ctx) {
    const name = p.name(params);
    const ns = p.ns(params);
    const r = await ctx.exec(["helm", "list", "-a", "-n", ns, "-o", "json"], { timeoutMs: 20_000 });
    if (r.exitCode !== 0) return { passed: false, observed: `helm list failed: ${r.stderr.slice(0, 200)}` };
    let releases: Obj[] = [];
    try {
      releases = JSON.parse(r.stdout || "[]");
    } catch {
      return { passed: false, observed: "could not read helm releases" };
    }
    const rel = releases.find((x) => x.name === name);
    if (!rel) return { passed: false, observed: `release ${name} not found in ${ns}${releases.length ? ` (found: ${releases.map((x) => x.name).join(", ")})` : ""}` };
    const status = typeof params.status === "string" ? params.status : "deployed";
    if (rel.status !== status) return { passed: false, observed: `release status is ${rel.status}` };
    if (typeof params.chart === "string" && !String(rel.chart).startsWith(params.chart)) return { passed: false, observed: `chart is ${rel.chart}` };
    if (params.minRevision !== undefined && Number(rel.revision) < p.num(params, "minRevision")) return { passed: false, observed: `revision is ${rel.revision}` };
    return { passed: true };
  },

  async k8s_pod_exec(params, ctx) {
    const ns = p.ns(params);
    const selector = p.selector(params);
    const command = params.command;
    if (!Array.isArray(command) || !command.length || !command.every((c) => typeof c === "string")) throw new Error('rule parameter "command" must be a string array');
    const pods = (await ctx.list("pods", ns, selector)).filter((x) => podActive(x) && x.status?.phase === "Running");
    if (!pods.length) return { passed: false, observed: `no running pod matches ${selector} in ${ns}` };
    const args = ["exec", "-n", ns, pods[0].metadata.name];
    if (typeof params.container === "string") args.push("-c", p.str(params, "container", NAME));
    const r = await ctx.kubectl([...args, "--", ...(command as string[])], 20_000);
    const wantExit = p.num(params, "exitCode", 0);
    if (r.exitCode !== wantExit) return { passed: false, observed: `command exited with ${r.exitCode}${r.stderr ? `: ${r.stderr.trim().slice(0, 160)}` : ""}` };
    if (typeof params.contains === "string" && !r.stdout.includes(params.contains)) return { passed: false, observed: `output: ${r.stdout.trim().slice(0, 160) || "(empty)"}` };
    return { passed: true };
  },

  async k8s_restarts_max(params, ctx) {
    const ns = p.ns(params);
    const selector = p.selector(params);
    const max = p.num(params, "max", 0);
    const pods = (await ctx.list("pods", ns, selector)).filter(podActive);
    if (!pods.length) return { passed: false, observed: `no pods match ${selector}` };
    const worst = pods
      .map((x) => ({ name: x.metadata.name, restarts: (x.status?.containerStatuses ?? []).reduce((s: number, c: Obj) => s + (c.restartCount ?? 0), 0) }))
      .sort((a, b) => b.restarts - a.restarts)[0];
    return { passed: worst.restarts <= max, observed: `${worst.name} restarted ${worst.restarts} time(s)` };
  },

  async command_succeeds(params, ctx) {
    const timeout = typeof params.timeoutSec === "number" ? params.timeoutSec * 1000 : 30_000;
    const r = await ctx.sh(p.str(params, "command"), {}, timeout);
    return { passed: r.exitCode === 0, observed: r.timedOut ? "check timed out" : (r.stdout + r.stderr).trim().split("\n").slice(-1)[0]?.slice(0, 160) || undefined };
  },

  async file_exists(params, ctx) {
    const path = p.str(params, "path");
    const r = await ctx.exec(["test", "-e", path]);
    return { passed: r.exitCode === 0, observed: `${path} does not exist` };
  },

  async file_contains(params, ctx) {
    const path = p.str(params, "path");
    const r = await ctx.exec(["cat", path]);
    if (r.exitCode !== 0) return { passed: false, observed: `${path} does not exist` };
    const flags = typeof params.flags === "string" ? params.flags : "";
    return { passed: new RegExp(p.str(params, "pattern"), flags).test(r.stdout), observed: "expected content not found" };
  },
};

/** Runs all rules of one validation pass; `kubectl get` results are shared between rules. */
export async function validateK8sRules(exec: Exec, rules: RuleSpec[]): Promise<RuleResult[]> {
  const cache = new Map<string, Promise<Obj>>();
  const kubectl = (args: string[], timeoutMs = 20_000) => exec(["kubectl", ...args], { timeoutMs });
  const cached = (key: string, args: string[]) => {
    if (!cache.has(key)) {
      cache.set(
        key,
        kubectl(args).then((r) => {
          if (r.exitCode !== 0) {
            if (/NotFound|not found/i.test(r.stderr)) return null;
            throw new Error(r.stderr.trim().slice(0, 300) || "kubectl failed");
          }
          return JSON.parse(r.stdout);
        }),
      );
    }
    return cache.get(key)!;
  };
  const ctx: K8sCtx = {
    exec,
    kubectl,
    sh: (script, env, timeoutMs) => exec(["bash", "-c", script], { timeoutMs: timeoutMs ?? 30_000, env }),
    get: (kind, name, ns) => cached(`get|${kind}|${name}|${ns ?? ""}`, ["get", kind, name, ...(ns ? ["-n", ns] : []), "-o", "json"]),
    list: async (kind, ns, selector) => {
      const o = await cached(`list|${kind}|${ns ?? ""}|${selector ?? ""}`, ["get", kind, ...(ns ? ["-n", ns] : []), ...(selector ? ["-l", selector] : []), "-o", "json"]);
      return (o?.items as Obj[]) ?? [];
    },
  };

  // If the API server is down, say so once instead of failing every rule cryptically.
  const api = await kubectl(["get", "--raw", "/readyz"], 10_000);
  const apiDown = api.exitCode !== 0;

  const results: RuleResult[] = [];
  for (const rule of rules) {
    const v = validators[rule.type as K8sRuleType];
    if (!v) {
      results.push({ ruleId: rule.id, passed: false, error: `Unknown rule type ${rule.type}` });
      continue;
    }
    if (apiDown && !["file_exists", "file_contains", "command_succeeds"].includes(rule.type)) {
      results.push({ ruleId: rule.id, passed: false, observed: "The cluster's API server is not answering (try: opsforge-cluster status)" });
      continue;
    }
    try {
      const r = await v(rule.params, ctx);
      results.push({ ruleId: rule.id, passed: r.passed, observed: r.passed ? undefined : r.observed });
    } catch (e) {
      results.push({ ruleId: rule.id, passed: false, error: (e as Error).message });
    }
  }
  return results;
}
