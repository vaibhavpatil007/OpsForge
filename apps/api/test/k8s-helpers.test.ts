import { describe, expect, it } from "vitest";
import { compare, getPath, parseProbeOutput, parseQuantity, validateK8sRules } from "../src/providers/kubernetes/validators";
import { k8sActionToArgv, normalizeK8s, redactSecretYaml, type K8sAction } from "../src/providers/kubernetes/resources";
import { clusterArgs } from "../src/providers/kubernetes/cluster-args";
import type { ExecResult } from "../src/providers/types";

const deploy = {
  kind: "Deployment",
  metadata: { name: "web", namespace: "shop", generation: 3, labels: { "app.kubernetes.io/name": "web" }, annotations: { "deployment.kubernetes.io/revision": "2" } },
  spec: {
    replicas: 3,
    selector: { matchLabels: { app: "web" } },
    strategy: { type: "RollingUpdate" },
    template: { spec: { containers: [{ name: "nginx", image: "nginx:1.28-alpine", resources: { limits: { memory: "128Mi", cpu: "250m" } } }, { name: "sidecar", image: "busybox:1.37" }] } },
  },
  status: { observedGeneration: 3, replicas: 3, updatedReplicas: 3, readyReplicas: 3, availableReplicas: 3 },
};

describe("getPath", () => {
  it("reads dotted paths, indexes, selectors and quoted keys", () => {
    expect(getPath(deploy, "spec.replicas")).toBe(3);
    expect(getPath(deploy, "spec.template.spec.containers[1].image")).toBe("busybox:1.37");
    expect(getPath(deploy, "spec.template.spec.containers[name=nginx].resources.limits.memory")).toBe("128Mi");
    expect(getPath(deploy, 'metadata.labels["app.kubernetes.io/name"]')).toBe("web");
    expect(getPath(deploy, "spec.template.spec.containers[name=missing].image")).toBeUndefined();
    expect(getPath(deploy, "status.nothing.here")).toBeUndefined();
  });
});

describe("quantities and comparisons", () => {
  it("parses CPU and memory quantities", () => {
    expect(parseQuantity("250m")).toBeCloseTo(0.25);
    expect(parseQuantity("128Mi")).toBe(128 * 1024 * 1024);
    expect(parseQuantity("1G")).toBe(1e9);
    expect(parseQuantity("2")).toBe(2);
    expect(parseQuantity("abc")).toBeNull();
  });
  it("compares with operators", () => {
    expect(compare("128Mi", "quantity", "134217728")).toBe(true);
    expect(compare("256Mi", "gte", "128Mi")).toBe(true);
    expect(compare("64Mi", "gte", "128Mi")).toBe(false);
    expect(compare(3, "equals", 3)).toBe(true);
    expect(compare("3", "equals", 3)).toBe(true);
    expect(compare(["NET_RAW", "ALL"], "contains", "ALL")).toBe(true);
    expect(compare(undefined, "exists", null)).toBe(false);
    expect(compare(undefined, "absent", null)).toBe(true);
    expect(compare("nginx:1.28-alpine", "matches", "^nginx:1\\.28")).toBe(true);
    expect(compare({}, "json", {})).toBe(true);
    expect(compare({ matchLabels: { app: "x" } }, "json", {})).toBe(false);
    expect(() => compare(1, "nope", 1)).toThrow();
  });
});

describe("parseProbeOutput", () => {
  it("extracts the final HTTP status and body", () => {
    const out = "Connecting to web (10.43.0.10:80)\n  HTTP/1.1 200 OK\n  Server: nginx\n<h1>hello</h1>\n__EXIT:0\n";
    const r = parseProbeOutput(out);
    expect(r.status).toBe(200);
    expect(r.body).toContain("<h1>hello</h1>");
    expect(r.error).toBeNull();
  });
  it("reports a blocked/timed-out connection", () => {
    const r = parseProbeOutput("Connecting to api (10.43.1.2:8080)\nwget: download timed out\n__EXIT:1\n");
    expect(r.status).toBeNull();
    expect(r.error).toMatch(/timed out/);
  });
});

describe("normalizeK8s", () => {
  const list = {
    items: [
      deploy,
      { kind: "Node", metadata: { name: "k3d-opsforge-server-0", labels: { "node-role.kubernetes.io/control-plane": "true" } }, spec: { taints: [{ key: "dedicated", value: "db", effect: "NoSchedule" }] }, status: { conditions: [{ type: "Ready", status: "True" }], addresses: [{ type: "InternalIP", address: "172.18.0.2" }], nodeInfo: { kubeletVersion: "v1.35.11+k3s1" }, allocatable: { cpu: "2", memory: "4Gi", pods: "110" } } },
      { kind: "Pod", metadata: { name: "web-1", namespace: "shop", labels: { app: "web" }, ownerReferences: [{ kind: "ReplicaSet", name: "web-abc" }], creationTimestamp: "2026-12-01T00:00:00Z" }, spec: { nodeName: "k3d-opsforge-server-0", containers: [{ name: "nginx", image: "nginx:1.28-alpine" }] }, status: { phase: "Running", podIP: "10.42.0.5", conditions: [{ type: "Ready", status: "True" }], containerStatuses: [{ name: "nginx", ready: true, restartCount: 1, state: { running: {} }, lastState: { terminated: { reason: "OOMKilled", exitCode: 137 } } }] } },
      { kind: "Pod", metadata: { name: "api-1", namespace: "shop", labels: { app: "api" }, creationTimestamp: "2026-12-01T00:00:00Z" }, spec: { containers: [{ name: "api", image: "nginx:9.9" }] }, status: { phase: "Pending", containerStatuses: [{ name: "api", ready: false, restartCount: 0, state: { waiting: { reason: "ImagePullBackOff" } } }] } },
      { kind: "Service", metadata: { name: "web", namespace: "shop" }, spec: { type: "NodePort", clusterIP: "10.43.0.10", selector: { app: "web" }, ports: [{ port: 80, targetPort: 80, nodePort: 30080 }] } },
      { kind: "EndpointSlice", metadata: { namespace: "shop", labels: { "kubernetes.io/service-name": "web" } }, endpoints: [{ conditions: { ready: true }, targetRef: { name: "web-1" } }] },
      { kind: "Secret", metadata: { name: "db", namespace: "shop" }, type: "Opaque", data: { password: "c2VjcmV0" } },
    ],
  };
  const r = normalizeK8s(list, [{ metadata: { namespace: "shop" }, type: "Warning", reason: "BackOff", involvedObject: { kind: "Pod", name: "api-1" }, message: "Back-off pulling image", lastTimestamp: "2026-12-01T00:01:00Z" }], "v1.35.11+k3s1");
  it("summarises nodes, pods, workloads and services", () => {
    expect(r.nodes[0]).toMatchObject({ name: "k3d-opsforge-server-0", roles: ["control-plane"], ready: true, ip: "172.18.0.2", taints: ["dedicated=db:NoSchedule"] });
    expect(r.pods.find((p) => p.name === "web-1")).toMatchObject({ status: "Running", ready: "1/1", restarts: 1, node: "k3d-opsforge-server-0" });
    expect(r.pods.find((p) => p.name === "web-1")!.containers[0].lastTermination).toBe("OOMKilled (exit 137)");
    expect(r.pods.find((p) => p.name === "api-1")!.status).toBe("ImagePullBackOff");
    expect(r.workloads[0]).toMatchObject({ kind: "Deployment", name: "web", desired: 3, ready: 3, revision: "2" });
    expect(r.services[0]).toMatchObject({ type: "NodePort", readyEndpoints: 1, endpointPods: ["web-1"] });
    expect(r.events[0].reason).toBe("BackOff");
  });
  it("never returns secret values", () => {
    expect(r.secrets[0]).toEqual({ namespace: "shop", name: "db", type: "Opaque", keys: ["password"] });
    expect(JSON.stringify(r)).not.toContain("c2VjcmV0");
  });
});

describe("redactSecretYaml", () => {
  it("removes data values and the last-applied annotation", () => {
    const yaml = [
      "apiVersion: v1",
      "data:",
      "  password: c2VjcmV0",
      "kind: Secret",
      "metadata:",
      "  annotations:",
      "    kubectl.kubernetes.io/last-applied-configuration: |",
      '      {"data":{"password":"c2VjcmV0"}}',
      "  name: db",
      "type: Opaque",
    ].join("\n");
    const out = redactSecretYaml(yaml);
    expect(out).not.toContain("c2VjcmV0");
    expect(out).toContain("password: <redacted>");
    expect(out).toContain("name: db");
  });
});

describe("k8sActionToArgv", () => {
  it("maps UI actions to single kubectl commands", () => {
    expect(k8sActionToArgv({ type: "deployment.scale", namespace: "shop", name: "web", replicas: 4 })).toEqual(["kubectl", "scale", "deployment", "web", "-n", "shop", "--replicas=4"]);
    expect(k8sActionToArgv({ type: "node.cordon", name: "k3d-opsforge-agent-0" })).toEqual(["kubectl", "cordon", "k3d-opsforge-agent-0"]);
  });
  it("rejects unsafe input", () => {
    expect(() => k8sActionToArgv({ type: "pod.delete", namespace: "default", name: "--all" } as K8sAction)).toThrow();
    expect(() => k8sActionToArgv({ type: "deployment.scale", namespace: "a", name: "b", replicas: 500 })).toThrow();
    expect(() => k8sActionToArgv({ type: "rm -rf" } as unknown as K8sAction)).toThrow();
  });
});

describe("clusterArgs", () => {
  it("builds the cluster profile arguments", () => {
    expect(clusterArgs({})).toEqual(["opsforge-cluster", "create", "--profile", "single"]);
    expect(clusterArgs({ cluster: { profile: "multi", ingress: true } })).toEqual(["opsforge-cluster", "create", "--profile", "multi", "--ingress"]);
    expect(() => clusterArgs({ cluster: { profile: "multi", agents: 9 } })).toThrow();
  });
});

describe("validateK8sRules against a fake cluster", () => {
  const ok = (o: unknown): ExecResult => ({ exitCode: 0, stdout: JSON.stringify(o), stderr: "", timedOut: false });
  const notFound: ExecResult = { exitCode: 1, stdout: "", stderr: 'Error from server (NotFound): deployments.apps "api" not found', timedOut: false };
  const exec = async (cmd: string[]): Promise<ExecResult> => {
    const a = cmd.join(" ");
    if (a === "kubectl get --raw /readyz") return { exitCode: 0, stdout: "ok", stderr: "", timedOut: false };
    if (a === "kubectl get deployment web -n shop -o json") return ok(deploy);
    if (a.startsWith("kubectl get deployment api")) return notFound;
    if (a === "kubectl get pods -n shop -l app=web -o json")
      return ok({ items: [1, 2, 3].map((i) => ({ metadata: { name: `web-${i}` }, spec: { nodeName: i === 3 ? "agent-1" : "agent-0" }, status: { phase: "Running", conditions: [{ type: "Ready", status: "True" }], containerStatuses: [{ restartCount: 0 }] } })) });
    if (a === "kubectl auth can-i list pods --as system:serviceaccount:shop:reader -n shop") return { exitCode: 0, stdout: "yes\n", stderr: "", timedOut: false };
    throw new Error(`unexpected command ${a}`);
  };
  const rule = (id: string, type: string, params: Record<string, unknown>) => ({ id, type, params, description: id, weight: 1 });

  it("evaluates live-state rules", async () => {
    const res = await validateK8sRules(exec, [
      rule("ready", "k8s_deployment_ready", { name: "web", namespace: "shop", replicas: 3 }),
      rule("scaled", "k8s_deployment_ready", { name: "web", namespace: "shop", replicas: 5 }),
      rule("missing", "k8s_resource_exists", { kind: "deployment", name: "api", namespace: "shop" }),
      rule("limit", "k8s_field", { kind: "deployment", name: "web", namespace: "shop", path: "spec.template.spec.containers[name=nginx].resources.limits.memory", op: "quantity", value: "128Mi" }),
      rule("image", "k8s_container_image", { name: "web", namespace: "shop", container: "nginx", image: "docker.io/library/nginx:1.28-alpine" }),
      rule("pods", "k8s_pods_running", { namespace: "shop", selector: "app=web", min: 3 }),
      rule("spread", "k8s_pods_spread", { namespace: "shop", selector: "app=web", minNodes: 2 }),
      rule("rbac", "k8s_rbac_can_i", { as: "system:serviceaccount:shop:reader", verb: "list", resource: "pods", namespace: "shop" }),
      rule("bad", "k8s_resource_exists", { kind: "deployment", name: "x; rm -rf /", namespace: "shop" }),
    ]);
    const byId = Object.fromEntries(res.map((r) => [r.ruleId, r]));
    expect(byId.ready.passed).toBe(true);
    expect(byId.scaled.passed).toBe(false);
    expect(byId.scaled.observed).toContain("expected 5");
    expect(byId.missing.passed).toBe(false);
    expect(byId.limit.passed).toBe(true);
    expect(byId.image.passed).toBe(true);
    expect(byId.pods.passed).toBe(true);
    expect(byId.spread.passed).toBe(true);
    expect(byId.rbac.passed).toBe(true);
    expect(byId.bad.passed).toBe(false);
    expect(byId.bad.error).toMatch(/invalid/);
  });

  it("reports an unreachable API server once per rule instead of crashing", async () => {
    const down = async (): Promise<ExecResult> => ({ exitCode: 1, stdout: "", stderr: "connection refused", timedOut: false });
    const res = await validateK8sRules(down, [rule("a", "k8s_deployment_ready", { name: "web" })]);
    expect(res[0].passed).toBe(false);
    expect(res[0].observed).toMatch(/API server/);
  });
});
