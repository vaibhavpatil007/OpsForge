import { rule, type ProjectSpec } from "../types";
import { notesApiFiles, tcpHealthApiFiles } from "./starter-files";

const MB = 1024 * 1024;

const reactFrontend: Record<string, string> = {
  "fullstack/web/package.json": JSON.stringify(
    {
      name: "notes-web",
      private: true,
      version: "1.0.0",
      type: "module",
      scripts: { dev: "vite", build: "vite build" },
      dependencies: { react: "^18.3.1", "react-dom": "^18.3.1" },
      devDependencies: { vite: "^5.4.10", "@vitejs/plugin-react": "^4.3.3" },
    },
    null,
    2,
  ) + "\n",
  "fullstack/web/vite.config.js": "import { defineConfig } from 'vite';\nimport react from '@vitejs/plugin-react';\n\nexport default defineConfig({ plugins: [react()] });\n",
  "fullstack/web/index.html": "<!doctype html>\n<html lang=\"en\">\n  <head><meta charset=\"UTF-8\" /><title>Notes</title></head>\n  <body>\n    <div id=\"root\"></div>\n    <script type=\"module\" src=\"/src/main.jsx\"></script>\n  </body>\n</html>\n",
  "fullstack/web/src/main.jsx": "import React from 'react';\nimport { createRoot } from 'react-dom/client';\nimport App from './App.jsx';\n\ncreateRoot(document.getElementById('root')).render(<App />);\n",
  "fullstack/web/src/App.jsx": `import { useEffect, useState } from 'react';

export default function App() {
  const [notes, setNotes] = useState([]);
  const [text, setText] = useState('');
  const load = () => fetch('/api/notes').then((r) => r.json()).then(setNotes).catch(() => setNotes([]));
  useEffect(load, []);
  const add = async (e) => {
    e.preventDefault();
    await fetch('/api/notes', { method: 'POST', body: text });
    setText('');
    load();
  };
  return (
    <main style={{ fontFamily: 'system-ui', maxWidth: 560, margin: '40px auto' }}>
      <h1>Notes</h1>
      <form onSubmit={add}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a note" />
        <button>Add</button>
      </form>
      <ul>{notes.map((n) => <li key={n._id}>{n.text}</li>)}</ul>
    </main>
  );
}
`,
  "fullstack/web/nginx.conf": "server {\n  listen 80;\n  root /usr/share/nginx/html;\n  location / {\n    try_files $uri /index.html;\n  }\n  # TODO: forward /api/ to the api service (strip the /api prefix)\n}\n",
};

export const projects: ProjectSpec[] = [
  {
    slug: "containerize-node-app",
    title: "Containerize a Node.js application",
    summary: "Take a plain Node.js service to a production-quality image and a running container.",
    requirementsMd: `
- Image \`todo-api:1.0\` built from \`/root/lab/todo-api\`.
- Small Alpine base, dependency-first layer order, \`.dockerignore\`.
- Runs as a **non-root** user.
- Image-level **HEALTHCHECK** against \`/health\`.
- Container **todo-api** on port **3000**, restart policy \`unless-stopped\`, healthy.
`,
    architecture: "browser ──HTTP :3000──▶ [todo-api container: node server.js]",
    evaluationMd: "Image builds, runs non-root, reports healthy, answers on :3000 and restarts automatically.",
    lab: {
      slug: "project-containerize-node-app",
      title: "Project 1 · Containerize a Node.js application",
      kind: "PROJECT",
      difficulty: "MEDIUM",
      stage: "BEGINNER",
      estimatedMinutes: 40,
      objective: "Produce a production-quality container for a Node.js service.",
      conceptMd: "Combines Dockerfile authoring, non-root users, health checks and restart policies.",
      instructionsMd: "See the project requirements. The source is in `/root/lab/todo-api`.",
      environment: {
        files: {
          "todo-api/package.json": JSON.stringify({ name: "todo-api", version: "1.0.0", main: "server.js" }, null, 2) + "\n",
          "todo-api/server.js": "const http = require('http');\nconst todos = [{ id: 1, title: 'learn docker', done: false }];\nhttp.createServer((req, res) => {\n  res.setHeader('content-type', 'application/json');\n  if (req.url === '/health') return res.end(JSON.stringify({ status: 'ok' }));\n  if (req.url === '/todos') return res.end(JSON.stringify(todos));\n  res.statusCode = 404; res.end('{}');\n}).listen(3000, () => console.log('todo-api on 3000'));\n",
        },
      },
      tasks: [
        {
          title: "Production image",
          description: "Small, non-root, with a health check.",
          rules: [
            rule("image_exists", { ref: "todo-api:1.0" }, "todo-api:1.0 exists"),
            rule("image_size_max", { ref: "todo-api:1.0", bytes: 250 * MB }, "Image is under 250 MB"),
            rule("image_user", { ref: "todo-api:1.0", nonRoot: true }, "Image runs as non-root"),
            rule("command_succeeds", { command: "docker image inspect -f '{{json .Config.Healthcheck}}' todo-api:1.0 | grep -q Test" }, "Image defines a HEALTHCHECK"),
            rule("file_contains", { path: "/root/lab/todo-api/.dockerignore", pattern: "node_modules" }, ".dockerignore present"),
          ],
        },
        {
          title: "Running service",
          description: "Healthy, restartable, reachable.",
          rules: [
            rule("container_health", { name: "todo-api", status: "healthy" }, "todo-api is healthy"),
            rule("container_restart_policy", { name: "todo-api", policy: "unless-stopped" }, "Restart policy unless-stopped"),
            rule("http_ok", { url: "http://localhost:3000/todos", contains: "learn docker" }, "GET /todos works"),
          ],
        },
      ],
      skills: ["dockerfile", "security", "reliability"],
    },
  },
  {
    slug: "react-node-mongo",
    title: "Deploy a React + Node.js + MongoDB application",
    summary: "A three-tier app: React SPA served by Nginx, Node.js API, MongoDB with persistence.",
    requirementsMd: `
- **web**: multi-stage Dockerfile – build the Vite/React app with \`node:20-alpine\`, serve \`dist/\` with \`nginx:alpine\`; Nginx forwards \`/api/\` to the api service. Published on **8080**.
- **api**: the provided Node.js API (\`/root/lab/fullstack/api\`), not published.
- **mongo**: \`mongo:7\`, named volume, health check; api waits for it.
- Compose project **fullstack**.
`,
    architecture: "browser ─:8080─▶ [web: nginx + React build] ─/api/─▶ [api: node] ──▶ [mongo] ◀── volume mongo-data",
    evaluationMd: "SPA loads on :8080, /api/health through the proxy reports db up, data is in a named volume, only web is published.",
    lab: {
      slug: "project-react-node-mongo",
      title: "Project 2 · React + Node.js + MongoDB",
      kind: "PROJECT",
      difficulty: "HARD",
      stage: "INTERMEDIATE",
      estimatedMinutes: 60,
      objective: "Ship a three-tier application with Compose.",
      conceptMd: "Multi-stage frontend builds, reverse proxying and service discovery in Compose.",
      instructionsMd: "Source is in `/root/lab/fullstack/{web,api}`. Write `web/Dockerfile`, complete `web/nginx.conf`, and write `fullstack/compose.yaml`.",
      environment: { files: { ...reactFrontend, ...notesApiFiles("fullstack/api") } },
      tasks: [
        {
          title: "Stack up",
          description: "All three services run in project fullstack.",
          rules: [
            rule("compose_service_running", { project: "fullstack", service: "web" }, "web running"),
            rule("compose_service_running", { project: "fullstack", service: "api" }, "api running"),
            rule("compose_service_running", { project: "fullstack", service: "mongo" }, "mongo running"),
            rule("command_succeeds", { command: "docker inspect -f '{{json .Mounts}}' $(docker compose -p fullstack ps -q mongo) | grep -q '\"Type\":\"volume\"'" }, "mongo stores data in a named volume"),
          ],
        },
        {
          title: "End to end",
          description: "SPA and API work through the web tier.",
          rules: [
            rule("http_ok", { url: "http://localhost:8080/", contains: "<div id=\"root\">" }, "React app served on 8080"),
            rule("http_ok", { url: "http://localhost:8080/api/health", contains: "\"db\":\"up\"" }, "/api/health via the proxy reports db up"),
            rule("file_contains", { path: "/root/lab/fullstack/web/Dockerfile", pattern: "FROM[\\s\\S]+FROM", flags: "i" }, "web uses a multi-stage build"),
          ],
        },
      ],
      skills: ["compose", "dockerfile", "networking"],
    },
  },
  {
    slug: "wordpress-mysql",
    title: "Deploy a WordPress + MySQL environment",
    summary: "A persistent, health-gated WordPress deployment with secrets in an env file.",
    requirementsMd: `
- Compose project **wp** in \`/root/lab/wp\`.
- Credentials in \`/root/lab/wp/.env\`, referenced by interpolation – **no passwords in compose.yaml**.
- **db** (\`mysql:8.4\`) with volume and health check; **wordpress** waits for healthy db and keeps uploads in a volume (\`/var/www/html/wp-content\`).
- WordPress on **8085**; db not published.
`,
    architecture: "browser ─:8085─▶ [wordpress] ──▶ [db: mysql] ; volumes: db-data, wp-content",
    evaluationMd: "Services healthy, two named volumes, no secrets in compose.yaml, db unpublished.",
    lab: {
      slug: "project-wordpress-mysql",
      title: "Project 3 · WordPress + MySQL",
      kind: "PROJECT",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 40,
      objective: "Run a stateful CMS the right way.",
      conceptMd: "Variable interpolation, health-gated dependencies and volumes.",
      instructionsMd: "Create `/root/lab/wp/compose.yaml` and `/root/lab/wp/.env` according to the requirements.",
      environment: { setup: "mkdir -p /root/lab/wp" },
      tasks: [
        {
          title: "Deployment",
          description: "Healthy, persistent stack.",
          rules: [
            rule("compose_service_running", { project: "wp", service: "db" }, "db running"),
            rule("compose_service_running", { project: "wp", service: "wordpress" }, "wordpress running"),
            rule("command_succeeds", { command: "[ \"$(docker inspect -f '{{.State.Health.Status}}' $(docker compose -p wp ps -q db))\" = healthy ]" }, "db is healthy"),
            rule("command_succeeds", { command: "[ $(docker volume ls -q --filter label=com.docker.compose.project=wp | wc -l) -ge 2 ]" }, "At least two named volumes in project wp"),
            rule("http_ok", { url: "http://localhost:8085", status: [200, 302] }, "WordPress answers on 8085"),
          ],
        },
        {
          title: "Configuration hygiene",
          description: "Secrets in .env, db private.",
          rules: [
            rule("file_contains", { path: "/root/lab/wp/compose.yaml", pattern: "\\$\\{" }, "compose.yaml uses variable interpolation"),
            rule("command_succeeds", { command: "! grep -Eiq 'PASSWORD:\\s*[\"'\\'']?[A-Za-z0-9]' /root/lab/wp/compose.yaml" }, "No literal passwords in compose.yaml"),
            rule("command_succeeds", { command: "[ -z \"$(docker port $(docker compose -p wp ps -q db))\" ]" }, "db publishes no ports"),
          ],
        },
      ],
      skills: ["compose", "storage", "security"],
    },
  },
  {
    slug: "microservices",
    title: "Build a multi-container microservices application",
    summary: "API gateway, two services, a datastore and segmented networks.",
    requirementsMd: `
In \`/root/lab/micro\` (project **micro**):
- **gateway** (\`nginx:alpine\`, port **8000**): \`/users\` → users service, \`/orders\` → orders service.
- **users** and **orders**: build from the provided directories. orders calls users via \`USERS_URL\` and checks redis via \`DB_HOST\`/\`DB_PORT\`.
- **redis**: \`redis:7-alpine\`.
- Networks: \`edge\` (gateway, users, orders) and \`data\` (orders, redis; **internal**). users and gateway must not be on \`data\`.
`,
    architecture: "client ─:8000─▶ [gateway] ─edge─▶ [users] , [orders] ─data(internal)─▶ [redis]",
    evaluationMd: "Gateway routes both paths, orders reaches users and redis, data network is internal and isolated.",
    lab: {
      slug: "project-microservices",
      title: "Project 4 · Microservices application",
      kind: "PROJECT",
      difficulty: "HARD",
      stage: "ADVANCED",
      estimatedMinutes: 60,
      objective: "Design network segmentation for a small microservice system.",
      conceptMd: "Gateway pattern, service discovery, network segmentation.",
      instructionsMd: "Write `gateway.conf` and `compose.yaml` in `/root/lab/micro`.",
      environment: {
        files: {
          "micro/users/server.js": "const http = require('http');\nconst users = [{ id: 1, name: 'alice' }, { id: 2, name: 'bob' }];\nhttp.createServer((req, res) => {\n  res.setHeader('content-type', 'application/json');\n  res.end(JSON.stringify(users));\n}).listen(4001, () => console.log('users on 4001'));\n",
          "micro/users/Dockerfile": "FROM node:20-alpine\nWORKDIR /app\nCOPY server.js .\nUSER node\nCMD [\"node\", \"server.js\"]\n",
          "micro/orders/server.js": `const http = require('http');
const net = require('net');
const USERS_URL = process.env.USERS_URL || 'http://users:4001';
const DB_HOST = process.env.DB_HOST || 'redis';
const DB_PORT = Number(process.env.DB_PORT || 6379);
const dbUp = () => new Promise((ok) => { const s = net.connect({ host: DB_HOST, port: DB_PORT, timeout: 1500 }, () => { s.destroy(); ok(true); }); s.on('error', () => ok(false)); s.on('timeout', () => { s.destroy(); ok(false); }); });
const getUsers = () => new Promise((ok) => http.get(USERS_URL, (r) => { let b = ''; r.on('data', (c) => (b += c)); r.on('end', () => { try { ok(JSON.parse(b)); } catch { ok([]); } }); }).on('error', () => ok([])));
http.createServer(async (req, res) => {
  const [users, db] = await Promise.all([getUsers(), dbUp()]);
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ orders: users.map((u, i) => ({ id: 100 + i, customer: u.name })), db: db ? 'up' : 'down' }));
}).listen(4002, () => console.log('orders on 4002'));
`,
          "micro/orders/Dockerfile": "FROM node:20-alpine\nWORKDIR /app\nCOPY server.js .\nUSER node\nCMD [\"node\", \"server.js\"]\n",
        },
      },
      tasks: [
        {
          title: "Routing",
          description: "Gateway serves both services.",
          rules: [
            rule("http_ok", { url: "http://localhost:8000/users", contains: "alice" }, "/users via gateway"),
            rule("http_ok", { url: "http://localhost:8000/orders", contains: "\"db\":\"up\"" }, "/orders via gateway, with users data and redis up"),
            rule("http_ok", { url: "http://localhost:8000/orders", contains: "alice" }, "orders got customers from users"),
          ],
        },
        {
          title: "Segmentation",
          description: "data network is internal and only holds orders and redis.",
          rules: [
            rule("network_internal", { name: "micro_data", internal: true }, "micro_data is internal"),
            rule("network_container_count", { name: "micro_data", count: 2 }, "Exactly 2 containers on micro_data"),
            rule("command_succeeds", { command: "! docker inspect -f '{{json .NetworkSettings.Networks}}' $(docker compose -p micro ps -q gateway) | grep -q micro_data" }, "gateway is not on micro_data"),
          ],
        },
      ],
      skills: ["compose", "networking", "security"],
    },
  },
  {
    slug: "nginx-reverse-proxy-tls",
    title: "Configure an Nginx reverse proxy with TLS",
    summary: "TLS termination, HTTP→HTTPS redirect and path-based routing in front of two services.",
    requirementsMd: `
In \`/root/lab/edge\` (project **edge**):
- Generate a self-signed certificate for \`localhost\` with openssl into \`/root/lab/edge/certs\`.
- **proxy** (\`nginx:alpine\`): port **8000** redirects (301) to https; port **8443** terminates TLS; \`/\` → **web**, \`/api/\` → **api**.
- **web**: \`nginx:alpine\` serving \`/root/lab/edge/site\`. **api**: build from \`/root/lab/edge/api\` (port 3000).
- Only proxy publishes ports.
`,
    architecture: "client ─:8000 (301)─▶ ─:8443 TLS─▶ [proxy] ─▶ / [web] , /api/ [api]",
    evaluationMd: "Redirect, TLS, both routes and single published entry point.",
    lab: {
      slug: "project-nginx-reverse-proxy",
      title: "Project 5 · Nginx reverse proxy with TLS",
      kind: "PROJECT",
      difficulty: "HARD",
      stage: "ADVANCED",
      estimatedMinutes: 45,
      objective: "Put a secure edge in front of an application.",
      conceptMd: "TLS termination and routing at a single entry point.",
      instructionsMd: "Create the certificate, `proxy.conf` and `compose.yaml` in `/root/lab/edge`.",
      environment: {
        files: {
          "edge/site/index.html": "<h1>Edge demo site</h1>\n",
          ...tcpHealthApiFiles("edge/api", "edge-api", 3000),
        },
      },
      tasks: [
        {
          title: "TLS edge",
          description: "Redirect and HTTPS.",
          rules: [
            rule("http_ok", { url: "http://localhost:8000/", status: [301, 308] }, "HTTP redirects to HTTPS"),
            rule("http_ok", { url: "https://localhost:8443/", insecure: true, contains: "Edge demo site" }, "HTTPS / serves the site"),
            rule("http_ok", { url: "https://localhost:8443/api/", insecure: true, contains: "edge-api ok" }, "HTTPS /api/ reaches the api"),
          ],
        },
        {
          title: "Single entry point",
          description: "Only the proxy publishes ports.",
          rules: [rule("command_succeeds", { command: "[ -z \"$(docker port $(docker compose -p edge ps -q web))\" ] && [ -z \"$(docker port $(docker compose -p edge ps -q api))\" ]" }, "web and api publish no ports")],
        },
      ],
      skills: ["production", "networking", "security"],
    },
  },
  {
    slug: "production-images",
    title: "Build and optimize production Docker images",
    summary: "Meet a production image policy: size budget, non-root, labels, health check, pinned base.",
    requirementsMd: `
Build \`prod-api:1.0\` from \`/root/lab/prod-api\` (Go) meeting the policy:
- under **20 MB**, multi-stage, statically compiled;
- non-root user;
- OCI labels \`org.opencontainers.image.source\` and \`org.opencontainers.image.version=1.0\`;
- base images pinned to a specific version (no \`latest\`);
- the app supports \`prod-api healthcheck\` – wire it as the image HEALTHCHECK;
- run as **prod-api** on **8095** → 8080 and become healthy.
`,
    architecture: "[build stage: golang] ──binary──▶ [runtime stage: minimal base] = prod-api:1.0",
    evaluationMd: "All policy checks pass on the built image and the running container.",
    lab: {
      slug: "project-production-images",
      title: "Project 6 · Production Docker images",
      kind: "PROJECT",
      difficulty: "HARD",
      stage: "ADVANCED",
      estimatedMinutes: 45,
      objective: "Satisfy a real image policy.",
      conceptMd: "Size, provenance, least privilege and health in one image.",
      instructionsMd: "Write `/root/lab/prod-api/Dockerfile`.",
      environment: {
        files: {
          "prod-api/go.mod": "module example.com/prodapi\n\ngo 1.22\n",
          "prod-api/main.go": `package main

import (
	"fmt"
	"net/http"
	"os"
)

func main() {
	if len(os.Args) > 1 && os.Args[1] == "healthcheck" {
		resp, err := http.Get("http://127.0.0.1:8080/health")
		if err != nil || resp.StatusCode != 200 {
			os.Exit(1)
		}
		os.Exit(0)
	}
	http.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) { fmt.Fprint(w, "ok") })
	http.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) { fmt.Fprint(w, "prod-api 1.0") })
	fmt.Println("listening on :8080")
	http.ListenAndServe(":8080", nil)
}
`,
        },
      },
      tasks: [
        {
          title: "Image policy",
          description: "prod-api:1.0 passes all checks.",
          rules: [
            rule("image_size_max", { ref: "prod-api:1.0", bytes: 20 * MB }, "Under 20 MB"),
            rule("image_user", { ref: "prod-api:1.0", nonRoot: true }, "Non-root user"),
            rule("image_label", { ref: "prod-api:1.0", key: "org.opencontainers.image.version", value: "1.0" }, "OCI version label = 1.0"),
            rule("image_label", { ref: "prod-api:1.0", key: "org.opencontainers.image.source" }, "OCI source label present"),
            rule("command_succeeds", { command: "awk 'toupper($1)==\"FROM\"{i=2; while ($i ~ /^--/) i++; img=$i; if (toupper($(i+1))==\"AS\") st[$(i+2)]=1; if (!(img in st) && img!=\"scratch\" && (img !~ /[:@]/ || img ~ /:latest$/)) bad=1} END{exit bad}' /root/lab/prod-api/Dockerfile" }, "All base images are pinned (no implicit or explicit latest)"),
            rule("command_succeeds", { command: "docker image inspect -f '{{json .Config.Healthcheck.Test}}' prod-api:1.0 | grep -q healthcheck" }, "HEALTHCHECK uses prod-api healthcheck"),
          ],
        },
        {
          title: "Running",
          description: "prod-api is healthy on 8095.",
          rules: [
            rule("container_health", { name: "prod-api", status: "healthy" }, "prod-api is healthy"),
            rule("http_ok", { url: "http://localhost:8095/", contains: "prod-api 1.0" }, "Serves on 8095"),
          ],
        },
      ],
      skills: ["image-optimization", "security", "dockerfile"],
    },
  },
  {
    slug: "github-actions-cicd",
    title: "Implement Docker CI/CD with GitHub Actions",
    summary: "A GitHub Actions workflow that builds, tests, scans and pushes images, plus a locally verified pipeline.",
    requirementsMd: `
In \`/root/lab/ci-project\` (a git repository):
- \`.github/workflows/docker.yml\` with jobs that: check out code, set up Buildx, run tests in the built image, scan with Trivy (\`aquasecurity/trivy-action\`), log in to GHCR and push with \`docker/build-push-action\`, tagging with the git SHA via \`docker/metadata-action\`, using GHA cache.
- The same flow verified locally with \`ci.sh\` against a local registry on port 5000 (tags: short SHA and \`main\`).

Push the repository to your own GitHub account to see the workflow run on GitHub; the lab validates the workflow's content and the local pipeline's real result.
`,
    architecture: "git push ─▶ GitHub Actions: build ─▶ test ─▶ scan ─▶ push (ghcr.io) ; local: ci.sh ─▶ localhost:5000",
    evaluationMd: "Workflow contains every stage; local pipeline pushed SHA-tagged image.",
    lab: {
      slug: "project-github-actions",
      title: "Project 7 · Docker CI/CD with GitHub Actions",
      kind: "PROJECT",
      difficulty: "HARD",
      stage: "EXPERT",
      estimatedMinutes: 50,
      objective: "Automate image delivery.",
      conceptMd: "Pipelines are gates: nothing untested or vulnerable gets pushed.",
      instructionsMd: "Work in `/root/lab/ci-project`.",
      environment: {
        files: {
          "ci-project/app.js": "const http = require('http');\nconst greet = require('./greet');\nhttp.createServer((q, r) => r.end(greet('ci'))).listen(3000);\n",
          "ci-project/greet.js": "module.exports = (n) => `hello ${n}`;\n",
          "ci-project/test.js": "const assert = require('assert');\nassert.strictEqual(require('./greet')('x'), 'hello x');\nconsole.log('ok');\n",
          "ci-project/Dockerfile": "FROM node:20-alpine\nWORKDIR /app\nCOPY . .\nUSER node\nCMD [\"node\", \"app.js\"]\n",
        },
        setup: "cd /root/lab/ci-project && git init -q -b main && git config user.email lab@dockerlab.local && git config user.name lab && git add . && git commit -qm init",
      },
      tasks: [
        {
          title: "Workflow",
          description: "All stages present.",
          rules: [
            rule("file_contains", { path: "/root/lab/ci-project/.github/workflows/docker.yml", pattern: "docker/setup-buildx-action" }, "Sets up Buildx"),
            rule("file_contains", { path: "/root/lab/ci-project/.github/workflows/docker.yml", pattern: "docker/metadata-action" }, "Generates tags with metadata-action"),
            rule("file_contains", { path: "/root/lab/ci-project/.github/workflows/docker.yml", pattern: "trivy" }, "Scans with Trivy"),
            rule("file_contains", { path: "/root/lab/ci-project/.github/workflows/docker.yml", pattern: "docker/build-push-action" }, "Pushes with build-push-action"),
            rule("file_contains", { path: "/root/lab/ci-project/.github/workflows/docker.yml", pattern: "type=gha" }, "Uses GitHub Actions cache"),
          ],
        },
        {
          title: "Local pipeline",
          description: "SHA-tagged image in the local registry.",
          rules: [rule("command_succeeds", { command: "SHA=$(git -C /root/lab/ci-project rev-parse --short HEAD); curl -sf localhost:5000/v2/ci-project/tags/list | jq -e --arg s \"$SHA\" '.tags | index($s) and index(\"main\")'" }, "localhost:5000/ci-project has SHA and main tags")],
        },
      ],
      skills: ["ci-cd", "registries", "security"],
    },
  },
  {
    slug: "swarm-multinode",
    title: "Deploy a multi-node Docker Swarm application",
    summary: "Form a three-node cluster, deploy a stack with placement constraints and survive a node failure.",
    requirementsMd: `
Three Docker engines – **manager**, **worker1**, **worker2** – run as nodes inside your lab (each is its own engine; use \`docker exec -it manager sh\` etc.).

- Initialize the swarm on **manager**, join both workers.
- Label worker1 and worker2 with \`tier=app\`.
- Deploy stack **demo** from \`/root/lab/demo-stack.yaml\` (copy it into manager): service **web** with **4** replicas constrained to \`node.labels.tier == app\`, and **visit** counter on manager only.
- Drain **worker2** and confirm all 4 web replicas still run on the remaining app node.
`,
    architecture: "[manager] ─ overlay ─ [worker1 tier=app] , [worker2 tier=app → drained]",
    evaluationMd: "Three-node cluster, constraints honored, drain handled.",
    lab: {
      slug: "project-swarm-multinode",
      title: "Project 8 · Multi-node Docker Swarm",
      kind: "PROJECT",
      difficulty: "EXPERT",
      stage: "EXPERT",
      estimatedMinutes: 60,
      objective: "Operate a real multi-node cluster.",
      conceptMd: "Placement constraints, node availability and rescheduling.",
      instructionsMd: "Node engines start automatically. Use `docker exec <node> docker …` or open a shell in a node.",
      environment: {
        tier: "vm",
        files: {
          "demo-stack.yaml": "services:\n  web:\n    image: nginx:alpine\n    deploy:\n      replicas: 4\n      # TODO: placement constraint\n  visit:\n    image: redis:7-alpine\n    deploy:\n      # TODO: run on the manager only\n",
        },
        setup: `
docker network create swarm-lab >/dev/null
for n in manager worker1 worker2; do
  docker run -d --privileged --name $n --hostname $n --network swarm-lab -e DOCKER_TLS_CERTDIR= docker:27-dind >/dev/null
done
for n in manager worker1 worker2; do
  for i in $(seq 1 60); do docker exec $n docker info >/dev/null 2>&1 && break; sleep 1; done
done
docker cp /root/lab/demo-stack.yaml manager:/demo-stack.yaml
`,
      },
      tasks: [
        {
          title: "Cluster",
          description: "3 nodes, labels set.",
          rules: [
            rule("command_succeeds", { command: "[ $(docker exec manager docker node ls -q | wc -l) -eq 3 ]" }, "Swarm has 3 nodes"),
            rule("command_succeeds", { command: "[ $(docker exec manager docker node ls --filter node.label=tier=app -q | wc -l) -eq 2 ]" }, "Two nodes labelled tier=app"),
          ],
        },
        {
          title: "Stack and failover",
          description: "Constraints honored after draining worker2.",
          rules: [
            rule("command_succeeds", { command: "docker exec manager docker service ls --filter name=demo_web --format '{{.Replicas}}' | grep -qx '4/4'" }, "demo_web runs 4/4 replicas"),
            rule("command_succeeds", { command: "[ \"$(docker exec manager docker node inspect worker2 -f '{{.Spec.Availability}}')\" = drain ]" }, "worker2 is drained"),
            rule("command_succeeds", { command: "[ $(docker exec manager docker service ps demo_web --filter desired-state=running --format '{{.Node}}' | sort -u | tr -d '\\n') = worker1 ]" }, "All web replicas run on worker1"),
            rule("command_succeeds", { command: "[ $(docker exec manager docker service ps demo_visit --filter desired-state=running --format '{{.Node}}') = manager ]" }, "visit runs on manager"),
          ],
        },
      ],
      skills: ["orchestration"],
    },
  },
];
