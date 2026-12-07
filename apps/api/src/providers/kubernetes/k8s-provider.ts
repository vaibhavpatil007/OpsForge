import { config } from "../../config";
import { DockerLabProvider } from "../docker/docker-provider";
import type { EnvironmentHandle, ProvisionRequest, RuleResult, RuleSpec } from "../types";
import { clusterArgs } from "./cluster-args";
import { inspectK8sResources, k8sDetail, runK8sAction, type K8sAction } from "./resources";
import { validateK8sRules } from "./validators";

/**
 * Kubernetes labs: one private k3s cluster per session.
 *
 * Reuses the Docker provider's isolation model – a disposable lab container
 * with its own Docker Engine, on the isolated lab network, never the host
 * socket – and creates the cluster *inside* that engine with k3d before the
 * lab's files and setup are applied. The learner's terminal, the validators and
 * the cluster views all run kubectl inside the lab container, so nothing reaches
 * the platform's own engine or other learners' clusters.
 *
 * Production deployments can swap this for VM-backed workers (kubeadm, HA
 * control planes) behind the same ExecutionProvider interface.
 */
export class KubernetesClusterProvider extends DockerLabProvider {
  override readonly capabilities = { tiers: ["standard"] as ("standard" | "vm")[], terminal: true, fileAccess: true, resourceInspection: true };

  constructor() {
    super({
      key: "kubernetes",
      image: config.K8S_LAB_IMAGE,
      cpuLimit: config.K8S_LAB_CPU_LIMIT,
      memoryMb: config.K8S_LAB_MEMORY_MB,
      pidsLimit: config.K8S_LAB_PIDS_LIMIT,
      buildHint: "npm run lab:image:k8s",
    });
  }

  protected override async prepareEnvironment(h: EnvironmentHandle, req: ProvisionRequest, progress: (m: string) => void) {
    const multi = req.environment.cluster?.profile === "multi";
    progress(`Creating Kubernetes cluster (${multi ? "3 nodes" : "1 node"}, usually under a minute)`);
    const r = await this.exec(h, clusterArgs(req.environment), { timeoutMs: 8 * 60_000 });
    if (r.exitCode !== 0) {
      const tail = (r.stdout + "\n" + r.stderr).trim().split("\n").slice(-12).join("\n");
      throw new Error(`Kubernetes cluster did not start (exit ${r.exitCode}${r.timedOut ? ", timed out" : ""}).\n${tail}`);
    }
  }

  protected override async afterStart(h: EnvironmentHandle) {
    const r = await this.exec(h, ["opsforge-cluster", "start"], { timeoutMs: 5 * 60_000 });
    if (r.exitCode !== 0) throw new Error(`Kubernetes cluster did not come back: ${(r.stdout + r.stderr).trim().split("\n").slice(-6).join(" ")}`);
  }

  override validate(h: EnvironmentHandle, rules: RuleSpec[]): Promise<RuleResult[]> {
    return validateK8sRules((cmd, opts) => this.exec(h, cmd, opts), rules);
  }

  override inspectResources(h: EnvironmentHandle) {
    return inspectK8sResources((cmd, opts) => this.exec(h, cmd, opts));
  }

  override performAction(h: EnvironmentHandle, action: unknown) {
    return runK8sAction((cmd, opts) => this.exec(h, cmd, opts), action as K8sAction);
  }

  override async resourceDetail(h: EnvironmentHandle, kind: string, id: string, opts: Record<string, string> = {}) {
    return k8sDetail((cmd, o) => this.exec(h, cmd, o), kind, id, opts);
  }

  override async healthCheck() {
    const base = await super.healthCheck();
    if (!base.ok) return base;
    return { ok: true, detail: `Kubernetes lab image ${config.K8S_LAB_IMAGE} present (${config.K8S_LAB_MEMORY_MB} MB per lab)` };
  }
}
