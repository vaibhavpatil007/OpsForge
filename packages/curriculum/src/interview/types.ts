export type QuestionFormat =
  | "MULTIPLE_CHOICE"
  | "EXPLAIN_OUTPUT"
  | "TROUBLESHOOTING"
  | "SCENARIO"
  | "COMMAND_LINE"
  | "CONFIG_DEBUG"
  | "ARCHITECTURE"
  | "PERFORMANCE"
  | "SECURITY"
  | "INCIDENT";

export type InterviewLevel = "BEGINNER" | "INTERMEDIATE" | "ADVANCED" | "SENIOR";

export interface SourceRef {
  title: string;
  url: string;
  publisher: string;
}

export interface KeyPoint {
  /** What a strong answer must cover. */
  point: string;
  /** Lower-case terms whose presence indicates the point was addressed (rubric fallback grader). */
  keywords: string[];
}

export interface InterviewQuestionSpec {
  slug: string;
  format: QuestionFormat;
  difficulty: "EASY" | "MEDIUM" | "HARD" | "EXPERT";
  level: InterviewLevel;
  category: string;
  topics: string[];
  title: string;
  scenarioMd?: string;
  promptMd: string;
  options?: { id: string; text: string }[];
  correctOptionId?: string;
  referenceAnswerMd: string;
  explanationMd: string;
  keyPoints: KeyPoint[];
  hints: string[];
  relatedLabSlugs: string[];
  practicalLabSlug?: string;
  timeMinutes: number;
  sources: SourceRef[];
  /** Publication week relative to the seed date (0 = this week, -1 = last week, 1 = next week → scheduled). */
  weekOffset: number;
}

export const kp = (point: string, ...keywords: string[]): KeyPoint => ({ point, keywords });

export const DOCS = {
  network: { title: "Networking overview", url: "https://docs.docker.com/engine/network/", publisher: "Docker Docs" },
  bridge: { title: "Bridge network driver", url: "https://docs.docker.com/engine/network/drivers/bridge/", publisher: "Docker Docs" },
  volumes: { title: "Volumes", url: "https://docs.docker.com/engine/storage/volumes/", publisher: "Docker Docs" },
  bindMounts: { title: "Bind mounts", url: "https://docs.docker.com/engine/storage/bind-mounts/", publisher: "Docker Docs" },
  multistage: { title: "Multi-stage builds", url: "https://docs.docker.com/build/building/multi-stage/", publisher: "Docker Docs" },
  bestPractices: { title: "Building best practices", url: "https://docs.docker.com/build/building/best-practices/", publisher: "Docker Docs" },
  dockerfile: { title: "Dockerfile reference", url: "https://docs.docker.com/reference/dockerfile/", publisher: "Docker Docs" },
  cache: { title: "Docker build cache", url: "https://docs.docker.com/build/cache/", publisher: "Docker Docs" },
  restart: { title: "Start containers automatically", url: "https://docs.docker.com/engine/containers/start-containers-automatically/", publisher: "Docker Docs" },
  resources: { title: "Resource constraints", url: "https://docs.docker.com/engine/containers/resource_constraints/", publisher: "Docker Docs" },
  run: { title: "docker container run", url: "https://docs.docker.com/reference/cli/docker/container/run/", publisher: "Docker Docs" },
  composeOrder: { title: "Control startup order in Compose", url: "https://docs.docker.com/compose/how-tos/startup-order/", publisher: "Docker Docs" },
  composeVars: { title: "Variable interpolation in Compose", url: "https://docs.docker.com/compose/how-tos/environment-variables/variable-interpolation/", publisher: "Docker Docs" },
  security: { title: "Docker Engine security", url: "https://docs.docker.com/engine/security/", publisher: "Docker Docs" },
  seccomp: { title: "Seccomp security profiles", url: "https://docs.docker.com/engine/security/seccomp/", publisher: "Docker Docs" },
  buildSecrets: { title: "Build secrets", url: "https://docs.docker.com/build/building/secrets/", publisher: "Docker Docs" },
  swarm: { title: "Swarm mode overview", url: "https://docs.docker.com/engine/swarm/", publisher: "Docker Docs" },
  rolling: { title: "Apply rolling updates to a service", url: "https://docs.docker.com/engine/swarm/swarm-tutorial/rolling-update/", publisher: "Docker Docs" },
  logging: { title: "Configure logging drivers", url: "https://docs.docker.com/engine/logging/configure/", publisher: "Docker Docs" },
  daemon: { title: "Docker daemon configuration", url: "https://docs.docker.com/engine/daemon/", publisher: "Docker Docs" },
  capabilities: { title: "capabilities(7)", url: "https://man7.org/linux/man-pages/man7/capabilities.7.html", publisher: "Linux man-pages" },
  cgroups: { title: "cgroups(7)", url: "https://man7.org/linux/man-pages/man7/cgroups.7.html", publisher: "Linux man-pages" },
} satisfies Record<string, SourceRef>;

const k8s = (title: string, path: string): SourceRef => ({ title, url: `https://kubernetes.io/docs/${path}`, publisher: "Kubernetes Docs" });

export const K8S_DOCS = {
  components: k8s("Kubernetes components", "concepts/overview/components/"),
  podLifecycle: k8s("Pod lifecycle", "concepts/workloads/pods/pod-lifecycle/"),
  deployment: k8s("Deployments", "concepts/workloads/controllers/deployment/"),
  statefulset: k8s("StatefulSets", "concepts/workloads/controllers/statefulset/"),
  daemonset: k8s("DaemonSet", "concepts/workloads/controllers/daemonset/"),
  job: k8s("Jobs", "concepts/workloads/controllers/job/"),
  service: k8s("Service", "concepts/services-networking/service/"),
  dns: k8s("DNS for Services and Pods", "concepts/services-networking/dns-pod-service/"),
  ingress: k8s("Ingress", "concepts/services-networking/ingress/"),
  networkPolicies: k8s("Network Policies", "concepts/services-networking/network-policies/"),
  configmap: k8s("ConfigMaps", "concepts/configuration/configmap/"),
  secret: k8s("Secrets", "concepts/configuration/secret/"),
  resources: k8s("Resource Management for Pods and Containers", "concepts/configuration/manage-resources-containers/"),
  probes: k8s("Configure Liveness, Readiness and Startup Probes", "tasks/configure-pod-container/configure-liveness-readiness-startup-probes/"),
  pv: k8s("Persistent Volumes", "concepts/storage/persistent-volumes/"),
  taints: k8s("Taints and Tolerations", "concepts/scheduling-eviction/taint-and-toleration/"),
  assignPod: k8s("Assigning Pods to Nodes", "concepts/scheduling-eviction/assign-pod-node/"),
  rbac: k8s("Using RBAC Authorization", "reference/access-authn-authz/rbac/"),
  pss: k8s("Pod Security Standards", "concepts/security/pod-security-standards/"),
  psa: k8s("Pod Security Admission", "concepts/security/pod-security-admission/"),
  hpa: k8s("Horizontal Pod Autoscaling", "tasks/run-application/horizontal-pod-autoscale/"),
  disruptions: k8s("Disruptions", "concepts/workloads/pods/disruptions/"),
  drain: k8s("Safely Drain a Node", "tasks/administer-cluster/safely-drain-node/"),
  quotas: k8s("Resource Quotas", "concepts/policy/resource-quotas/"),
  etcd: k8s("Operating etcd clusters for Kubernetes", "tasks/administer-cluster/configure-upgrade-etcd/"),
  debugPods: k8s("Debug Pods", "tasks/debug/debug-application/debug-pods/"),
  qos: k8s("Pod Quality of Service Classes", "concepts/workloads/pods/pod-qos/"),
  helm: { title: "Using Helm", url: "https://helm.sh/docs/intro/using_helm/", publisher: "Helm Docs" },
} satisfies Record<string, SourceRef>;
