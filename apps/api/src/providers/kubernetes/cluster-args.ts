import type { EnvironmentSpec } from "../types";

/** Arguments for `opsforge-cluster create` (in the lab image) from a lab's cluster profile. */
export function clusterArgs(env: EnvironmentSpec): string[] {
  const c = env.cluster ?? { profile: "single" as const };
  const args = ["opsforge-cluster", "create", "--profile", c.profile === "multi" ? "multi" : "single"];
  if (c.agents !== undefined) {
    const n = Number(c.agents);
    if (!Number.isInteger(n) || n < 0 || n > 3) throw new Error("cluster.agents must be between 0 and 3");
    args.push("--agents", String(n));
  }
  if (c.ingress) args.push("--ingress");
  if (c.etcd) args.push("--etcd");
  return args;
}
