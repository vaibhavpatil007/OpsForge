import { config } from "../config";
import { DockerLabProvider } from "./docker/docker-provider";
import { KubernetesClusterProvider } from "./kubernetes/k8s-provider";
import type { ExecutionProvider } from "./types";

/**
 * Execution providers by key (TechnologyDomain.providerKey). Adding a
 * technology = implementing ExecutionProvider and registering it here.
 */
const providers = new Map<string, ExecutionProvider>();

export function initProviders() {
  if (config.LAB_PROVIDER === "docker-local") {
    providers.set("docker", new DockerLabProvider());
    if (config.K8S_LABS_ENABLED) providers.set("kubernetes", new KubernetesClusterProvider());
  }
  // Future: providers.set("terraform", new TerraformWorkspaceProvider(...));
}

export function getProvider(key: string | null | undefined): ExecutionProvider | null {
  return key ? providers.get(key) ?? null : null;
}

export function allProviders() {
  return [...providers.values()];
}
