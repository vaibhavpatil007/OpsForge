export * from "./types";
export { domains } from "./domains";
export * from "./interview/types";
export * from "./interview/util";
export { dockerInterviewBank } from "./interview/docker-bank";
export { kubernetesInterviewBank } from "./interview/kubernetes-bank";
export { PRELOADED_IMAGES as K8S_PRELOADED_IMAGES } from "./kubernetes/common";
export { researchSources } from "./interview/research-sources";

import { level1 } from "./docker/level1-fundamentals";
import { level2 } from "./docker/level2-images";
import { level3 } from "./docker/level3-containers";
import { level4 } from "./docker/level4-networking";
import { level5 } from "./docker/level5-volumes";
import { level6 } from "./docker/level6-compose";
import { level7 } from "./docker/level7-advanced";
import { level8 } from "./docker/level8-swarm";
import { level9 } from "./docker/level9-production";
import { scenarios } from "./docker/scenarios";
import { projects } from "./docker/projects";
import { commands } from "./docker/commands";
import { assessments, achievements } from "./docker/competency";
import { sandbox } from "./docker/sandbox";
import { extraLabs } from "./docker/extra-labs";
import { advancedScenarios } from "./docker/scenarios-advanced";
import { opsScenarios } from "./docker/scenarios-ops";
import { moreLabs } from "./docker/extra-labs-2";

import { k8sLevel1 } from "./kubernetes/level1-fundamentals";
import { k8sLevel2 } from "./kubernetes/level2-workloads";
import { k8sLevel3 } from "./kubernetes/level3-networking";
import { k8sLevel4 } from "./kubernetes/level4-configuration";
import { k8sLevel5 } from "./kubernetes/level5-storage";
import { k8sLevel6 } from "./kubernetes/level6-scheduling";
import { k8sLevel7 } from "./kubernetes/level7-security";
import { k8sLevel8 } from "./kubernetes/level8-packaging-scaling";
import { k8sLevel9 } from "./kubernetes/level9-production";
import { k8sScenarios } from "./kubernetes/scenarios";
import { k8sScenarios2 } from "./kubernetes/scenarios-2";
import { k8sExtraLabs } from "./kubernetes/extra-labs";
import { k8sProjects, k8sSandbox } from "./kubernetes/projects";
import { k8sCommands } from "./kubernetes/commands";
import { k8sAchievements, k8sAssessments } from "./kubernetes/competency";
import { dockerInterviewBank as _dockerBank } from "./interview/docker-bank";
import { kubernetesInterviewBank as _k8sBank } from "./interview/kubernetes-bank";
import { dockerWeeklyExtra, kubernetesWeeklyExtra } from "./interview/weekly-extra";

/** Everything for the Docker technology domain. Every domain exports the same shape. */
export const dockerDomainContent = {
  domainSlug: "docker",
  path: {
    slug: "docker-zero-to-hero",
    title: "Docker Zero to Hero",
    description: "From your first container to production-grade, secured, orchestrated Docker – entirely hands-on.",
  },
  sandbox,
  modules: [level1, level2, level3, level4, level5, level6, level7, level8, level9].map((m) => ({ ...m, labs: [...m.labs, ...(extraLabs[m.slug] ?? []), ...(moreLabs[m.slug] ?? [])] })),
  scenarios: [...scenarios, ...advancedScenarios, ...opsScenarios],
  projects,
  commands,
  assessments,
  achievements,
  skillNames: {} as Record<string, string>,
  interviewBank: [..._dockerBank, ...dockerWeeklyExtra],
};

export const skillNames: Record<string, string> = {
  "docker-cli": "Docker CLI",
  containers: "Containers",
  "port-publishing": "Port publishing",
  troubleshooting: "Troubleshooting",
  images: "Images",
  dockerfile: "Dockerfiles",
  "image-optimization": "Image optimization",
  registries: "Registries",
  configuration: "Configuration",
  "resource-management": "Resource management",
  reliability: "Reliability",
  networking: "Networking",
  security: "Security",
  storage: "Storage",
  databases: "Databases",
  compose: "Compose",
  scaling: "Scaling",
  operations: "Operations",
  logging: "Logging",
  "ci-cd": "CI/CD",
  orchestration: "Orchestration",
  deployments: "Deployments",
  production: "Production",
};

dockerDomainContent.skillNames = skillNames;

export const k8sSkillNames: Record<string, string> = {
  kubectl: "kubectl",
  pods: "Pods",
  workloads: "Workloads",
  deployments: "Deployments",
  services: "Services",
  networking: "Cluster networking",
  ingress: "Ingress",
  configuration: "Configuration",
  secrets: "Secrets",
  "health-checks": "Health checks",
  "resource-management": "Resource management",
  storage: "Storage",
  stateful: "Stateful workloads",
  scheduling: "Scheduling",
  security: "Security",
  rbac: "RBAC",
  "network-policy": "Network policies",
  helm: "Helm",
  kustomize: "Kustomize",
  autoscaling: "Autoscaling",
  operations: "Cluster operations",
  "cluster-admin": "Cluster administration",
  reliability: "Reliability",
  troubleshooting: "Troubleshooting",
  "docker-to-k8s": "Docker to Kubernetes",
};

/** Everything for the Kubernetes technology domain (real k3s clusters per session). */
export const kubernetesDomainContent = {
  domainSlug: "kubernetes",
  path: {
    slug: "kubernetes-zero-to-hero",
    title: "Kubernetes Zero to Hero",
    description: "From your first Pod to operating production clusters – every lab on a real, private Kubernetes cluster.",
  },
  sandbox: k8sSandbox,
  modules: [k8sLevel1, k8sLevel2, k8sLevel3, k8sLevel4, k8sLevel5, k8sLevel6, k8sLevel7, k8sLevel8, k8sLevel9].map((m) => ({ ...m, labs: [...m.labs, ...(k8sExtraLabs[m.slug] ?? [])] })),
  scenarios: [...k8sScenarios, ...k8sScenarios2],
  projects: k8sProjects,
  commands: k8sCommands,
  assessments: k8sAssessments,
  achievements: k8sAchievements,
  skillNames: k8sSkillNames,
  interviewBank: [..._k8sBank, ...kubernetesWeeklyExtra],
};

export type DomainContent = typeof kubernetesDomainContent;

/** All technology domains that have content, in display order. */
export const domainContents: DomainContent[] = [dockerDomainContent, kubernetesDomainContent];
