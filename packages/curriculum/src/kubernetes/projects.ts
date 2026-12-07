import { rule, type LabSpec, type ProjectSpec } from "../types";
import { IMG, apply, blocked, deploymentReady, exists, field, httpOk, image, sh, single, waitFor, waitTraefik, withIngress } from "./common";

const catalogSite: Record<string, string> = {
  "catalog-site/index.html": `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>OpsForge Catalog</title></head>
  <body>
    <h1>OpsForge Catalog v1</h1>
    <p>Built with Docker, shipped to Kubernetes.</p>
  </body>
</html>
`,
  "catalog-site/README.md": `# Catalog site

Static site. Package it as the image **opsforge/catalog:1.0** (nginx serving index.html),
load it into the lab cluster, and run it on Kubernetes.

Useful:
- docker build -t opsforge/catalog:1.0 catalog-site
- k3d image import opsforge/catalog:1.0 -c opsforge     # copies the image into every cluster node
- In the Deployment, use imagePullPolicy: IfNotPresent (or Never) – the image exists only on the nodes.
`,
};

export const k8sProjects: ProjectSpec[] = [
  {
    slug: "k8s-docker-to-kubernetes",
    title: "From Dockerfile to production Deployment",
    summary: "Containerize a site with Docker, load the image into the cluster, and run it on Kubernetes behind an Ingress with probes and resource limits.",
    requirementsMd: `
## Brief
The web team hands you a static site in \`/root/lab/catalog-site\`. Ship it.

## Requirements
1. **Image** – write \`catalog-site/Dockerfile\` (based on \`nginx:1.27-alpine\`) and build **opsforge/catalog:1.0** with Docker in your lab.
2. **Distribution** – make the image available to the cluster nodes (\`k3d image import … -c opsforge\`). There is no registry in this lab.
3. **Workload** – Deployment **catalog** in namespace **catalog-prod**: 2 replicas of \`opsforge/catalog:1.0\` with an \`imagePullPolicy\` that doesn't try a registry, a readiness probe and a liveness probe on \`/\`, CPU and memory **requests and limits**.
4. **Networking** – Service **catalog** (ClusterIP, port 80) and Ingress **catalog** for host \`catalog.local\` (class \`traefik\`).
5. **Proof** – \`curl -H 'Host: catalog.local' http://localhost:8080/\` shows the catalog.

> Building the image pulls \`nginx:1.27-alpine\` from Docker Hub into your lab's Docker Engine, so this project needs internet access from the lab.
`,
    architecture: "Docker build → image in lab engine → k3d image import → node containerd → Deployment (2 Pods) → Service → Ingress (Traefik) → client",
    evaluationMd: "Image exists locally; Deployment runs it with a local-only pull policy, probes and resources; Service has endpoints; the site is served through the Ingress.",
    lab: {
      slug: "project-k8s-docker-to-kubernetes",
      title: "Project: From Dockerfile to production Deployment",
      kind: "PROJECT",
      difficulty: "HARD",
      stage: "INTERMEDIATE",
      estimatedMinutes: 60,
      objective: "Ship a containerized site to Kubernetes end to end.",
      conceptMd: "Kubernetes runs images; Docker (or BuildKit in CI) builds them. Without a registry, images must be loaded onto each node.",
      instructionsMd: "See the project brief. Work in `/root/lab`.",
      environment: { cluster: withIngress, files: catalogSite, setup: waitTraefik },
      tasks: [
        { title: "Build the image", description: "opsforge/catalog:1.0 exists in the lab's Docker Engine.", rules: [rule("file_exists", { path: "/root/lab/catalog-site/Dockerfile" }, "catalog-site/Dockerfile exists"), sh("docker image inspect opsforge/catalog:1.0 >/dev/null", "Image opsforge/catalog:1.0 was built")] },
        {
          title: "Run it on Kubernetes",
          description: "catalog-prod/catalog: 2 replicas, probes, resources.",
          rules: [
            image("catalog", "catalog-prod", "opsforge/catalog:1.0"),
            deploymentReady("catalog", "catalog-prod", 2, "ErrImagePull? The image only exists on the nodes if you imported it, and the pull policy must not force a registry pull."),
            field("deployment", "catalog", "catalog-prod", "spec.template.spec.containers[0].imagePullPolicy", "matches", "^(IfNotPresent|Never)$", "imagePullPolicy is IfNotPresent or Never"),
            field("deployment", "catalog", "catalog-prod", "spec.template.spec.containers[0].readinessProbe", "exists", null, "Readiness probe configured"),
            field("deployment", "catalog", "catalog-prod", "spec.template.spec.containers[0].livenessProbe", "exists", null, "Liveness probe configured"),
            field("deployment", "catalog", "catalog-prod", "spec.template.spec.containers[0].resources.limits.memory", "exists", null, "Memory limit set"),
            field("deployment", "catalog", "catalog-prod", "spec.template.spec.containers[0].resources.requests.cpu", "exists", null, "CPU request set"),
          ],
        },
        {
          title: "Expose it",
          description: "Service + Ingress for catalog.local.",
          rules: [
            rule("k8s_service_endpoints", { name: "catalog", namespace: "catalog-prod", min: 2 }, "Service catalog has 2 endpoints"),
            exists("ingress", "catalog", "catalog-prod"),
            sh("curl -sf --max-time 5 -H 'Host: catalog.local' http://localhost:8080/ | grep -q 'OpsForge Catalog v1'", "catalog.local serves the catalog through Traefik"),
          ],
        },
      ],
      skills: ["docker-to-k8s", "deployments", "ingress", "health-checks", "resource-management"],
    },
  },
  {
    slug: "k8s-blue-green-release",
    title: "Blue/green release with instant rollback",
    summary: "Run two versions side by side and switch production traffic atomically by changing a Service selector.",
    requirementsMd: `
## Brief
**web-blue** (v1, nginx 1.27) serves production in namespace **release** through Service **web**. Release v2 with a blue/green switch.

## Requirements
1. Deployment **web-green**: 2 replicas of \`nginx:1.28-alpine\`, labels \`app=web, version=green\`, serving ConfigMap **green-page** (already created) at \`/usr/share/nginx/html\`, with a readiness probe.
2. Verify green **before** it gets traffic (port-forward to a green Pod, or a temporary Service).
3. Switch Service **web** to green by changing its selector – one atomic change.
4. Keep blue deployed but scaled to **0**, so rollback is one selector change + scale.
5. Write \`/root/lab/ROLLBACK.md\` with the exact commands to roll back.
`,
    architecture: "Service web --selector app=web,version=green--> web-green (2 Pods)   |   web-blue (0 replicas, ready to scale back)",
    evaluationMd: "Green runs and serves; Service selects only green; blue exists at 0 replicas; a rollback runbook exists.",
    lab: {
      slug: "project-k8s-blue-green-release",
      title: "Project: Blue/green release",
      kind: "PROJECT",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 40,
      objective: "Release v2 with a zero-downtime blue/green switch.",
      conceptMd: "A Service routes to whatever its selector matches; changing the selector moves all traffic at once.",
      instructionsMd: "See the project brief.",
      environment: {
        cluster: single,
        setup: `kubectl create namespace release >/dev/null
kubectl -n release create configmap blue-page --from-literal=index.html='blue v1' >/dev/null
kubectl -n release create configmap green-page --from-literal=index.html='green v2' >/dev/null
${apply(`
apiVersion: apps/v1
kind: Deployment
metadata: { name: web-blue, namespace: release }
spec:
  replicas: 2
  selector: { matchLabels: { app: web, version: blue } }
  template:
    metadata: { labels: { app: web, version: blue } }
    spec:
      containers:
        - name: nginx
          image: ${IMG.nginx}
          readinessProbe: { httpGet: { path: /, port: 80 } }
          volumeMounts: [{ name: page, mountPath: /usr/share/nginx/html }]
      volumes: [{ name: page, configMap: { name: blue-page } }]
---
apiVersion: v1
kind: Service
metadata: { name: web, namespace: release }
spec:
  selector: { app: web, version: blue }
  ports: [{ port: 80 }]
`)}
${waitFor("web-blue", "release")}`,
      },
      tasks: [
        { title: "Green is up", description: "web-green runs v2.", rules: [deploymentReady("web-green", "release", 2), image("web-green", "release", IMG.nginxNext), field("deployment", "web-green", "release", "spec.template.spec.containers[0].readinessProbe", "exists", null, "green has a readiness probe")] },
        {
          title: "Traffic switched",
          description: "Service web selects green only.",
          rules: [
            field("service", "web", "release", "spec.selector.version", "equals", "green", "Service web selects version=green"),
            rule("k8s_service_endpoints", { name: "web", namespace: "release", min: 2 }, "web has 2 ready endpoints"),
            httpOk("http://web.release", "release", "Production serves green v2", { contains: "green v2" }),
          ],
        },
        { title: "Rollback ready", description: "Blue kept at 0 replicas; runbook written.", rules: [exists("deployment", "web-blue", "release"), field("deployment", "web-blue", "release", "spec.replicas", "equals", 0, "web-blue is scaled to 0"), rule("file_contains", { path: "/root/lab/ROLLBACK.md", pattern: "version.*blue", flags: "i" }, "ROLLBACK.md explains switching back to blue")] },
      ],
      skills: ["deployments", "services", "operations"],
    },
  },
  {
    slug: "k8s-helm-chart-environments",
    title: "Author a Helm chart for two environments",
    summary: "Create a chart from scratch, parameterize it, and run staging and production releases with different values behind the ingress controller.",
    requirementsMd: `
## Brief
Package the team's web app as a Helm chart and run it in two environments.

## Requirements
1. Create chart **team-app** in \`/root/lab/team-app\` (\`helm create team-app\` is a fine start). It must pass \`helm lint\`.
2. Default image: \`nginx\` tag \`1.27-alpine\` (set it in \`values.yaml\`, not with \`--set\`).
3. \`values-staging.yaml\`: 1 replica, Ingress enabled (class \`traefik\`) for host \`staging.team.local\`.
4. \`values-production.yaml\`: 3 replicas, Ingress enabled (class \`traefik\`) for host \`team.local\`, CPU/memory requests and limits.
5. Install release **team-app** into namespace **staging** and into namespace **production** with the matching values files.
6. Both hosts answer through \`localhost:8080\`.
`,
    architecture: "chart team-app ─┬─ release team-app (ns staging, values-staging.yaml) → Ingress staging.team.local\n                └─ release team-app (ns production, values-production.yaml) → Ingress team.local",
    evaluationMd: "Chart lints; both releases are deployed with the right replica counts, image, resources and ingress hosts; both hosts are served.",
    lab: {
      slug: "project-k8s-helm-chart-environments",
      title: "Project: Helm chart for two environments",
      kind: "PROJECT",
      difficulty: "HARD",
      stage: "ADVANCED",
      estimatedMinutes: 60,
      objective: "Ship one chart to two environments with different configuration.",
      conceptMd: "A chart's values.yaml is its interface; per-environment values files configure releases.",
      instructionsMd: "See the project brief.",
      environment: { cluster: withIngress, setup: waitTraefik },
      tasks: [
        {
          title: "A clean chart",
          description: "team-app lints and pins the image in values.yaml.",
          rules: [
            sh("helm lint /root/lab/team-app >/dev/null", "helm lint passes"),
            rule("file_contains", { path: "/root/lab/team-app/Chart.yaml", pattern: "^name:\\s*team-app\\s*$", flags: "m" }, "The chart is named team-app"),
            rule("file_contains", { path: "/root/lab/team-app/values.yaml", pattern: "tag:\\s*\"?1\\.27-alpine\"?", flags: "m" }, "values.yaml pins tag 1.27-alpine"),
          ],
        },
        {
          title: "Staging",
          description: "1 replica, staging.team.local.",
          rules: [rule("k8s_helm_release", { name: "team-app", namespace: "staging", chart: "team-app" }, "Release team-app is deployed in staging"), deploymentReady("team-app", "staging", 1), sh("curl -sf --max-time 5 -H 'Host: staging.team.local' http://localhost:8080/ | grep -qi 'welcome to nginx'", "staging.team.local is served")],
        },
        {
          title: "Production",
          description: "3 replicas with resources, team.local.",
          rules: [
            rule("k8s_helm_release", { name: "team-app", namespace: "production", chart: "team-app" }, "Release team-app is deployed in production"),
            deploymentReady("team-app", "production", 3),
            image("team-app", "production", IMG.nginx),
            field("deployment", "team-app", "production", "spec.template.spec.containers[0].resources.limits.memory", "exists", null, "Production sets memory limits"),
            sh("curl -sf --max-time 5 -H 'Host: team.local' http://localhost:8080/ | grep -qi 'welcome to nginx'", "team.local is served"),
          ],
        },
      ],
      skills: ["helm", "ingress"],
    },
  },
  {
    slug: "k8s-production-stack",
    title: "Production-ready stack on a multi-node cluster",
    summary: "Combine everything: tenancy limits, stateful storage, spread and protected replicas, autoscaling, network segmentation and ingress – on a three-node cluster.",
    requirementsMd: `
## Brief
Run the shop in namespace **shop-prod** on the three-node cluster the way you would in production.

## Requirements
**Tenancy** – ResourceQuota **shop-quota** (at most 20 Pods) and LimitRange **shop-defaults** with default container limits.

**Data** – StatefulSet **redis** (1 replica, \`redis:7.4-alpine\`, headless Service **redis** on 6379, volumeClaimTemplate **data** 256Mi on local-path).

**Web tier** – Deployment **web** (\`nginx:1.27-alpine\`, Pod label \`app=web\`):
- at least 3 replicas spread across **all three nodes**,
- readiness and liveness probes, CPU request (needed for autoscaling),
- \`allowPrivilegeEscalation: false\`.
Service **web** (port 80).

**Resilience** – PodDisruptionBudget **web** with \`minAvailable: 2\`; HorizontalPodAutoscaler **web**: 3–6 replicas at 60% CPU.

**Network segmentation** – default-deny ingress for the namespace; **web** reachable only from the ingress controller (namespace \`kube-system\`); **redis** reachable only from \`app=web\` on 6379.

**Edge** – Ingress **web** for host \`shop.prod.local\` (class traefik).
`,
    architecture: "Traefik (kube-system) → Ingress shop.prod.local → Service web → web ×3 (one per node, PDB, HPA) → redis-0 (StatefulSet + PVC); NetworkPolicies: default deny, kube-system→web:80, web→redis:6379",
    evaluationMd: "Each requirement is checked against the live cluster, including real traffic through the ingress controller and network policy probes.",
    lab: {
      slug: "project-k8s-production-stack",
      title: "Project: Production-ready stack",
      kind: "PROJECT",
      difficulty: "EXPERT",
      stage: "EXPERT",
      estimatedMinutes: 120,
      objective: "Build a production-grade deployment on a multi-node cluster.",
      conceptMd: "Production readiness is many small guarantees that together survive failures, load and attackers.",
      instructionsMd: "See the project brief. The cluster has three nodes and Traefik on localhost:8080.",
      environment: { cluster: { profile: "multi", ingress: true }, setup: `kubectl create namespace shop-prod >/dev/null\n${waitTraefik}` },
      tasks: [
        {
          title: "Tenancy",
          description: "Quota and defaults.",
          rules: [field("resourcequota", "shop-quota", "shop-prod", "spec.hard.pods", "lte", "20", "Quota caps Pods at 20 or fewer"), field("limitrange", "shop-defaults", "shop-prod", "spec.limits[type=Container].default.memory", "exists", null, "LimitRange sets default memory limits")],
        },
        {
          title: "Data tier",
          description: "redis StatefulSet with storage.",
          rules: [rule("k8s_workload_ready", { kind: "statefulset", name: "redis", namespace: "shop-prod" }, "StatefulSet redis is ready"), field("service", "redis", "shop-prod", "spec.clusterIP", "equals", "None", "Service redis is headless"), rule("k8s_pvc_bound", { name: "data-redis-0", namespace: "shop-prod" }, "PVC data-redis-0 is Bound")],
        },
        {
          title: "Web tier",
          description: "Spread, probed, hardened.",
          rules: [
            field("deployment", "web", "shop-prod", "status.readyReplicas", "gte", 3, "web has at least 3 ready replicas"),
            rule("k8s_pods_spread", { namespace: "shop-prod", selector: "app=web", minNodes: 3 }, "web runs on all three nodes"),
            field("deployment", "web", "shop-prod", "spec.template.spec.containers[0].readinessProbe", "exists", null, "Readiness probe"),
            field("deployment", "web", "shop-prod", "spec.template.spec.containers[0].livenessProbe", "exists", null, "Liveness probe"),
            field("deployment", "web", "shop-prod", "spec.template.spec.containers[0].securityContext.allowPrivilegeEscalation", "equals", false, "allowPrivilegeEscalation is false"),
          ],
        },
        {
          title: "Resilience",
          description: "PDB and HPA.",
          rules: [
            field("poddisruptionbudget", "web", "shop-prod", "spec.minAvailable", "equals", 2, "PDB web keeps 2 available"),
            field("horizontalpodautoscaler", "web", "shop-prod", "spec.minReplicas", "equals", 3, "HPA minimum 3"),
            field("horizontalpodautoscaler", "web", "shop-prod", "spec.maxReplicas", "equals", 6, "HPA maximum 6"),
            field("horizontalpodautoscaler", "web", "shop-prod", "spec.metrics[0].resource.target.averageUtilization", "equals", 60, "HPA targets 60% CPU"),
          ],
        },
        {
          title: "Segmentation",
          description: "Only the intended flows work.",
          rules: [
            blocked("http://web.shop-prod", "shop-prod", { app: "intruder" }, "Random Pods in shop-prod cannot reach web"),
            rule("k8s_pod_exec", { namespace: "shop-prod", selector: "app=web", command: ["sh", "-c", "printf 'PING\\r\\n' | nc -w 3 redis-0.redis 6379"], contains: "PONG" }, "web can reach redis on 6379"),
          ],
        },
        { title: "Edge", description: "shop.prod.local through Traefik.", rules: [sh("curl -sf --max-time 5 -H 'Host: shop.prod.local' http://localhost:8080/ | grep -qi 'welcome to nginx'", "shop.prod.local is served through the ingress controller (and the policy allows it)")] },
      ],
      skills: ["operations", "network-policy", "autoscaling", "stateful", "scheduling", "reliability"],
    },
  },
];

/** Free-form Kubernetes sandbox (no module, excluded from progress metrics). */
export const k8sSandbox: LabSpec = {
  slug: "kubernetes-sandbox",
  title: "Kubernetes sandbox",
  difficulty: "EASY",
  stage: "BEGINNER",
  estimatedMinutes: 60,
  objective: "Experiment freely with a private Kubernetes cluster.",
  conceptMd: "No tasks and no restrictions beyond the environment's resource limits. Deploy, break and inspect anything – then watch it in the Cluster Playground.",
  instructionsMd: `
Ideas:
- Recreate a lab from memory, then compare with \`kubectl get all -A\` in the **Cluster** tab.
- \`helm create demo && helm install demo ./demo\` and read every generated template.
- Watch the control loop: \`kubectl get events -A -w\` in one tab while you delete Pods in another.
`,
  environment: { cluster: single },
  tasks: [
    {
      title: "Your cluster is up",
      description: "Nothing to do – this check just confirms the cluster works.",
      rules: [rule("command_succeeds", { command: "kubectl get --raw /readyz >/dev/null" }, "Your private cluster's API server is ready")],
    },
  ],
  skills: [],
};

