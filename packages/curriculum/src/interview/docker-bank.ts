import { DOCS, kp, type InterviewQuestionSpec } from "./types";

/**
 * Original Docker interview questions written for OpsForge and checked against
 * the official documentation listed in `sources`. weekOffset spreads them over
 * the weekly challenge calendar.
 */
export const dockerInterviewBank: InterviewQuestionSpec[] = [
  // ───────────── Week -3 ─────────────
  {
    slug: "iq-container-vs-vm",
    format: "SCENARIO",
    difficulty: "EASY",
    level: "BEGINNER",
    category: "docker",
    topics: ["fundamentals", "isolation"],
    title: "Containers vs virtual machines",
    promptMd: "A manager asks why the team should run its services in containers instead of one VM per service. Explain the technical difference and one situation where a VM is still the better choice.",
    referenceAnswerMd: `
Containers are **isolated processes sharing the host kernel**. Isolation comes from kernel features – namespaces (what a process sees: PIDs, network, mounts, hostname) and cgroups (what it can use: CPU, memory, PIDs). A VM runs a **full guest OS on its own kernel** on top of a hypervisor.

Consequences: containers start in milliseconds, are megabytes instead of gigabytes, and pack densely; images give reproducible environments from laptop to production.

A VM is better when you need a **different kernel or OS** (e.g. Windows workloads on Linux hosts, kernel modules), or a **stronger isolation boundary** for untrusted multi-tenant code – the shared kernel is the container's main attack surface.
`,
    explanationMd: "Interviewers look for 'shared kernel' plus the mechanisms (namespaces, cgroups) and a realistic trade-off, not just 'containers are lighter'.",
    keyPoints: [
      kp("Containers share the host kernel; VMs have their own kernel/OS", "kernel", "guest os", "hypervisor"),
      kp("Isolation via namespaces", "namespace"),
      kp("Resource limits via cgroups", "cgroup"),
      kp("Practical benefits: startup time, size, density, reproducibility", "startup", "fast", "lightweight", "density", "reproducib", "smaller"),
      kp("When a VM is better: different kernel/OS or stronger isolation", "isolation", "untrusted", "windows", "different kernel", "security boundary", "multi-tenant"),
    ],
    hints: ["What does a container NOT have that a VM does?", "Which two kernel features make containers possible?"],
    relatedLabSlugs: ["first-container", "pid1-init-stop"],
    timeMinutes: 5,
    sources: [DOCS.cgroups, DOCS.security],
    weekOffset: -3,
  },
  {
    slug: "iq-mcq-copy-vs-add",
    format: "MULTIPLE_CHOICE",
    difficulty: "EASY",
    level: "BEGINNER",
    category: "docker",
    topics: ["dockerfile"],
    title: "COPY or ADD?",
    promptMd: "Which statement about `COPY` and `ADD` in a Dockerfile is correct?",
    options: [
      { id: "a", text: "They are identical; ADD is just an older alias." },
      { id: "b", text: "ADD can also fetch remote URLs and auto-extract local tar archives, so COPY is preferred when you only need to copy files." },
      { id: "c", text: "COPY can read files from outside the build context, ADD cannot." },
      { id: "d", text: "COPY always creates a new image layer, ADD does not." },
    ],
    correctOptionId: "b",
    referenceAnswerMd: "**b.** `ADD` has extra behaviour – remote URLs and automatic extraction of local tar archives. That magic makes builds less predictable, so best practice is `COPY` unless you specifically need those features. Neither can read outside the build context, and both create layers.",
    explanationMd: "Knowing *why* COPY is preferred (explicitness, predictability) is the real interview signal.",
    keyPoints: [kp("ADD fetches URLs / extracts tars; prefer COPY", "add", "tar", "url")],
    hints: ["One of them does 'more' than copying."],
    relatedLabSlugs: ["first-dockerfile"],
    timeMinutes: 2,
    sources: [DOCS.dockerfile, DOCS.bestPractices],
    weekOffset: -3,
  },
  {
    slug: "iq-explain-exit-137",
    format: "EXPLAIN_OUTPUT",
    difficulty: "MEDIUM",
    level: "INTERMEDIATE",
    category: "docker-troubleshooting",
    topics: ["troubleshooting", "resources"],
    title: "Exited (137)",
    promptMd: "A batch container keeps dying without any error in its logs. What is the most likely explanation?\n\n```\n$ docker ps -a --format '{{.Names}}\\t{{.Status}}'\nreport   Exited (137) 3 minutes ago\n$ docker inspect -f '{{.State.OOMKilled}}' report\ntrue\n```",
    options: [
      { id: "a", text: "The application called exit(137) because of a bug." },
      { id: "b", text: "Someone ran docker stop and the app ignored SIGTERM." },
      { id: "c", text: "The kernel OOM killer sent SIGKILL because the container exceeded its memory limit." },
      { id: "d", text: "The image's CMD is invalid." },
    ],
    correctOptionId: "c",
    referenceAnswerMd: "**c.** 137 = 128 + 9 (SIGKILL). `OOMKilled: true` confirms the kernel killed the process for exceeding the container's memory cgroup limit – which is why the app logged nothing. Fix: right-size `--memory` (and `--memory-swap`) or reduce the workload's memory use.",
    explanationMd: "Without the OOMKilled flag, 137 could also be `docker kill` or a stop timeout – always check State.OOMKilled.",
    keyPoints: [kp("137 = SIGKILL; OOMKilled shows memory limit", "oom", "sigkill", "memory")],
    hints: ["Subtract 128 from the exit code.", "What does the second command tell you?"],
    relatedLabSlugs: ["resource-limits"],
    practicalLabSlug: "scenario-oom-killed",
    timeMinutes: 3,
    sources: [DOCS.resources],
    weekOffset: -3,
  },
  {
    slug: "iq-cmd-layer-cache",
    format: "PERFORMANCE",
    difficulty: "MEDIUM",
    level: "INTERMEDIATE",
    category: "docker",
    topics: ["dockerfile", "build-cache"],
    title: "Why does every build reinstall dependencies?",
    scenarioMd: "```dockerfile\nFROM node:20-alpine\nWORKDIR /app\nCOPY . .\nRUN npm ci\nCMD [\"node\", \"server.js\"]\n```",
    promptMd: "Developers complain that changing one line of code makes the image build take 4 minutes because `npm ci` runs every time. Explain why and rewrite the Dockerfile.",
    referenceAnswerMd: `
Layers are cached until an instruction or the files it copies change; **everything after a changed layer is rebuilt**. \`COPY . .\` includes source code, so any code change invalidates it and the following \`RUN npm ci\`.

Copy the dependency manifests first, install, then copy the source:
\`\`\`dockerfile
FROM node:20-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .
CMD ["node", "server.js"]
\`\`\`
Add a \`.dockerignore\` (node_modules, .git) so the context – and the cache key – doesn't change for irrelevant files. In CI, add BuildKit cache mounts or exported cache (\`--cache-to/--cache-from\`).
`,
    explanationMd: "The key concept is cache invalidation order. Mentioning .dockerignore and CI cache export shows production experience.",
    keyPoints: [
      kp("Cache invalidates the changed layer and all later layers", "invalidat", "subsequent", "after", "later layers"),
      kp("Copy package manifests before source code", "package.json", "lock", "manifest"),
      kp("Install dependencies before COPY . .", "npm ci", "install"),
      kp(".dockerignore to keep the context stable", "dockerignore"),
    ],
    hints: ["Which instruction changes when you edit server.js?", "What happens to layers after a changed one?"],
    relatedLabSlugs: ["node-app-image", "dockerignore-context"],
    timeMinutes: 6,
    sources: [DOCS.cache, DOCS.bestPractices],
    weekOffset: -3,
  },
  {
    slug: "iq-incident-crashloop",
    format: "INCIDENT",
    difficulty: "EASY",
    level: "BEGINNER",
    category: "docker-troubleshooting",
    topics: ["troubleshooting", "restart-policies"],
    title: "A container that restarts forever",
    promptMd: "`docker ps` shows a service as `Restarting (1) 4 seconds ago` over and over. Walk through how you investigate, in order, and what the restart policy is hiding.",
    referenceAnswerMd: `
1. **Logs** – \`docker logs --tail 50 <name>\`: logs persist across restarts and usually state the error (missing env var, bad config, can't reach a dependency).
2. **Exit code and history** – \`docker inspect -f '{{.State.ExitCode}} {{.RestartCount}} {{.State.OOMKilled}}'\`: 1 = app error, 137 = SIGKILL/OOM, 127 = command not found, 126 = not executable.
3. **Configuration** – env (\`.Config.Env\`), command/entrypoint, mounts: compare with what the app expects.
4. **Reproduce interactively** – \`docker run --rm -it --entrypoint sh <image>\` and run the command by hand.
5. Fix the cause and **recreate** the container (env/ports can't be changed in place).

The restart policy (\`always\`/\`unless-stopped\`) **masks** the failure: the service looks "up" but never serves; restart delays grow exponentially.
`,
    explanationMd: "A structured order (logs → exit code → config → reproduce) is what interviewers want.",
    keyPoints: [
      kp("Read the logs first", "docker logs", "logs"),
      kp("Check exit code / restart count / OOMKilled", "exit code", "restartcount", "restart count", "oomkilled", "inspect"),
      kp("Check configuration: env, command, mounts", "env", "environment", "config", "command", "entrypoint"),
      kp("Reproduce interactively with a shell", "-it", "interactive", "sh", "reproduce"),
      kp("Restart policy masks the failure", "mask", "hide", "restart policy", "always"),
    ],
    hints: ["What survives a restart that tells you why it died?"],
    relatedLabSlugs: ["inspect-logs-exec", "restart-policies"],
    practicalLabSlug: "scenario-crash-loop",
    timeMinutes: 6,
    sources: [DOCS.restart, DOCS.run],
    weekOffset: -3,
  },
  {
    slug: "iq-cli-filter-format",
    format: "COMMAND_LINE",
    difficulty: "MEDIUM",
    level: "INTERMEDIATE",
    category: "docker",
    topics: ["cli"],
    title: "Find every unhealthy container",
    promptMd: "Write one command that prints the names of all running containers whose health status is `unhealthy`, one per line, and a second command that removes all exited containers created from the image `nginx:alpine` – without touching anything else.",
    referenceAnswerMd: "```bash\ndocker ps --filter health=unhealthy --format '{{.Names}}'\ndocker rm $(docker ps -aq --filter status=exited --filter ancestor=nginx:alpine)\n```\n`--filter` narrows the set server-side, `--format` with Go templates gives script-friendly output, `-q` returns IDs only. Combining filters is AND-ed.",
    explanationMd: "Filters + formats are how you script Docker safely; avoid grepping human-oriented tables.",
    keyPoints: [
      kp("Use --filter health=unhealthy", "health=unhealthy"),
      kp("Use --format '{{.Names}}'", "--format", ".names"),
      kp("Filter exited + ancestor for removal", "status=exited", "ancestor"),
      kp("-q to pass IDs to docker rm", "-q", "-aq"),
    ],
    hints: ["docker ps has --filter and --format.", "Which filter selects by image?"],
    relatedLabSlugs: ["container-lifecycle"],
    timeMinutes: 4,
    sources: [{ title: "docker container ls", url: "https://docs.docker.com/reference/cli/docker/container/ls/", publisher: "Docker Docs" }],
    weekOffset: -3,
  },
  {
    slug: "iq-mcq-default-bridge-dns",
    format: "EXPLAIN_OUTPUT",
    difficulty: "EASY",
    level: "BEGINNER",
    category: "networking",
    topics: ["networking", "dns"],
    title: "ping: bad address",
    promptMd: "Two containers were started with plain `docker run` (no `--network`). Why does this fail?\n\n```\n$ docker exec client ping -c1 api\nping: bad address 'api'\n```",
    options: [
      { id: "a", text: "The api container is not running." },
      { id: "b", text: "The default bridge network has no embedded DNS for container names." },
      { id: "c", text: "Docker blocks ICMP between containers." },
      { id: "d", text: "Container names are only resolvable from the host." },
    ],
    correctOptionId: "b",
    referenceAnswerMd: "**b.** Automatic name resolution is a feature of **user-defined** networks (embedded DNS at 127.0.0.11). On the default `bridge`, containers can only reach each other by IP (or legacy `--link`). Fix: `docker network create app-net` and connect both containers.",
    explanationMd: "A classic: knowing default vs user-defined bridge behaviour.",
    keyPoints: [kp("User-defined networks provide DNS; default bridge doesn't", "user-defined", "default bridge", "dns")],
    hints: ["What network are they on?"],
    relatedLabSlugs: ["custom-bridge-network"],
    practicalLabSlug: "scenario-default-bridge-dns",
    timeMinutes: 2,
    sources: [DOCS.bridge],
    weekOffset: -2,
  },

  // ───────────── Week -2 ─────────────
  {
    slug: "iq-volumes-vs-bind",
    format: "SCENARIO",
    difficulty: "MEDIUM",
    level: "INTERMEDIATE",
    category: "docker",
    topics: ["storage"],
    title: "Named volume or bind mount?",
    promptMd: "For each case choose a named volume, a bind mount or tmpfs, and justify: (1) PostgreSQL data in production, (2) live-reloading source code during development, (3) a cache of decrypted session tokens.",
    referenceAnswerMd: `
1. **Named volume** – managed by Docker, independent of host directory layout, pre-populated from the image, backup-able, works with volume drivers. Host paths aren't portable across machines.
2. **Bind mount** – maps your working directory so edits are visible instantly; host path dependency is fine in dev.
3. **tmpfs** – lives in memory only, never written to disk, gone when the container stops: right for sensitive, ephemeral data.

Also: data written to the container's writable layer disappears with \`docker rm\` – none of these should use it.
`,
    explanationMd: "Justifications matter more than the labels.",
    keyPoints: [
      kp("Database → named volume (managed, portable, persistent)", "named volume", "volume"),
      kp("Dev source code → bind mount", "bind"),
      kp("Sensitive ephemeral data → tmpfs (memory only)", "tmpfs", "memory"),
      kp("Writable layer is lost on removal", "writable layer", "lost", "ephemeral", "removed"),
    ],
    hints: ["Which option never touches the disk?"],
    relatedLabSlugs: ["named-volumes", "bind-mounts", "share-backup-restore"],
    timeMinutes: 5,
    sources: [DOCS.volumes, DOCS.bindMounts],
    weekOffset: -2,
  },
  {
    slug: "iq-debug-compose-db",
    format: "CONFIG_DEBUG",
    difficulty: "MEDIUM",
    level: "INTERMEDIATE",
    category: "docker",
    topics: ["compose", "networking"],
    title: "Find the bugs in this Compose file",
    scenarioMd: "```yaml\nservices:\n  api:\n    image: shop/api:1.4\n    environment:\n      DB_HOST: localhost\n      DB_PORT: \"5433\"\n    depends_on: [db]\n  db:\n    image: postgres:16-alpine\n    ports: [\"5433:5432\"]\n```",
    promptMd: "The API logs `connection refused` to the database. List every problem in this file and give the corrected version.",
    referenceAnswerMd: `
1. **DB_HOST: localhost** – inside the api container, localhost is the api container itself. Use the **service name**: \`db\`.
2. **DB_PORT: 5433** – between containers you use the **container port** (5432). The published host port 5433 is irrelevant on the Compose network.
3. **depends_on without a condition** only orders startup; Postgres may not be ready. Add a healthcheck and \`condition: service_healthy\`.
4. Missing \`POSTGRES_PASSWORD\` – the official image refuses to start without it (or an explicit trust setting).
5. Publishing the database port isn't needed for the API and widens exposure; remove it unless you need host access.

\`\`\`yaml
services:
  api:
    image: shop/api:1.4
    environment: { DB_HOST: db, DB_PORT: "5432" }
    depends_on:
      db: { condition: service_healthy }
  db:
    image: postgres:16-alpine
    environment: { POSTGRES_PASSWORD_FILE: /run/secrets/db_password }
    secrets: [db_password]
    healthcheck: { test: ["CMD-SHELL", "pg_isready -U postgres"], interval: 5s, retries: 10 }
secrets:
  db_password: { file: ./db_password.txt }
\`\`\`
`,
    explanationMd: "localhost-inside-a-container and host-vs-container ports are the two most common Compose bugs in interviews.",
    keyPoints: [
      kp("localhost refers to the api container; use service name db", "localhost", "service name"),
      kp("Use container port 5432, not the published 5433", "5432", "container port"),
      kp("depends_on needs a healthcheck condition", "healthcheck", "service_healthy", "ready"),
      kp("Postgres needs a password configured", "postgres_password", "password"),
      kp("Database port need not be published", "publish", "expose", "ports"),
    ],
    hints: ["What does localhost mean inside a container?", "Which port is used container-to-container?"],
    relatedLabSlugs: ["compose-node-mongo", "compose-healthy-deps"],
    practicalLabSlug: "scenario-compose-db-failure",
    timeMinutes: 8,
    sources: [DOCS.composeOrder, DOCS.network],
    weekOffset: -2,
  },
  {
    slug: "iq-security-root",
    format: "SECURITY",
    difficulty: "MEDIUM",
    level: "INTERMEDIATE",
    category: "devsecops",
    topics: ["security"],
    title: "Harden this docker run",
    scenarioMd: "```bash\ndocker run -d --privileged -v /var/run/docker.sock:/var/run/docker.sock -p 80:8080 payments:1.0\n```",
    promptMd: "Security review: what is dangerous in this command, and what would you run instead for a stateless web service listening on 8080?",
    referenceAnswerMd: `
- **--privileged** gives all capabilities, device access and disables most confinement – near-equivalent to root on the host.
- **Mounting docker.sock** lets the container control the host's Docker daemon = root on the host.
- Running as **root** inside (image default) increases blast radius.

\`\`\`bash
docker run -d --name payments -p 80:8080 \\
  --user 10001:10001 --cap-drop ALL --security-opt no-new-privileges \\
  --read-only --tmpfs /tmp --memory 256m --pids-limit 200 \\
  payments:1.0
\`\`\`
Plus: keep the default seccomp/AppArmor profiles, scan the image, use a minimal base, and pass secrets via secret mounts rather than env vars where possible.
`,
    explanationMd: "Two critical findings (privileged, docker.sock) and a concrete least-privilege command.",
    keyPoints: [
      kp("--privileged is effectively host root", "privileged"),
      kp("docker.sock mount gives control of the host", "docker.sock", "socket"),
      kp("Run as non-root user", "--user", "non-root", "nonroot"),
      kp("Drop capabilities", "cap-drop"),
      kp("no-new-privileges / read-only rootfs", "no-new-privileges", "read-only"),
    ],
    hints: ["Two flags each give away the whole host."],
    relatedLabSlugs: ["harden-container", "linux-capabilities"],
    practicalLabSlug: "scenario-security-hardening",
    timeMinutes: 6,
    sources: [DOCS.security, DOCS.capabilities],
    weekOffset: -2,
  },
  {
    slug: "iq-arch-zero-downtime",
    format: "ARCHITECTURE",
    difficulty: "HARD",
    level: "ADVANCED",
    category: "docker",
    topics: ["deployments", "production"],
    title: "Zero-downtime deploys on a single Docker host",
    promptMd: "You run a web API on one Docker host with Compose. Deploys currently cause ~20 s of errors. Design a zero-downtime deployment approach without introducing Kubernetes.",
    referenceAnswerMd: `
- Put a **reverse proxy** (Nginx/Traefik/Caddy) in front as the only published service.
- **Blue/green**: start the new version (green) alongside the old (blue) on the internal network; wait until its **health check passes**; switch the proxy upstream and **reload** (\`nginx -s reload\` keeps existing connections); keep blue for instant rollback, then remove it.
- Or **rolling**: scale to N+1 with the new image, wait healthy, then remove old replicas; the proxy load-balances over healthy members.
- App requirements: **graceful shutdown** on SIGTERM (drain in-flight requests, proper PID 1/--init, adequate stop timeout), readiness via health checks, backwards-compatible DB migrations (expand/contract).
- Alternatively Swarm on one node: \`docker service update\` with \`--update-order start-first\` and health checks gives rolling updates natively.
`,
    explanationMd: "Strong answers cover traffic switching, readiness, graceful shutdown and database compatibility.",
    keyPoints: [
      kp("Reverse proxy as the stable entry point", "proxy", "nginx", "traefik", "caddy"),
      kp("Blue/green or rolling with health-gated switch", "blue", "green", "rolling", "health"),
      kp("Graceful shutdown / connection draining", "graceful", "sigterm", "drain"),
      kp("Backward-compatible DB migrations", "migration", "backward", "compatible", "expand"),
      kp("Swarm start-first as a built-in option", "start-first", "swarm"),
    ],
    hints: ["Something must keep accepting connections while the app is replaced.", "What tells you the new version is ready?"],
    relatedLabSlugs: ["nginx-reverse-proxy", "scaled-behind-proxy", "swarm-rolling-update"],
    timeMinutes: 10,
    sources: [DOCS.rolling, DOCS.composeOrder],
    weekOffset: -2,
  },
  {
    slug: "iq-mcq-entrypoint-cmd",
    format: "MULTIPLE_CHOICE",
    difficulty: "EASY",
    level: "BEGINNER",
    category: "docker",
    topics: ["dockerfile"],
    title: "ENTRYPOINT and CMD together",
    promptMd: "An image has `ENTRYPOINT [\"curl\"]` and `CMD [\"--help\"]`. What runs for `docker run img -I https://example.com`?",
    options: [
      { id: "a", text: "curl --help" },
      { id: "b", text: "curl -I https://example.com" },
      { id: "c", text: "-I https://example.com (CMD is replaced, ENTRYPOINT ignored)" },
      { id: "d", text: "curl --help -I https://example.com" },
    ],
    correctOptionId: "b",
    referenceAnswerMd: "**b.** Arguments after the image name replace `CMD`; `ENTRYPOINT` stays. To replace the entrypoint you need `--entrypoint`.",
    explanationMd: "",
    keyPoints: [kp("Run arguments replace CMD, ENTRYPOINT stays", "replace", "cmd")],
    hints: ["Which instruction provides default arguments?"],
    relatedLabSlugs: ["entrypoint-vs-cmd"],
    timeMinutes: 2,
    sources: [DOCS.dockerfile],
    weekOffset: -2,
  },
  {
    slug: "iq-cli-cleanup-safely",
    format: "COMMAND_LINE",
    difficulty: "MEDIUM",
    level: "INTERMEDIATE",
    category: "docker",
    topics: ["operations", "storage"],
    title: "Reclaim disk space safely",
    promptMd: "A CI host's disk is 95% full. Which commands do you run to see what's using space and reclaim it, and which command must you **not** run blindly on a host that also has stopped-but-important containers?",
    referenceAnswerMd: "```bash\ndocker system df -v              # who uses what\ndocker image prune -f            # dangling images only\ndocker builder prune -f          # build cache\ndocker container prune --filter until=24h   # old stopped containers\n```\nAvoid `docker system prune -a --volumes` without checking: it deletes **all** stopped containers, all unused images and **unused volumes – data**. Stopped is not the same as unneeded.",
    explanationMd: "",
    keyPoints: [
      kp("Inspect usage with docker system df", "system df"),
      kp("Prune dangling images / build cache selectively", "image prune", "builder prune", "dangling"),
      kp("Danger of system prune -a --volumes (data loss)", "system prune", "--volumes", "data"),
    ],
    hints: ["There's a 'df' for Docker."],
    relatedLabSlugs: [],
    practicalLabSlug: "scenario-disk-cleanup",
    timeMinutes: 4,
    sources: [{ title: "docker system prune", url: "https://docs.docker.com/reference/cli/docker/system/prune/", publisher: "Docker Docs" }],
    weekOffset: -2,
  },

  // ───────────── Week -1 ─────────────
  {
    slug: "iq-multistage-size",
    format: "PERFORMANCE",
    difficulty: "MEDIUM",
    level: "INTERMEDIATE",
    category: "docker",
    topics: ["image-optimization", "dockerfile"],
    title: "A 1.5 GB Go image",
    scenarioMd: "```dockerfile\nFROM golang:1.22\nWORKDIR /src\nCOPY . .\nRUN go build -o /app .\nCMD [\"/app\"]\n```",
    promptMd: "This image is 1.5 GB. Reduce it drastically without breaking the app and explain each change.",
    referenceAnswerMd: `
\`\`\`dockerfile
FROM golang:1.22-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 go build -ldflags="-s -w" -o /out/app .

FROM gcr.io/distroless/static-debian12:nonroot   # or scratch / alpine
COPY --from=build /out/app /app
USER nonroot
ENTRYPOINT ["/app"]
\`\`\`
- **Multi-stage**: the toolchain stays in the build stage; only the binary ships.
- **CGO_ENABLED=0** produces a static binary that runs on scratch/distroless.
- **Dependency layer first** for cache efficiency; \`-s -w\` strips symbols.
- Result: typically 5–20 MB, smaller attack surface, non-root.
`,
    explanationMd: "",
    keyPoints: [
      kp("Multi-stage build", "multi-stage", "multistage", "as build", "--from"),
      kp("Minimal runtime base (scratch/distroless/alpine)", "scratch", "distroless", "alpine"),
      kp("Static binary (CGO_ENABLED=0)", "cgo"),
      kp("Cache-friendly dependency layer", "go mod download", "go.mod", "cache"),
      kp("Non-root runtime user", "nonroot", "non-root", "user"),
    ],
    hints: ["Does production need the Go compiler?"],
    relatedLabSlugs: ["multistage-build"],
    practicalLabSlug: "scenario-image-optimization",
    timeMinutes: 7,
    sources: [DOCS.multistage, DOCS.bestPractices],
    weekOffset: -1,
  },
  {
    slug: "iq-explain-healthcheck",
    format: "EXPLAIN_OUTPUT",
    difficulty: "MEDIUM",
    level: "INTERMEDIATE",
    category: "docker-troubleshooting",
    topics: ["reliability", "health-checks"],
    title: "Healthy, yet broken",
    promptMd: "Users get HTTP 500 from every request, yet:\n\n```\n$ docker inspect -f '{{json .Config.Healthcheck.Test}}' web\n[\"CMD-SHELL\",\"pgrep nginx || exit 1\"]\n$ docker ps --format '{{.Names}} {{.Status}}'\nweb Up 3 hours (healthy)\n```\n\nWhat's wrong with this setup?",
    options: [
      { id: "a", text: "Docker caches health results for 3 hours." },
      { id: "b", text: "The health check only verifies the process exists, not that requests succeed." },
      { id: "c", text: "pgrep always returns 0 inside containers." },
      { id: "d", text: "Health checks only run at startup." },
    ],
    correctOptionId: "b",
    referenceAnswerMd: "**b.** A process check proves liveness of the PID, not correctness of the service. Test the real request path, e.g. `wget -qO- http://localhost/health || exit 1`, ideally an endpoint that checks critical dependencies.",
    explanationMd: "",
    keyPoints: [kp("Health checks must exercise the request path", "request", "http", "endpoint")],
    hints: ["What exactly does pgrep test?"],
    relatedLabSlugs: ["health-checks", "debug-unhealthy"],
    practicalLabSlug: "scenario-lying-healthcheck",
    timeMinutes: 3,
    sources: [{ title: "HEALTHCHECK", url: "https://docs.docker.com/reference/dockerfile/#healthcheck", publisher: "Docker Docs" }],
    weekOffset: -1,
  },
  {
    slug: "iq-secrets-in-images",
    format: "SECURITY",
    difficulty: "MEDIUM",
    level: "INTERMEDIATE",
    category: "devsecops",
    topics: ["security", "secrets"],
    title: "A token in ARG",
    scenarioMd: "```dockerfile\nFROM node:20-alpine\nARG NPM_TOKEN\nRUN echo \"//registry.npmjs.org/:_authToken=${NPM_TOKEN}\" > .npmrc && npm ci && rm .npmrc\n```",
    promptMd: "The author believes the token is safe because `.npmrc` is deleted in the same RUN. Is it? How do you do this correctly?",
    referenceAnswerMd: `
Not safe. **Build arguments are recorded in the image history/metadata** (\`docker history --no-trunc\` shows the RUN command with the expanded value), and anyone with the image can read it. Deleting the file only helps against the filesystem layer.

Use a **BuildKit secret mount** – available only during that RUN and never stored:
\`\`\`dockerfile
# syntax=docker/dockerfile:1
RUN --mount=type=secret,id=npm_token \\
    NPM_TOKEN=$(cat /run/secrets/npm_token) && \\
    echo "//registry.npmjs.org/:_authToken=$NPM_TOKEN" > .npmrc && npm ci && rm .npmrc
\`\`\`
\`docker build --secret id=npm_token,env=NPM_TOKEN .\` – and **rotate** the leaked token.
`,
    explanationMd: "",
    keyPoints: [
      kp("ARG values leak via image history/metadata", "history", "metadata", "arg"),
      kp("Use RUN --mount=type=secret (BuildKit)", "--mount=type=secret", "secret mount", "buildkit"),
      kp("Rotate the leaked token", "rotate", "revoke"),
    ],
    hints: ["Try docker history --no-trunc on such an image."],
    relatedLabSlugs: ["build-secrets"],
    practicalLabSlug: "scenario-leaked-secret",
    timeMinutes: 6,
    sources: [DOCS.buildSecrets],
    weekOffset: -1,
  },
  {
    slug: "iq-mcq-restart-policy",
    format: "MULTIPLE_CHOICE",
    difficulty: "EASY",
    level: "BEGINNER",
    category: "docker",
    topics: ["restart-policies", "reliability"],
    title: "always vs unless-stopped",
    promptMd: "Which restart policy restarts a container after it crashes **and** after the Docker daemon restarts, but respects a manual `docker stop` (stays stopped after a daemon restart)?",
    options: [
      { id: "a", text: "always" },
      { id: "b", text: "unless-stopped" },
      { id: "c", text: "on-failure" },
      { id: "d", text: "no" },
    ],
    correctOptionId: "b",
    referenceAnswerMd: "**b.** `unless-stopped` behaves like `always` but remembers a manual stop. `always` brings a manually stopped container back when the daemon restarts; `on-failure` only restarts after a non-zero exit; `no` never restarts.",
    explanationMd: "The difference between always and unless-stopped only shows up after a daemon restart.",
    keyPoints: [kp("unless-stopped respects manual stops", "unless-stopped")],
    hints: ["Consider what each policy does when the daemon starts."],
    relatedLabSlugs: ["restart-policies"],
    timeMinutes: 2,
    sources: [DOCS.restart],
    weekOffset: -1,
  },
  {
    slug: "iq-incident-dns-after-refactor",
    format: "TROUBLESHOOTING",
    difficulty: "MEDIUM",
    level: "INTERMEDIATE",
    category: "networking",
    topics: ["networking", "troubleshooting"],
    title: "Frontend can't reach backend",
    promptMd: "Frontend and backend containers both run. `docker exec frontend wget -qO- http://backend:8080` fails with `bad address`. Give your troubleshooting sequence and the likely fixes.",
    referenceAnswerMd: `
1. **Network membership** – \`docker inspect -f '{{json .NetworkSettings.Networks}}' frontend backend\`. Different networks (or default bridge) → no shared DNS.
2. **Name resolution** – \`docker exec frontend nslookup backend\` (or getent). If it fails on a shared user-defined network, check the exact container name/alias.
3. **Port** – is backend listening on 8080 *inside* the container? (\`docker exec backend netstat -tln\`). Published host ports don't matter container-to-container.
4. **Network type** – \`--internal\` networks block external traffic only, not intra-network.

Fixes: \`docker network connect <shared-net> frontend\` (no restart), add \`--network-alias backend\`, or correct the port.
`,
    explanationMd: "",
    keyPoints: [
      kp("Check both containers share a network", "same network", "shared network", "networksettings", "network inspect"),
      kp("Test DNS from inside the container", "nslookup", "getent", "dns"),
      kp("Check the container port, not the published one", "listening", "container port", "netstat", "port"),
      kp("Fix with network connect / alias", "network connect", "alias"),
    ],
    hints: ["Membership → DNS → port."],
    relatedLabSlugs: ["custom-bridge-network", "live-network-rewiring"],
    practicalLabSlug: "scenario-networking-failure",
    timeMinutes: 6,
    sources: [DOCS.network, DOCS.bridge],
    weekOffset: -1,
  },
  {
    slug: "iq-cli-inspect-format",
    format: "COMMAND_LINE",
    difficulty: "MEDIUM",
    level: "INTERMEDIATE",
    category: "docker",
    topics: ["cli", "networking"],
    title: "Extract a container's IP on one network",
    promptMd: "Container `db` is attached to `frontend` and `backend` networks. Write the command that prints only its IP address on `backend`.",
    referenceAnswerMd: "```bash\ndocker inspect -f '{{(index .NetworkSettings.Networks \"backend\").IPAddress}}' db\n```\n`.NetworkSettings.IPAddress` is empty for user-defined networks – you must index the networks map. Alternative: `docker inspect db | jq -r '.[0].NetworkSettings.Networks.backend.IPAddress'`.",
    explanationMd: "",
    keyPoints: [kp("Index .NetworkSettings.Networks by name", "index", "networks"), kp("Use -f / --format or jq", "-f", "--format", "jq")],
    hints: ["Networks is a map keyed by network name."],
    relatedLabSlugs: ["aliases-and-ips"],
    timeMinutes: 3,
    sources: [{ title: "docker inspect", url: "https://docs.docker.com/reference/cli/docker/inspect/", publisher: "Docker Docs" }],
    weekOffset: -1,
  },

  // ───────────── Week 0 (this week) ─────────────
  {
    slug: "iq-incident-daemon-down",
    format: "INCIDENT",
    difficulty: "HARD",
    level: "ADVANCED",
    category: "incident-management",
    topics: ["operations", "daemon"],
    title: "Every docker command hangs or errors",
    promptMd: "After a colleague 'tuned' `/etc/docker/daemon.json` and restarted Docker, every `docker` command fails with `Cannot connect to the Docker daemon`. Production containers had `live-restore` enabled. Describe your incident response: diagnosis, fix, and what you check afterwards.",
    referenceAnswerMd: `
**Diagnose**
- \`systemctl status docker\` / \`journalctl -u docker -n 50\` – the daemon log usually names the problem (e.g. *invalid character '}'* or a conflicting flag also passed on the command line).
- \`jq . /etc/docker/daemon.json\` to validate JSON; check option types (log-opts values are strings).

**Fix**
- Correct the file (or restore from config management / backup), validate, \`systemctl restart docker\`.
- With **live-restore**, containers kept running while the daemon was down, so user impact may be limited – but no new deploys or restarts were possible.

**Afterwards**
- \`docker ps\` – containers reattached; check restart counts and health.
- Post-incident: manage daemon.json through config management with validation in CI; use \`dockerd --validate --config-file\` before restarts; staged rollout.
`,
    explanationMd: "",
    keyPoints: [
      kp("Read the daemon logs (journalctl / systemctl)", "journalctl", "systemctl", "daemon log", "dockerd.log"),
      kp("Validate daemon.json (jq / dockerd --validate)", "jq", "validate", "json"),
      kp("Restart the daemon after fixing", "restart"),
      kp("live-restore kept containers running", "live-restore"),
      kp("Prevention: config management / validation in CI", "config management", "ci", "ansible", "review", "prevent"),
    ],
    hints: ["The CLI can't help when the daemon is down – where does dockerd write its errors?"],
    relatedLabSlugs: ["logging-and-daemon"],
    practicalLabSlug: "scenario-broken-daemon",
    timeMinutes: 8,
    sources: [DOCS.daemon],
    weekOffset: 0,
  },
  {
    slug: "iq-pid1-signals",
    format: "TROUBLESHOOTING",
    difficulty: "MEDIUM",
    level: "ADVANCED",
    category: "docker",
    topics: ["containers", "signals"],
    title: "docker stop always takes 10 seconds",
    scenarioMd: "```dockerfile\nFROM node:20-alpine\nWORKDIR /app\nCOPY . .\nCMD npm start\n```",
    promptMd: "`docker stop` on this service always takes exactly 10 seconds and in-flight requests are cut off. Why, and how do you fix it?",
    referenceAnswerMd: `
\`CMD npm start\` (shell form) makes \`/bin/sh -c\` – then npm – PID 1. The SIGTERM from \`docker stop\` goes to PID 1, which doesn't forward it to node (and PID 1 has no default signal handlers). After the 10 s timeout Docker sends **SIGKILL**, so nothing shuts down gracefully.

Fix:
- Exec form running node directly: \`CMD ["node", "server.js"]\` – node becomes PID 1 and receives SIGTERM.
- Handle SIGTERM in the app (stop accepting, finish in-flight requests, close DB connections).
- Use \`--init\` (tini) to forward signals and reap zombies when a wrapper is unavoidable; tune \`--stop-timeout\`/\`stop_grace_period\` to the drain time.
`,
    explanationMd: "",
    keyPoints: [
      kp("Shell form makes sh (not the app) PID 1", "shell form", "pid 1", "/bin/sh"),
      kp("SIGTERM not forwarded; SIGKILL after timeout", "sigterm", "sigkill", "timeout"),
      kp("Use exec form", "exec form", "[\"node\""),
      kp("Handle SIGTERM in the app / use --init", "--init", "tini", "handle"),
    ],
    hints: ["Who is PID 1 here?"],
    relatedLabSlugs: ["pid1-init-stop"],
    timeMinutes: 6,
    sources: [DOCS.dockerfile, DOCS.run],
    weekOffset: 0,
  },
  {
    slug: "iq-arch-ci-pipeline",
    format: "ARCHITECTURE",
    difficulty: "HARD",
    level: "SENIOR",
    category: "ci-cd",
    topics: ["ci-cd", "registries", "security"],
    title: "Design a container image pipeline",
    promptMd: "Design the CI/CD pipeline for container images of 30 microservices: from commit to production. Cover tagging, testing, security, caching, promotion between environments and rollback.",
    referenceAnswerMd: `
- **Build once, promote the same digest**: build on merge, push \`registry/svc:<git-sha>\`; environments reference the **digest**, never \`latest\`.
- **Stages**: lint (hadolint) → build with BuildKit + remote cache (\`type=registry\`/\`gha\`) → unit tests inside the image → **scan** (Trivy/Grype, fail on HIGH/CRITICAL with an exception process) → **SBOM + signing** (cosign, provenance attestations) → push.
- **Promotion**: dev → staging → prod by updating the image reference in deployment config (GitOps PR), gated by integration/smoke tests and approvals.
- **Rollback**: redeploy the previous digest; keep N previous images under a retention policy.
- **Speed**: path-based triggers in a monorepo, parallel builds, shared base images rebuilt on CVE fixes.
- **Secrets**: short-lived OIDC credentials to the registry; build secrets via secret mounts.
`,
    explanationMd: "Senior answers show immutability (digests), supply-chain security and a clear promotion/rollback model.",
    keyPoints: [
      kp("Immutable tags / digests, build once promote everywhere", "digest", "immutable", "sha", "promote"),
      kp("Automated tests in the pipeline", "test"),
      kp("Vulnerability scanning with a gate", "scan", "trivy", "grype", "cve"),
      kp("Signing / SBOM / provenance", "sign", "cosign", "sbom", "provenance"),
      kp("Build caching", "cache"),
      kp("Rollback by redeploying a previous digest", "rollback", "previous"),
    ],
    hints: ["What exactly gets promoted between environments?"],
    relatedLabSlugs: ["local-image-pipeline", "buildx-cache", "scan-and-reduce"],
    practicalLabSlug: "project-github-actions",
    timeMinutes: 12,
    sources: [DOCS.cache, { title: "GitHub Actions with Docker", url: "https://docs.docker.com/build/ci/github-actions/", publisher: "Docker Docs" }],
    weekOffset: 0,
  },
  {
    slug: "iq-mcq-expose",
    format: "MULTIPLE_CHOICE",
    difficulty: "EASY",
    level: "BEGINNER",
    category: "docker",
    topics: ["networking", "dockerfile"],
    title: "What does EXPOSE do?",
    promptMd: "An image contains `EXPOSE 8080`. Which is true?",
    options: [
      { id: "a", text: "Port 8080 is published on the host automatically." },
      { id: "b", text: "It documents the port; publishing still requires -p (or -P to publish all exposed ports)." },
      { id: "c", text: "Other containers can only reach the service on exposed ports." },
      { id: "d", text: "It opens port 8080 in the host firewall." },
    ],
    correctOptionId: "b",
    referenceAnswerMd: "**b.** EXPOSE is metadata. `-p host:container` publishes; `-P` publishes all exposed ports to random host ports. Containers on a shared network can reach any listening port regardless of EXPOSE.",
    explanationMd: "",
    keyPoints: [kp("EXPOSE is documentation; -p publishes", "document", "-p")],
    hints: [],
    relatedLabSlugs: ["run-nginx"],
    timeMinutes: 2,
    sources: [DOCS.dockerfile],
    weekOffset: 0,
  },
  {
    slug: "iq-debug-dockerfile-security",
    format: "CONFIG_DEBUG",
    difficulty: "MEDIUM",
    level: "ADVANCED",
    category: "docker",
    topics: ["dockerfile", "security", "image-optimization"],
    title: "Review this Dockerfile",
    scenarioMd: "```dockerfile\nFROM ubuntu:latest\nRUN apt-get update\nRUN apt-get install -y python3 python3-pip curl vim\nCOPY . /app\nRUN pip3 install -r /app/requirements.txt\nENV API_KEY=sk_live_123\nEXPOSE 5000\nCMD python3 /app/app.py\n```",
    promptMd: "Do a code review of this Dockerfile. List at least six problems and how to fix each.",
    referenceAnswerMd: `
1. \`ubuntu:latest\` – unpinned, large base. Use a pinned slim base (\`python:3.12-slim\`) or digest.
2. Separate \`apt-get update\` and \`install\` – stale cache layer bugs; combine, add \`--no-install-recommends\`, clean \`/var/lib/apt/lists/*\`.
3. Unneeded tools (\`vim\`, \`curl\`) increase size and attack surface.
4. \`COPY . /app\` before dependency install – breaks caching; copy \`requirements.txt\` first. Add \`.dockerignore\`.
5. \`pip install\` without \`--no-cache-dir\` keeps caches in the layer.
6. **Secret in ENV** – visible in image metadata; inject at runtime / secret store and rotate the key.
7. Runs as **root** – add a non-root \`USER\`.
8. Shell-form \`CMD\` – app isn't PID 1 and misses SIGTERM; use exec form.
9. No \`HEALTHCHECK\` (optional, depending on the orchestrator).
`,
    explanationMd: "",
    keyPoints: [
      kp("Pin a slim base image, avoid latest", "latest", "pin", "slim"),
      kp("Combine apt update+install and clean lists", "apt-get update", "combine", "lists", "no-install-recommends"),
      kp("Order COPY for cache efficiency", "requirements.txt", "cache", "order"),
      kp("Secret in ENV leaks", "secret", "api_key", "env"),
      kp("Run as non-root USER", "user", "root"),
      kp("Exec-form CMD", "exec form", "pid 1"),
      kp("Remove unnecessary packages", "vim", "curl", "attack surface", "unnecessary"),
    ],
    hints: ["Think size, cache, security and signals."],
    relatedLabSlugs: ["harden-container", "multistage-build"],
    timeMinutes: 8,
    sources: [DOCS.bestPractices, DOCS.dockerfile],
    weekOffset: 0,
  },
  {
    slug: "iq-swarm-vs-compose",
    format: "SCENARIO",
    difficulty: "MEDIUM",
    level: "ADVANCED",
    category: "docker",
    topics: ["orchestration", "swarm"],
    title: "When is Compose no longer enough?",
    promptMd: "Your app runs with Docker Compose on one server. The business now needs it to survive a server failure. What changes, and what are your options (Swarm vs Kubernetes vs managed services)?",
    referenceAnswerMd: `
Compose manages containers on **one** engine; a host failure takes everything down. You need **multiple nodes + an orchestrator** that reschedules work, plus state that isn't tied to one host.

- **Docker Swarm**: built into the engine, reuses Compose syntax (\`docker stack deploy\`), overlay networking, routing mesh, secrets, rolling updates. Simple; smaller ecosystem.
- **Kubernetes**: industry standard, rich ecosystem (ingress, autoscaling, operators, GitOps), higher complexity – often via managed offerings (EKS/GKE/AKS).
- **Managed container services** (ECS, Cloud Run, Azure Container Apps): least operations.

Regardless: 3 managers/control-plane nodes for quorum, stateful data on replicated storage or managed databases, health checks, a load balancer in front, and infrastructure as code.
`,
    explanationMd: "",
    keyPoints: [
      kp("Compose is single-host", "single host", "one host", "single-host", "one server"),
      kp("Need multiple nodes + orchestrator to reschedule", "orchestrat", "reschedul", "nodes"),
      kp("Swarm option and its trade-offs", "swarm"),
      kp("Kubernetes / managed alternatives", "kubernetes", "managed", "ecs", "eks", "gke", "aks"),
      kp("State / data must be replicated or external", "state", "database", "storage", "replicat"),
      kp("Quorum (3 managers)", "quorum", "3 manager", "three"),
    ],
    hints: [],
    relatedLabSlugs: ["swarm-replicated-service", "project-swarm-multinode"],
    timeMinutes: 8,
    sources: [DOCS.swarm],
    weekOffset: 0,
  },

  // ───────────── Week +1 (scheduled) ─────────────
  {
    slug: "iq-overlay-networks",
    format: "SCENARIO",
    difficulty: "HARD",
    level: "ADVANCED",
    category: "networking",
    topics: ["networking", "swarm"],
    title: "How do containers on different hosts talk?",
    promptMd: "Explain how two Swarm service tasks on different hosts communicate over an overlay network, and how the routing mesh delivers a request sent to any node's published port.",
    referenceAnswerMd: `
- An **overlay network** creates a distributed L2 network across nodes using **VXLAN** encapsulation (UDP 4789); control-plane state is gossiped between nodes (TCP/UDP 7946), cluster management on 2377.
- Each task gets an IP on the overlay; the service name resolves via embedded DNS to a **virtual IP (VIP)**, and **IPVS** load-balances across healthy tasks.
- **Routing mesh**: published ports listen on every node (ingress network). A request to any node is forwarded via IPVS to a task, even on another node.
- Optional encryption of overlay traffic: \`--opt encrypted\` (IPsec).
`,
    explanationMd: "",
    keyPoints: [
      kp("VXLAN encapsulation", "vxlan"),
      kp("Service VIP + embedded DNS", "vip", "virtual ip", "dns"),
      kp("IPVS load balancing", "ipvs", "load balanc"),
      kp("Routing mesh / ingress network on every node", "routing mesh", "ingress", "every node"),
      kp("Required ports (2377, 7946, 4789)", "4789", "7946", "2377"),
    ],
    hints: [],
    relatedLabSlugs: ["swarm-stack-secrets"],
    timeMinutes: 8,
    sources: [{ title: "Overlay network driver", url: "https://docs.docker.com/engine/network/drivers/overlay/", publisher: "Docker Docs" }, DOCS.swarm],
    weekOffset: 1,
  },
  {
    slug: "iq-cgroups-limits",
    format: "MULTIPLE_CHOICE",
    difficulty: "MEDIUM",
    level: "INTERMEDIATE",
    category: "docker",
    topics: ["resources"],
    title: "CPU limits",
    promptMd: "A container runs with `--cpus 0.5` on a 4-core host and the app tries to use 100% of one core. What happens?",
    options: [
      { id: "a", text: "The container is killed when it exceeds 50%." },
      { id: "b", text: "It is throttled by the CFS quota to about half a core on average." },
      { id: "c", text: "It is pinned to core 0 at 50% frequency." },
      { id: "d", text: "The limit only applies when the host is under contention." },
    ],
    correctOptionId: "b",
    referenceAnswerMd: "**b.** `--cpus` sets a CFS quota/period; the cgroup is throttled once it uses its quota in each period. CPU limits throttle, memory limits kill. (`--cpu-shares` is the relative weight that only matters under contention.)",
    explanationMd: "",
    keyPoints: [kp("CPU limits throttle via CFS quota", "throttl", "quota")],
    hints: [],
    relatedLabSlugs: ["resource-limits"],
    timeMinutes: 2,
    sources: [DOCS.resources, DOCS.cgroups],
    weekOffset: 1,
  },
  {
    slug: "iq-cli-compose-override",
    format: "COMMAND_LINE",
    difficulty: "MEDIUM",
    level: "INTERMEDIATE",
    category: "docker",
    topics: ["compose"],
    title: "Production Compose without dev overrides",
    promptMd: "A repo has `compose.yaml`, `compose.override.yaml` (dev) and `compose.prod.yaml`. Give the commands to (1) render the final production configuration, (2) deploy it as project `shop-prod`.",
    referenceAnswerMd: "```bash\ndocker compose -f compose.yaml -f compose.prod.yaml config\ndocker compose -p shop-prod -f compose.yaml -f compose.prod.yaml up -d\n```\n`compose.override.yaml` is only applied automatically when no `-f` is given – passing files explicitly excludes it. `config` shows the merged, interpolated result for review.",
    explanationMd: "",
    keyPoints: [
      kp("Pass files explicitly with -f in order", "-f compose.yaml", "-f"),
      kp("Override file is skipped when -f is used", "override"),
      kp("docker compose config to render", "config"),
      kp("-p for project name", "-p"),
    ],
    hints: [],
    relatedLabSlugs: ["compose-override-files"],
    practicalLabSlug: "compose-override-files",
    timeMinutes: 3,
    sources: [{ title: "Merge Compose files", url: "https://docs.docker.com/compose/how-tos/multiple-compose-files/merge/", publisher: "Docker Docs" }],
    weekOffset: 1,
  },
  {
    slug: "iq-incident-noisy-neighbour",
    format: "INCIDENT",
    difficulty: "HARD",
    level: "SENIOR",
    category: "incident-management",
    topics: ["resources", "operations"],
    title: "One container slows down the whole host",
    promptMd: "Latency on all services on a shared Docker host spiked. You suspect a noisy neighbour. How do you find it, contain it immediately, and prevent recurrence?",
    referenceAnswerMd: `
**Find**: \`docker stats --no-stream\` (CPU, memory, block I/O, PIDs per container); host tools (\`top\`, \`iostat\`, \`pidstat\`) and map PIDs to containers via cgroup path (\`/proc/<pid>/cgroup\`); check \`docker events\` for restarts.

**Contain now**: \`docker update --cpus 1 --memory 1g --pids-limit 500 <ctr>\` applies limits live without a restart; or pause/stop it if non-critical; communicate status.

**Prevent**: default resource limits for every service (Compose \`deploy.resources\`), \`--pids-limit\`, I/O weights, separate critical workloads, alerting on throttling/OOM metrics (cAdvisor → Prometheus), capacity planning. Write a post-incident review.
`,
    explanationMd: "",
    keyPoints: [
      kp("docker stats / host tools to identify", "docker stats", "top", "iostat"),
      kp("docker update applies limits live", "docker update"),
      kp("Default limits for every workload", "limit", "resources"),
      kp("Monitoring/alerting (cAdvisor/Prometheus)", "monitor", "alert", "prometheus", "cadvisor"),
      kp("Post-incident review / communication", "post-incident", "postmortem", "review", "communicat"),
    ],
    hints: [],
    relatedLabSlugs: ["resource-limits", "env-file-ulimits"],
    timeMinutes: 10,
    sources: [DOCS.resources, { title: "docker container update", url: "https://docs.docker.com/reference/cli/docker/container/update/", publisher: "Docker Docs" }],
    weekOffset: 1,
  },
  {
    slug: "iq-seccomp-capabilities",
    format: "SECURITY",
    difficulty: "HARD",
    level: "ADVANCED",
    category: "devsecops",
    topics: ["security"],
    title: "Capabilities vs seccomp vs AppArmor",
    promptMd: "Explain what Linux capabilities, seccomp and AppArmor each restrict in a container, and give one concrete hardening example for each.",
    referenceAnswerMd: `
- **Capabilities** split root's privileges (e.g. CAP_NET_ADMIN, CAP_SYS_ADMIN). Example: \`--cap-drop ALL --cap-add NET_BIND_SERVICE\`.
- **Seccomp** filters **system calls**. Docker's default profile blocks dozens (e.g. \`mount\`, \`kexec_load\`); custom profiles can deny more: \`--security-opt seccomp=profile.json\`.
- **AppArmor** (or SELinux) is **mandatory access control** on files, paths and operations via profiles: \`--security-opt apparmor=docker-nginx\`.

They are layers of defence in depth: a capability check, a syscall filter and a MAC policy must all allow an action. Never use \`--privileged\` or \`seccomp=unconfined\` in production.
`,
    explanationMd: "",
    keyPoints: [
      kp("Capabilities split root privileges", "capabilit", "cap_"),
      kp("Seccomp filters syscalls", "seccomp", "syscall"),
      kp("AppArmor/SELinux mandatory access control", "apparmor", "selinux", "mandatory access"),
      kp("Defence in depth", "defence in depth", "defense in depth", "layer"),
    ],
    hints: [],
    relatedLabSlugs: ["linux-capabilities", "seccomp-profile"],
    timeMinutes: 7,
    sources: [DOCS.seccomp, DOCS.capabilities, DOCS.security],
    weekOffset: 1,
  },
];
