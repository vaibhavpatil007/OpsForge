import { rule, type ModuleSpec } from "../types";

export const level9: ModuleSpec = {
  slug: "docker-production",
  title: "Docker in Production and DevOps",
  summary: "CI/CD image pipelines, registries, reverse proxies, zero-downtime releases, monitoring, and how Docker maps to Kubernetes.",
  stage: "EXPERT",
  levelNumber: 9,
  topics: [
    "Docker in CI/CD", "GitHub Actions integration", "Container image pipelines", "Registry management",
    "Production deployment", "Container monitoring", "Container logging", "Image security",
    "Deployment strategies", "Zero-downtime deployments", "Docker with reverse proxies",
    "Docker with databases", "Docker with cloud infrastructure", "Docker troubleshooting in production",
    "From Docker to Kubernetes",
  ],
  lessons: [
    {
      slug: "image-pipelines",
      title: "Container image pipelines and GitHub Actions",
      estimatedMinutes: 9,
      contentMd: `
A production image pipeline: **lint → build → test → scan → tag → push → deploy**.

~~~yaml
# .github/workflows/docker.yml
name: image
on: { push: { branches: [main] } }
permissions: { contents: read, packages: write }
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: docker/setup-buildx-action@v3
      - uses: docker/login-action@v3
        with: { registry: ghcr.io, username: \${{ github.actor }}, password: \${{ secrets.GITHUB_TOKEN }} }
      - uses: docker/metadata-action@v5
        id: meta
        with: { images: ghcr.io/\${{ github.repository }}, tags: "type=sha\\ntype=ref,event=branch" }
      - uses: docker/build-push-action@v6
        with:
          push: true
          tags: \${{ steps.meta.outputs.tags }}
          cache-from: type=gha
          cache-to: type=gha,mode=max
~~~

Tagging rules: immutable tags (git SHA, semver) for deployments; moving tags (\`main\`, \`latest\`) only for convenience. Scan before push, sign images (cosign) and keep registry retention policies so old tags don't pile up.
`,
    },
    {
      slug: "zero-downtime-proxies",
      title: "Reverse proxies and zero-downtime deployments",
      estimatedMinutes: 8,
      contentMd: `
A reverse proxy (Nginx, Traefik, Caddy, HAProxy) is the only published container. It terminates TLS and routes to app containers over an internal network by **name**.

Strategies:
- **Rolling** – replace instances gradually (Swarm/Kubernetes default).
- **Blue/green** – run the new version next to the old one, switch the proxy, keep the old one for instant rollback.
- **Canary** – route a small share of traffic to the new version first.

Blue/green with Nginx: point \`proxy_pass\` at the green upstream, \`nginx -t\` to validate, \`nginx -s reload\` – existing connections finish on old workers, new ones go to green. No dropped requests.
`,
    },
    {
      slug: "monitoring-production",
      title: "Monitoring, logging and troubleshooting in production",
      estimatedMinutes: 7,
      contentMd: `
- **Metrics**: \`docker stats\`, cAdvisor → Prometheus → Grafana; the engine also exposes Prometheus metrics (\`"metrics-addr"\` in daemon.json).
- **Logs**: ship stdout/stderr through a logging driver or an agent (Fluent Bit, Vector, Promtail) – never write logs to files inside containers.
- **Health**: health checks + restart policies + an orchestrator that acts on them.
- **Troubleshooting order**: \`docker ps -a\` (state, restarts) → \`docker logs\` → \`docker inspect\` (exit code, OOMKilled, health log, mounts, networks) → \`docker events\` → \`docker exec\` into the container → host resources (\`df -h\`, \`docker system df\`).
- **Databases in containers**: fine with named volumes, resource limits, backups and health checks; managed databases remove that operational load.
`,
    },
    {
      slug: "docker-to-kubernetes",
      title: "From Docker to Kubernetes",
      estimatedMinutes: 8,
      contentMd: `
Everything you learned maps onto Kubernetes:

| Docker | Kubernetes |
|---|---|
| container | container inside a **Pod** (pods can hold several) |
| \`docker service\` / replicas | **Deployment** + ReplicaSet |
| published port / routing mesh | **Service** (ClusterIP / NodePort / LoadBalancer), **Ingress** |
| user-defined network DNS | cluster DNS (\`svc.namespace.svc.cluster.local\`) |
| named volume | **PersistentVolumeClaim** |
| \`docker secret\` / config | **Secret** / **ConfigMap** |
| health check | liveness / readiness / startup **probes** |
| Compose / stack file | manifests, Helm charts, Kustomize |

### Runtimes – an important distinction
- **Docker Engine** = \`dockerd\` + CLI + Compose/Buildx, using **containerd** underneath.
- **Kubernetes** never needed Docker itself. The kubelet talks to any runtime implementing the **CRI** (Container Runtime Interface): **containerd** (via its CRI plugin) or **CRI-O**.
- *dockershim*, the adapter that let the kubelet drive Docker Engine, was **removed in Kubernetes 1.24**. Images you build with Docker are standard **OCI images** and run unchanged on containerd or CRI-O.

So: build and test with Docker; run on Kubernetes with containerd. The Kubernetes domain in DockerLab's Technology Academy is planned as a future track.
`,
    },
  ],
  labs: [
    {
      slug: "nginx-reverse-proxy",
      title: "Configure an Nginx reverse proxy with blue/green switch",
      difficulty: "HARD",
      stage: "EXPERT",
      estimatedMinutes: 25,
      objective: "Route traffic through a proxy and switch versions with zero downtime.",
      conceptMd: "Only the proxy is published; app versions sit on an internal network and are switched with a config reload.",
      instructionsMd: `
Images \`shop:blue\` and \`shop:green\` exist (each answers with its color).

1. Create network **edge**. Run **app-blue** (\`shop:blue\`) and **app-green** (\`shop:green\`) on it without publishing ports.
2. Run \`nginx:alpine\` as **proxy** on edge, published on **8080**, with \`/root/lab/proxy/default.conf\` mounted as \`/etc/nginx/conf.d/default.conf\`, proxying to **app-blue**.
3. Switch to green **without restarting the container**: edit the config, \`docker exec proxy nginx -t\`, \`docker exec proxy nginx -s reload\`.
`,
      environment: {
        setup: `
for c in blue green; do
  mkdir -p /tmp/shop-$c
  printf 'FROM nginx:alpine\\nRUN echo "shop version: %s" > /usr/share/nginx/html/index.html\\n' "$c" > /tmp/shop-$c/Dockerfile
  docker build -q -t shop:$c /tmp/shop-$c >/dev/null
done
mkdir -p /root/lab/proxy
cat > /root/lab/proxy/default.conf <<'EOF'
server {
  listen 80;
  location / {
    # TODO: proxy to the right upstream
    return 503 "proxy not configured\\n";
  }
}
EOF
`,
      },
      tasks: [
        {
          title: "Topology",
          description: "Apps and proxy on edge; only the proxy is published.",
          rules: [
            rule("container_on_network", { name: "app-blue", network: "edge" }, "app-blue on edge"),
            rule("container_on_network", { name: "app-green", network: "edge" }, "app-green on edge"),
            rule("container_on_network", { name: "proxy", network: "edge" }, "proxy on edge"),
            rule("container_port", { name: "proxy", containerPort: 80, hostPort: 8080 }, "proxy published on 8080"),
            rule("command_succeeds", { command: "[ -z \"$(docker port app-blue)\" ] && [ -z \"$(docker port app-green)\" ]" }, "App containers publish no ports"),
          ],
        },
        {
          title: "Switched to green",
          description: "Traffic reaches green via a reload, not a restart.",
          rules: [
            rule("http_ok", { url: "http://localhost:8080", contains: "shop version: green" }, "localhost:8080 serves green"),
            rule("container_log_contains", { name: "proxy", text: "SIGHUP" }, "nginx was reloaded (nginx -s reload)", "Reload with docker exec proxy nginx -s reload instead of restarting."),
          ],
        },
      ],
      skills: ["production", "networking"],
    },
    {
      slug: "local-image-pipeline",
      title: "Build an image pipeline",
      difficulty: "HARD",
      stage: "EXPERT",
      estimatedMinutes: 25,
      objective: "Automate build → test → tag → push with immutable tags, and write the equivalent GitHub Actions workflow.",
      conceptMd: "A pipeline is a script with gates: if tests fail, nothing is pushed.",
      instructionsMd: `
\`/root/lab/app\` is a git repository with a Node.js service and a test script (\`npm test\` style, no dependencies).

1. Run a local registry **registry** on port 5000.
2. Write \`/root/lab/app/ci.sh\` that:
   - builds the image,
   - runs the tests **inside** the built image (\`node test.js\`) and stops on failure,
   - tags it \`localhost:5000/shop/api:<short git SHA>\` and \`…:main\`,
   - pushes both tags.
3. Run it.
4. Write \`/root/lab/app/.github/workflows/docker.yml\` that does the same on GitHub using \`docker/build-push-action\`. (It is validated for content here; it runs for real when you push the repo to GitHub in Project 7.)
`,
      environment: {
        files: {
          "app/server.js": "const http = require('http');\nconst add = require('./lib');\nhttp.createServer((q, r) => r.end(JSON.stringify({ sum: add(2, 3) }))).listen(3000);\n",
          "app/lib.js": "module.exports = (a, b) => a + b;\n",
          "app/test.js": "const assert = require('assert');\nconst add = require('./lib');\nassert.strictEqual(add(2, 3), 5);\nconsole.log('tests passed');\n",
          "app/Dockerfile": "FROM node:20-alpine\nWORKDIR /app\nCOPY . .\nUSER node\nCMD [\"node\", \"server.js\"]\n",
        },
        setup: "cd /root/lab/app && git init -q && git config user.email lab@dockerlab.local && git config user.name lab && git add . && git commit -qm 'initial commit'",
      },
      tasks: [
        {
          title: "Pipeline pushed images",
          description: "Both tags are in the registry.",
          rules: [
            rule("file_exists", { path: "/root/lab/app/ci.sh" }, "ci.sh exists"),
            rule("command_succeeds", { command: "SHA=$(git -C /root/lab/app rev-parse --short HEAD); curl -sf localhost:5000/v2/shop/api/tags/list | jq -e --arg s \"$SHA\" '.tags | index($s) and index(\"main\")'" }, "Registry has shop/api tagged with the git SHA and main"),
          ],
        },
        {
          title: "GitHub Actions workflow",
          description: "Workflow builds and pushes with buildx.",
          rules: [
            rule("file_contains", { path: "/root/lab/app/.github/workflows/docker.yml", pattern: "docker/build-push-action" }, "Workflow uses docker/build-push-action"),
            rule("file_contains", { path: "/root/lab/app/.github/workflows/docker.yml", pattern: "docker/login-action" }, "Workflow logs in to a registry"),
          ],
        },
      ],
      skills: ["ci-cd", "registries"],
    },
    {
      slug: "health-monitoring",
      title: "Implement application health monitoring",
      difficulty: "MEDIUM",
      stage: "EXPERT",
      estimatedMinutes: 20,
      objective: "Make a stack observable: health checks, restart policies and a status report.",
      conceptMd: "Healthy status, restart counts and events are the first signals during an incident.",
      instructionsMd: `
1. In \`/root/lab/monitored/compose.yaml\`, give **web** a health check and the \`unless-stopped\` restart policy. Start the project as **monitored**.
2. Write \`/root/lab/monitored/status.sh\` that prints one line per running container: \`name health restarts\` (use \`docker inspect\` format strings). Make it executable.
`,
      environment: {
        files: { "monitored/compose.yaml": "services:\n  web:\n    image: nginx:alpine\n    ports: [\"8087:80\"]\n" },
      },
      tasks: [
        {
          title: "Healthy, self-restarting service",
          description: "monitored-web-1 is healthy with a restart policy.",
          rules: [
            rule("container_health", { name: "monitored-web-1", status: "healthy" }, "monitored-web-1 is healthy"),
            rule("container_restart_policy", { name: "monitored-web-1", policy: "unless-stopped" }, "Restart policy is unless-stopped"),
          ],
        },
        { title: "Status report", description: "status.sh reports health.", rules: [rule("command_succeeds", { command: "test -x /root/lab/monitored/status.sh && /root/lab/monitored/status.sh | grep -q 'monitored-web-1.*healthy'" }, "status.sh prints monitored-web-1 as healthy")] },
      ],
      skills: ["production", "reliability"],
    },
  ],
};
