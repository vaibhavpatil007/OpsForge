import type { AchievementSpec, AssessmentSpec } from "../types";

/**
 * Kubernetes skill levels. Every requirement is a validated lab, scenario or
 * project on a real cluster; scenario/project minimums count Kubernetes work only.
 */
export const k8sAssessments: AssessmentSpec[] = [
  {
    slug: "k8s-beginner",
    title: "Kubernetes Beginner",
    skillLevel: "BEGINNER",
    description: "Navigates a cluster with kubectl and runs, inspects and debugs Pods and Deployments.",
    requirements: { labsCompleted: ["k8s-explore-cluster", "k8s-first-pod", "k8s-declarative-yaml", "k8s-inspect-debug-pods", "k8s-first-deployment"] },
  },
  {
    slug: "k8s-practitioner",
    title: "Kubernetes Practitioner",
    skillLevel: "PRACTITIONER",
    description: "Ships applications with rolling updates, Services, configuration, Secrets and health checks.",
    requirements: {
      labsCompleted: ["k8s-rolling-update", "k8s-rollback", "k8s-clusterip-service", "k8s-configmap-env", "k8s-secrets", "k8s-health-probes", "scenario-k8s-crashloop", "scenario-k8s-imagepull"],
      minAverageScore: 70,
    },
  },
  {
    slug: "k8s-developer",
    title: "Kubernetes Developer",
    skillLevel: "DEVELOPER",
    description: "Builds complete applications on Kubernetes: ingress, storage, stateful services and resource-aware workloads.",
    requirements: {
      labsCompleted: ["k8s-ingress-routing", "k8s-fix-service-routing", "k8s-pvc-persistence", "k8s-statefulset", "k8s-requests-limits-qos", "scenario-k8s-not-ready", "scenario-k8s-pvc-pending"],
      minProjects: 1,
    },
  },
  {
    slug: "k8s-engineer",
    title: "Kubernetes Engineer",
    skillLevel: "ENGINEER",
    description: "Controls scheduling, secures clusters with RBAC, Pod Security and NetworkPolicies, and packages apps with Helm.",
    requirements: {
      labsCompleted: [
        "k8s-taints-tolerations", "k8s-pod-anti-affinity", "k8s-rbac-serviceaccount", "k8s-security-context", "k8s-network-policy",
        "k8s-helm-install-upgrade", "k8s-hpa", "scenario-k8s-netpol-outage", "scenario-k8s-rbac-forbidden", "scenario-k8s-oomkilled",
      ],
      minScenarios: 7,
      minProjects: 2,
      minAverageScore: 75,
    },
  },
  {
    slug: "k8s-expert",
    title: "Kubernetes Expert",
    skillLevel: "EXPERT",
    description: "Operates production clusters: maintenance, multi-tenancy, backups, credentials and multi-fault incident response.",
    requirements: {
      labsCompleted: [
        "k8s-drain-node", "k8s-quota-limitrange", "k8s-etcd-snapshot", "k8s-user-certificates",
        "scenario-k8s-node-notready", "scenario-k8s-stuck-rollout", "scenario-k8s-launch-day", "project-k8s-production-stack",
      ],
      minScenarios: 11,
      minProjects: 4,
      minAverageScore: 80,
    },
  },
];

export const k8sAchievements: AchievementSpec[] = [
  { slug: "k8s-first-lab", title: "kubectl apply -f me", description: "Completed your first Kubernetes lab.", criteria: { type: "labs_completed", count: 1 } },
  { slug: "k8s-ten-labs", title: "Reconciler", description: "Completed 10 Kubernetes labs.", criteria: { type: "labs_completed", count: 10 } },
  { slug: "k8s-twenty-five-labs", title: "Cluster regular", description: "Completed 25 Kubernetes labs.", criteria: { type: "labs_completed", count: 25 } },
  { slug: "k8s-first-scenario", title: "Pager carrier", description: "Resolved your first Kubernetes incident scenario.", criteria: { type: "scenarios_completed", count: 1 } },
  { slug: "k8s-all-scenarios", title: "Cluster whisperer", description: "Resolved all 11 Kubernetes incident scenarios, including launch day.", criteria: { type: "scenarios_completed", count: 11 } },
  { slug: "k8s-all-projects", title: "Production shipped", description: "Completed all 4 Kubernetes projects.", criteria: { type: "projects_completed", count: 4 } },
  { slug: "k8s-networking-module", title: "Service mesh-less", description: "Completed every Services, DNS and Ingress lab.", criteria: { type: "module_completed", module: "k8s-networking" } },
  { slug: "k8s-security-module", title: "Least privilege", description: "Completed every Kubernetes Security lab.", criteria: { type: "module_completed", module: "k8s-security" } },
  { slug: "k8s-scheduling-module", title: "Placement expert", description: "Completed every Scheduling lab on the multi-node cluster.", criteria: { type: "module_completed", module: "k8s-scheduling" } },
  { slug: "k8s-production-module", title: "Cluster operator", description: "Completed every Production Operations lab.", criteria: { type: "module_completed", module: "k8s-production" } },
  { slug: "k8s-perfect-ten", title: "Clean rollouts", description: "Ten Kubernetes labs with a perfect score.", criteria: { type: "perfect_score", count: 10 } },
];
