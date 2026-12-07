import type { DomainSpec } from "./types";

/**
 * Technology Academy registry. Docker and Kubernetes have content and execution
 * providers. The others are reserved: they render as "Coming soon", have no
 * lessons, labs or metrics, and are enabled (status → AVAILABLE) only once their
 * content and provider exist.
 */
export const domains: DomainSpec[] = [
  {
    slug: "docker",
    name: "Docker",
    category: "containerization",
    description: "Containers, images, networking, storage, Compose, security, Swarm and production Docker.",
    status: "AVAILABLE",
    providerKey: "docker",
    sortOrder: 1,
  },
  {
    slug: "kubernetes",
    name: "Kubernetes",
    category: "containerization",
    description: "Pods, Deployments, Services, Ingress, storage, scheduling, RBAC, network policies, Helm and production cluster operations – on a private k3s cluster per lab.",
    status: "AVAILABLE",
    providerKey: "kubernetes",
    sortOrder: 2,
  },
  { slug: "cicd", name: "CI/CD", category: "ci-cd", description: "GitHub Actions, GitLab CI/CD, Jenkins, Argo CD and Tekton pipelines.", status: "COMING_SOON", sortOrder: 3 },
  { slug: "terraform", name: "Terraform", category: "iac", description: "Infrastructure as Code with Terraform.", status: "COMING_SOON", sortOrder: 4 },
  { slug: "ansible", name: "Ansible", category: "iac", description: "Configuration management and automation with Ansible.", status: "COMING_SOON", sortOrder: 5 },
  { slug: "linux", name: "Linux Administration", category: "linux", description: "Linux fundamentals, shell scripting, processes, networking and permissions.", status: "COMING_SOON", sortOrder: 6 },
  { slug: "cloud", name: "Cloud Computing", category: "cloud", description: "AWS, Azure and Google Cloud infrastructure, networking and deployment.", status: "COMING_SOON", sortOrder: 7 },
  { slug: "observability", name: "Monitoring & Observability", category: "observability", description: "Prometheus, Grafana, ELK, Loki and OpenTelemetry.", status: "COMING_SOON", sortOrder: 8 },
  { slug: "devsecops", name: "DevSecOps", category: "devsecops", description: "Security automation, scanning, secrets management and compliance.", status: "COMING_SOON", sortOrder: 9 },
];
