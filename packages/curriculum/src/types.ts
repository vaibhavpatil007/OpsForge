/**
 * Curriculum authoring types. Content is authored as code (reviewable, versioned)
 * and loaded into the database by the seed script. The same shapes are used for
 * every technology domain; only `ValidationRuleSpec.type` values are provider
 * specific.
 */

export type Stage = "BEGINNER" | "INTERMEDIATE" | "ADVANCED" | "EXPERT";
export type Difficulty = "EASY" | "MEDIUM" | "HARD" | "EXPERT";
export type LabKind = "LAB" | "SCENARIO" | "PROJECT" | "ASSESSMENT";
export type SkillLevel = "BEGINNER" | "PRACTITIONER" | "DEVELOPER" | "ENGINEER" | "EXPERT";

/** Docker provider rule types. Each is checked against live environment state. */
export const DOCKER_RULE_TYPES = [
  "container_exists",
  "container_absent",
  "container_running",
  "container_stopped",
  "container_image",
  "container_env",
  "container_port",
  "container_restart_policy",
  "container_restart_count_min",
  "container_memory_limit",
  "container_cpu_limit",
  "container_health",
  "container_user",
  "container_privileged",
  "container_cap_drop",
  "container_security_opt",
  "container_readonly_rootfs",
  "container_mount",
  "container_on_network",
  "container_network_mode",
  "container_log_contains",
  "container_log_driver",
  "dns_resolves",
  "http_ok",
  "image_exists",
  "image_absent",
  "image_size_max",
  "image_label",
  "image_user",
  "network_exists",
  "network_driver",
  "network_internal",
  "network_container_count",
  "network_alias",
  "volume_exists",
  "volume_file_contains",
  "file_exists",
  "file_contains",
  "file_matches_output",
  "compose_service_running",
  "compose_service_count",
  "swarm_active",
  "swarm_service_replicas",
  "swarm_service_image",
  "swarm_secret_exists",
  "registry_has_tag",
  "command_succeeds",
] as const;

export type DockerRuleType = (typeof DOCKER_RULE_TYPES)[number];

/**
 * Kubernetes provider rule types. Each is evaluated with kubectl/helm against
 * the lab's live cluster (see apps/api/src/providers/kubernetes/validators.ts).
 */
export const K8S_RULE_TYPES = [
  "k8s_resource_exists",
  "k8s_resource_absent",
  "k8s_field",
  "k8s_resource_count",
  "k8s_pods_running",
  "k8s_deployment_ready",
  "k8s_workload_ready",
  "k8s_container_image",
  "k8s_service_endpoints",
  "k8s_http_ok",
  "k8s_connection_blocked",
  "k8s_pvc_bound",
  "k8s_configmap_key",
  "k8s_secret_key",
  "k8s_rbac_can_i",
  "k8s_node_tainted",
  "k8s_node_schedulable",
  "k8s_pods_spread",
  "k8s_pods_on_node",
  "k8s_job_succeeded",
  "k8s_rollout_revision_min",
  "k8s_helm_release",
  "k8s_pod_exec",
  "k8s_restarts_max",
  "command_succeeds",
  "file_exists",
  "file_contains",
] as const;

export type K8sRuleType = (typeof K8S_RULE_TYPES)[number];

/** Rule types known for each execution provider (content checks use this). */
export const RULE_TYPES_BY_PROVIDER: Record<string, readonly string[]> = {
  docker: DOCKER_RULE_TYPES,
  kubernetes: K8S_RULE_TYPES,
};

export interface ValidationRuleSpec {
  type: DockerRuleType | K8sRuleType | (string & {});
  params: Record<string, unknown>;
  /** Shown to the learner as the check's label, e.g. `Container "web" is running`. */
  description: string;
  /** Shown when the check fails. Should guide without giving away the answer. */
  failureHint?: string;
  weight?: number;
}

export interface LabTaskSpec {
  title: string;
  description: string;
  hint?: string;
  expectedOutcome?: string;
  rules: ValidationRuleSpec[];
}

export interface EnvironmentSpec {
  /** Bash executed inside the lab once its engine is ready (prepares broken scenarios, starter state…). */
  setup?: string;
  /** Files written under /root/lab before setup runs. Keys are relative paths. */
  files?: Record<string, string>;
  /**
   * Isolation tier the lab needs. "standard" works in the per-session DinD
   * environment; "vm" marks labs (daemon config, multi-node swarm) that should
   * get a dedicated VM in production.
   */
  tier?: "standard" | "vm";
  /**
   * Kubernetes labs only: the cluster created before files and setup.
   * single = 1 server node; multi = 1 server + 2 agents (scheduling, drains,
   * spreading). ingress keeps Traefik and exposes it on localhost:8080 in the lab;
   * etcd switches the datastore to embedded etcd (snapshot exercises).
   */
  cluster?: { profile: "single" | "multi"; agents?: number; ingress?: boolean; etcd?: boolean };
}

export interface LabSpec {
  slug: string;
  title: string;
  kind?: LabKind;
  difficulty: Difficulty;
  stage: Stage;
  estimatedMinutes: number;
  objective: string;
  conceptMd: string;
  instructionsMd: string;
  completionMd?: string;
  environment?: EnvironmentSpec;
  tasks: LabTaskSpec[];
  skills: string[];
}

export interface LessonSpec {
  slug: string;
  title: string;
  estimatedMinutes: number;
  contentMd: string;
}

export interface ModuleSpec {
  slug: string;
  title: string;
  summary: string;
  stage: Stage;
  levelNumber: number;
  topics: string[];
  lessons: LessonSpec[];
  labs: LabSpec[];
}

export interface ScenarioSpec {
  lab: LabSpec;
  context: string;
  problem: string;
  resources: string[];
  solutionMd: string;
  timeLimitMinutes: number;
}

export interface ProjectSpec {
  slug: string;
  title: string;
  summary: string;
  requirementsMd: string;
  architecture: string;
  evaluationMd: string;
  lab: LabSpec;
}

export interface CommandSpec {
  slug: string;
  category: string;
  command: string;
  syntax: string;
  description: string;
  parameters: { flag: string; description: string }[];
  examples: { command: string; description: string }[];
  expectedOutput?: string;
  relatedLabs: string[];
}

export interface AssessmentSpec {
  slug: string;
  title: string;
  skillLevel: SkillLevel;
  description: string;
  requirements: {
    /** Every listed lab/scenario/project slug must be COMPLETED. */
    labsCompleted?: string[];
    /** Minimum number of completed scenarios. */
    minScenarios?: number;
    /** Minimum number of completed projects. */
    minProjects?: number;
    /** Minimum average best score across the listed labs. */
    minAverageScore?: number;
  };
}

export interface AchievementSpec {
  slug: string;
  title: string;
  description: string;
  criteria:
    | { type: "labs_completed"; count: number }
    | { type: "scenarios_completed"; count: number }
    | { type: "projects_completed"; count: number }
    | { type: "module_completed"; module: string }
    | { type: "streak_days"; count: number }
    | { type: "perfect_score"; count: number }
    | { type: "no_hints"; count: number };
}

export interface DomainSpec {
  slug: string;
  name: string;
  category: string;
  description: string;
  status: "AVAILABLE" | "COMING_SOON" | "DISABLED";
  providerKey?: string;
  sortOrder: number;
}

export const rule = (
  type: ValidationRuleSpec["type"],
  params: Record<string, unknown>,
  description: string,
  failureHint?: string,
  weight = 1,
): ValidationRuleSpec => ({ type, params, description, failureHint, weight });
