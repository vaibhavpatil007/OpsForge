import { DOCS, K8S_DOCS as D, kp, type InterviewQuestionSpec, type SourceRef } from "./types";

const docker = (title: string, path: string): SourceRef => ({ title, url: `https://docs.docker.com/${path}`, publisher: "Docker Docs" });
const k8s = (title: string, path: string): SourceRef => ({ title, url: `https://kubernetes.io/docs/${path}`, publisher: "Kubernetes Docs" });

/**
 * Additional weekly challenges, two per technology per week, each tied to a
 * hands-on lab or scenario. Original content checked against the listed
 * official documentation. weekOffset continues the calendar of the main banks.
 */
export const dockerWeeklyExtra: InterviewQuestionSpec[] = [
  // ───────────── Week +1 ─────────────
  {
    slug: "iq-mcq-published-port-loopback",
    format: "MULTIPLE_CHOICE",
    difficulty: "EASY",
    level: "BEGINNER",
    category: "networking",
    topics: ["ports", "networking"],
    title: "Published, but connection reset",
    promptMd: "The container starts and the port is published, yet requests fail. What is the cause?\n\n```\n$ docker run -d --name api -p 8080:8080 api:1.4\n$ docker logs api\nListening on http://127.0.0.1:8080\n$ curl localhost:8080\ncurl: (56) Recv failure: Connection reset by peer\n```",
    options: [
      { id: "a", text: "Port 8080 is already used by another process on the host." },
      { id: "b", text: "The app listens on the container's own loopback; published ports are forwarded to the container's network interface." },
      { id: "c", text: "The Dockerfile has no EXPOSE 8080 instruction." },
      { id: "d", text: "Published ports only work with --network host." },
    ],
    correctOptionId: "b",
    referenceAnswerMd: "**b.** Inside a container, `127.0.0.1` is the container's private loopback. Docker forwards the published port to the container's `eth0` address, where nothing listens – hence the reset. Make the app bind `0.0.0.0`; to restrict exposure, publish on the host's loopback instead: `-p 127.0.0.1:8080:8080`.",
    explanationMd: "A port conflict would stop the container from starting (a), EXPOSE is documentation only (c), and host networking would 'work' by removing isolation – not the fix (d).",
    keyPoints: [kp("Bind 0.0.0.0 inside the container; container loopback is unreachable via -p", "0.0.0.0", "loopback", "127.0.0.1")],
    hints: ["Which interface does the published port reach?"],
    relatedLabSlugs: ["scenario-localhost-bind", "publish-loopback"],
    practicalLabSlug: "scenario-localhost-bind",
    timeMinutes: 2,
    sources: [docker("Port publishing and mapping", "engine/network/port-publishing/"), DOCS.network],
    weekOffset: 1,
  },
  {
    slug: "iq-cli-docker-update-memory",
    format: "COMMAND_LINE",
    difficulty: "MEDIUM",
    level: "INTERMEDIATE",
    category: "docker",
    topics: ["resources", "operations"],
    title: "More memory for a job you can't restart",
    scenarioMd: "Container **indexer** was started with `--memory 512m` and is close to its limit. It is halfway through a six-hour run, so restarting is not an option.",
    promptMd: "Raise its memory limit to 2 GB **without restarting it**. Give the command, explain why the obvious form may fail, and show how you would verify the change.",
    referenceAnswerMd: `
~~~bash
docker update --memory 2g --memory-swap 2g indexer     # or a larger --memory-swap to allow swap
docker inspect -f '{{.HostConfig.Memory}} {{.HostConfig.MemorySwap}}' indexer
docker stats --no-stream indexer                         # LIMIT column shows 2GiB
~~~
- \`docker update\` changes the container's cgroup limits **live** – no restart, no lost state.
- \`docker update --memory 2g\` alone fails with *Memory limit should be smaller than already set memoryswap limit*: when only \`--memory 512m\` was given at creation, memory+swap was set to **1g** (twice the memory). Raise \`--memory-swap\` together with \`--memory\` (set it equal to disable swap).
- The change lives only on this container: also update the run command / Compose file, or the next deployment brings the old limit back.
`,
    explanationMd: "Strong answers use docker update, know the memory/memory-swap coupling and verify through inspect or stats.",
    keyPoints: [
      kp("docker update changes limits live", "docker update"),
      kp("memory-swap must be raised too", "memory-swap", "swap"),
      kp("Verify with inspect or stats", "inspect", "stats"),
      kp("Persist the change in the deployment definition", "compose", "persist", "run command", "definition"),
    ],
    hints: ["Memory and swap limits are linked."],
    relatedLabSlugs: ["live-resource-update", "resource-limits"],
    practicalLabSlug: "live-resource-update",
    timeMinutes: 4,
    sources: [docker("docker container update", "reference/cli/docker/container/update/"), DOCS.resources],
    weekOffset: 1,
  },

  // ───────────── Week +2 ─────────────
  {
    slug: "iq-troubleshoot-bind-mount-shadow",
    format: "TROUBLESHOOTING",
    difficulty: "MEDIUM",
    level: "INTERMEDIATE",
    category: "docker-troubleshooting",
    topics: ["storage", "troubleshooting"],
    title: "Cannot find module after adding a volume",
    scenarioMd: "To keep user uploads, a developer added `volumes: [\"./uploads:/usr/src/app\"]` to the api service. Since then the container restarts constantly and logs `Error: Cannot find module '/usr/src/app/index.js'`. The image hasn't changed.",
    promptMd: "Explain what happened and fix it. Would a named volume have behaved differently?",
    referenceAnswerMd: `
- A **bind mount replaces** the content of its target directory. Mounting \`./uploads\` on \`/usr/src/app\` – the image's application directory – hides the code, so \`index.js\` "disappears".
- Fix: mount only where the data belongs, e.g. \`./uploads:/usr/src/app/uploads\` (make sure the app user can write there).
- A **named volume** is different only once: when an **empty** named volume is mounted, Docker copies the image's content at that path into it. That would have hidden the problem at first – and then frozen the old code in the volume, so the next image update would silently run stale code. Bind mounts never copy; the host side always wins.
- Rule: keep code in the image, mount data into a dedicated sub-directory.
`,
    explanationMd: "Look for the obscuring behaviour of mounts, the correct target path and the named-volume pre-population subtlety.",
    keyPoints: [
      kp("A mount hides the image's content at the target", "hide", "obscure", "replace", "shadow"),
      kp("Mount data into a sub-directory", "subdirectory", "sub-directory", "uploads"),
      kp("Empty named volumes are pre-populated from the image", "copy", "populate", "pre-populated", "empty"),
    ],
    hints: ["What is at /usr/src/app in the image?"],
    relatedLabSlugs: ["scenario-bind-mount-shadow", "bind-mounts"],
    practicalLabSlug: "scenario-bind-mount-shadow",
    timeMinutes: 5,
    sources: [DOCS.bindMounts, DOCS.volumes],
    weekOffset: 2,
  },
  {
    slug: "iq-explain-compose-stale-image",
    format: "EXPLAIN_OUTPUT",
    difficulty: "MEDIUM",
    level: "INTERMEDIATE",
    category: "docker",
    topics: ["compose", "images"],
    title: "Compose says Running, but the code is old",
    scenarioMd: "The api service in compose.yaml has `build: ./api` and `image: shop-api:latest`. It was built and started last week.",
    promptMd: "Explain this output and give the commands that actually deploy the new code.\n\n```\n$ git pull && docker compose up -d\n[+] Running 2/2\n ✔ Container shop-db-1   Running\n ✔ Container shop-api-1  Running\n$ curl -s localhost:3000/version\n1.8.0          # main is at 1.9.0\n```",
    referenceAnswerMd: `
- \`docker compose up\` **builds only when the image doesn't exist**. \`shop-api:latest\` exists from last week's build, so nothing was rebuilt.
- Compose recreates a container only when its configuration or image changed. Neither did, so both containers were left **Running** as they were.
- Deploy the new code: \`docker compose up -d --build\` (or \`docker compose build api && docker compose up -d\`). Compose then sees a new image ID and recreates \`shop-api-1\`.
- In pipelines, tag images with the version or commit (\`shop-api:1.9.0\`) instead of \`latest\` – the change of tag forces the recreate and makes rollbacks explicit.
`,
    explanationMd: "Key: build happens only for missing images; recreate only on config/image change.",
    keyPoints: [
      kp("Compose does not rebuild an existing image", "rebuild", "build", "exists"),
      kp("Containers are only recreated when config or image changes", "recreate", "changed", "config"),
      kp("Use --build", "--build"),
      kp("Unique tags instead of latest", "tag", "latest", "commit", "version"),
    ],
    hints: ["When does compose up run a build?"],
    relatedLabSlugs: ["compose-node-mongo", "local-image-pipeline"],
    timeMinutes: 4,
    sources: [docker("docker compose up", "reference/cli/docker/compose/up/"), docker("Compose Build Specification", "reference/compose-file/build/")],
    weekOffset: 2,
  },

  // ───────────── Week +3 ─────────────
  {
    slug: "iq-config-multistage-go",
    format: "CONFIG_DEBUG",
    difficulty: "MEDIUM",
    level: "INTERMEDIATE",
    category: "docker",
    topics: ["dockerfile", "multi-stage"],
    title: "Three bugs in a multi-stage build",
    promptMd: "This build fails, and once it builds the container won't start. Find all three problems.\n\n```dockerfile\nFROM golang:1.23 AS build\nWORKDIR /src\nCOPY go.mod go.sum ./\nRUN go mod download\nCOPY . .\nRUN CGO_ENABLED=0 go build -o /out/api ./cmd/api\n\nFROM gcr.io/distroless/static\nCOPY --from=builder /out/api /api\nUSER nonroot\nENTRYPOINT [\"api\"]\n```\n\n`.dockerignore`:\n```\n*\n!cmd/\n!internal/\n```",
    referenceAnswerMd: `
1. **.dockerignore allowlist misses go.mod / go.sum.** \`*\` excludes everything, only \`cmd/\` and \`internal/\` are re-included, so \`COPY go.mod go.sum ./\` fails with *not found*. Add \`!go.mod\` and \`!go.sum\`.
2. **Wrong stage name.** The first stage is \`AS build\`, but \`COPY --from=builder\` references **builder** – an unknown stage name is treated as an image reference, so BuildKit tries to pull \`builder\` and fails. Use \`--from=build\`.
3. **ENTRYPOINT can't find the binary.** Exec form without a path looks the name up in \`PATH\`, and \`/\` isn't on it: *executable file not found in $PATH*. Use \`ENTRYPOINT ["/api"]\`.
`,
    explanationMd: "Each bug only shows up after the previous one is fixed – good answers find all three by reading, not by trial and error.",
    keyPoints: [
      kp(".dockerignore excludes go.mod/go.sum", "dockerignore", "go.mod", "context"),
      kp("--from must name an existing stage", "stage", "builder", "--from"),
      kp("ENTRYPOINT needs an absolute path", "absolute", "path", "/api"),
    ],
    hints: ["Read the .dockerignore as an allowlist.", "What does Docker do with an unknown --from name?"],
    relatedLabSlugs: ["scenario-broken-release-build", "multistage-build", "dockerignore-context"],
    practicalLabSlug: "scenario-broken-release-build",
    timeMinutes: 5,
    sources: [DOCS.multistage, DOCS.dockerfile, docker("Build context – .dockerignore files", "build/concepts/context/")],
    weekOffset: 3,
  },
  {
    slug: "iq-perf-log-growth",
    format: "PERFORMANCE",
    difficulty: "MEDIUM",
    level: "INTERMEDIATE",
    category: "docker",
    topics: ["logging", "operations"],
    title: "Logs that fill the disk",
    scenarioMd: "A 50 GB host is out of disk. `/var/lib/docker/containers/<id>/<id>-json.log` is 38 GB, and `docker logs --tail 100` on that container takes about a minute.",
    promptMd: "Why did this happen, what do you do right now, and how do you prevent it for every container on the host?",
    referenceAnswerMd: `
**Why:** the default \`json-file\` driver doesn't rotate unless \`max-size\`/\`max-file\` are set – every line ever printed is kept. Reading or tailing a huge JSON file is slow too.

**Now:**
- Recreate the container with rotation (\`--log-opt max-size=10m --log-opt max-file=3\`) – log options are fixed at creation; removing the old container deletes its log file.
- If it can't be recreated yet, emptying the file in place (\`truncate -s 0 <LogPath>\`) is the emergency last resort. Never \`rm\` it: the daemon keeps the file open, so no space is freed.

**Prevent:**
- Defaults in \`/etc/docker/daemon.json\`: \`{"log-driver": "local"}\` or json-file with \`"log-opts": {"max-size": "10m", "max-file": "3"}\` – they apply to containers created **after** the engine restart.
- The \`local\` driver rotates by default (about 100 MB per container) and stores logs compressed.
- Ship logs to a central system for retention, reduce noisy log levels, and alert on disk usage.
`,
    explanationMd: "Good answers know rotation is off by default, that options apply at creation time, and why deleting an open file frees nothing.",
    keyPoints: [
      kp("json-file has no rotation by default", "rotation", "max-size", "default"),
      kp("Log options apply at container creation; recreate", "recreate", "creation", "created"),
      kp("Deleting an open log file frees nothing; truncate only as last resort", "truncate", "open", "rm"),
      kp("Daemon-wide defaults or the local driver", "daemon.json", "local"),
    ],
    hints: ["Which logging driver options exist, and when are they applied?"],
    relatedLabSlugs: ["scenario-log-flood", "logging-and-daemon"],
    practicalLabSlug: "scenario-log-flood",
    timeMinutes: 6,
    sources: [DOCS.logging, docker("JSON File logging driver", "engine/logging/drivers/json-file/"), docker("Local file logging driver", "engine/logging/drivers/local/")],
    weekOffset: 3,
  },

  // ───────────── Week +4 ─────────────
  {
    slug: "iq-arch-shared-redis-compose",
    format: "ARCHITECTURE",
    difficulty: "HARD",
    level: "ADVANCED",
    category: "docker",
    topics: ["compose", "networking", "architecture"],
    title: "Two teams, one Redis",
    scenarioMd: "Two teams deploy their own Compose projects (**shop** and **billing**) on the same host. Both need the Redis cache owned by a third project, **platform**. Today shop publishes Redis on the host's port 6379 so billing can reach it.",
    promptMd: "Design how the projects should share Redis. Cover networking, isolation, lifecycle and start-up order.",
    referenceAnswerMd: `
- **Networking:** each Compose project has its own default network, which is why they can't see each other. Create a dedicated network outside Compose (\`docker network create platform-net\`) and declare it in each project as \`external: true\`. Attach Redis and only the services that need it; they resolve \`cache\` by service name. Stop publishing 6379 on the host.
- **Isolation:** consumers join only the shared network they need (they keep their private default networks). For stricter separation, use one shared network per consumer. Turn on Redis AUTH / ACLs, since several teams now share it.
- **Lifecycle:** the platform team owns the network and Redis. \`docker compose down\` in a consumer project never deletes an **external** network. Alternatively, put the shared services in one Compose file that the others pull in with \`include\` – but then one project owns their lifecycle.
- **Start-up order:** \`depends_on\` only works inside one project. Consumers must retry connections with back-off (or wait on a health check of their own).
- **Capacity:** limits on Redis (\`maxmemory\`, container memory limit) and per-client monitoring – a shared dependency is a shared failure domain.
`,
    explanationMd: "Looks for external networks, why host publishing is worse, cross-project lifecycle and the depends_on limitation.",
    keyPoints: [
      kp("Shared external network instead of host port", "external", "network create"),
      kp("Isolation: only consumers attach; no host publishing; auth", "isolation", "auth", "publish"),
      kp("Lifecycle/ownership of the shared network and service", "owner", "lifecycle", "down", "include"),
      kp("depends_on doesn't cross projects: retry", "depends_on", "retry", "back-off", "backoff"),
    ],
    hints: ["Which network does each Compose project create by default?"],
    relatedLabSlugs: ["compose-external-network", "multi-tier-isolation"],
    practicalLabSlug: "compose-external-network",
    timeMinutes: 8,
    sources: [docker("Networking in Compose", "compose/how-tos/networking/"), docker("Use include to modularize Compose files", "compose/how-tos/multiple-compose-files/include/"), DOCS.network],
    weekOffset: 4,
  },
  {
    slug: "iq-sec-env-var-secrets",
    format: "SECURITY",
    difficulty: "MEDIUM",
    level: "INTERMEDIATE",
    category: "devsecops",
    topics: ["security", "secrets"],
    title: "Passwords in environment variables",
    promptMd: "A service on a single Docker host (no Swarm, no Kubernetes) receives `DB_PASSWORD` through `-e`. Who and what can read that value, and what would you do instead?",
    referenceAnswerMd: `
**Exposure of environment variables:**
- \`docker inspect\` shows them in plain text to anyone with Docker access.
- Inside the container: \`/proc/<pid>/environ\`, and every child process inherits them.
- They leak easily into crash reports, debug endpoints, \`env\` dumps in logs and support bundles, and \`.env\`/compose files committed to git.

**Instead:**
- Deliver secrets as **files**. Compose \`secrets:\` with \`file:\` mounts them at \`/run/secrets/<name>\` – read-only and never part of \`docker inspect\` output.
- Prefer apps/images that support the \`*_FILE\` convention (e.g. \`POSTGRES_PASSWORD_FILE=/run/secrets/db_password\`).
- Protect the source file (root-only permissions, outside the repository), rotate regularly, and keep secrets out of images entirely – build-time secrets go through BuildKit \`--secret\`, never \`ARG\`/\`ENV\`.
`,
    explanationMd: "Strong answers list concrete leak paths and give a file-based alternative that works without an orchestrator.",
    keyPoints: [
      kp("Visible in docker inspect", "inspect"),
      kp("Visible to processes/children and leaks via logs or crash dumps", "environ", "child", "log", "dump"),
      kp("Use file-based secrets (/run/secrets, Compose secrets)", "/run/secrets", "secrets", "file"),
      kp("_FILE convention / keep out of git and images", "_file", "git", "buildkit", "--secret"),
    ],
    hints: ["Where can you see a container's environment from the host?"],
    relatedLabSlugs: ["scenario-leaked-secret", "build-secrets"],
    timeMinutes: 5,
    sources: [docker("Secrets in Compose", "compose/how-tos/use-secrets/"), DOCS.buildSecrets, DOCS.security],
    weekOffset: 4,
  },
];

export const kubernetesWeeklyExtra: InterviewQuestionSpec[] = [
  // ───────────── Week +1 ─────────────
  {
    slug: "k8s-iq-mcq-job-immutable",
    format: "MULTIPLE_CHOICE",
    difficulty: "EASY",
    level: "INTERMEDIATE",
    category: "kubernetes",
    topics: ["jobs", "workloads"],
    title: "Editing a Job that already exists",
    promptMd: "You fixed the image in `migrate.yaml`, but applying it fails:\n\n```\n$ kubectl apply -f migrate.yaml\nThe Job \"migrate\" is invalid: spec.template: Invalid value: ...: field is immutable\n```\n\nWhat is the right way to run the corrected migration?",
    options: [
      { id: "a", text: "kubectl apply --force-conflicts -f migrate.yaml" },
      { id: "b", text: "Delete the Job and create it again (or kubectl replace --force -f migrate.yaml)." },
      { id: "c", text: "Raise backoffLimit so the Job retries with the new image." },
      { id: "d", text: "kubectl rollout restart job/migrate" },
    ],
    correctOptionId: "b",
    referenceAnswerMd: "**b.** A Job's Pod template is immutable once created – a Job is a record of one run. Delete and recreate it (`kubectl replace --force` does both). In pipelines, give each run a unique name (e.g. `generateName` or a version suffix) and set `ttlSecondsAfterFinished` so finished Jobs are cleaned up.",
    explanationMd: "--force-conflicts is about server-side apply field ownership (a), retries reuse the same template (c), and rollout works only for Deployments, StatefulSets and DaemonSets (d).",
    keyPoints: [kp("Job templates are immutable: recreate", "immutable", "delete", "recreate", "replace")],
    hints: ["What kind of object is a Job – a desired state that keeps running, or a single run?"],
    relatedLabSlugs: ["scenario-k8s-job-secret", "k8s-jobs-cronjobs"],
    practicalLabSlug: "scenario-k8s-job-secret",
    timeMinutes: 2,
    sources: [D.job],
    weekOffset: 1,
  },
  {
    slug: "k8s-iq-scenario-init-vs-sidecar",
    format: "SCENARIO",
    difficulty: "MEDIUM",
    level: "INTERMEDIATE",
    category: "kubernetes",
    topics: ["pods", "init-containers", "sidecars"],
    title: "Init container or sidecar?",
    scenarioMd: "A web Pod needs three helpers: (1) check that the database schema version matches before the app starts, (2) fetch TLS certificates at start-up and refresh them every hour, (3) ship the app's log files to a central system.",
    promptMd: "Which Pod pattern fits each helper, and why? What do native sidecar containers change?",
    referenceAnswerMd: `
1. **Schema check → init container.** Init containers run in order and must succeed before app containers start; a failure is retried and the app never starts against the wrong schema.
2. **Certificates → both.** An init container fetches the first certificate (the app needs it to start); a long-running helper refreshes it into a shared volume. As a **native sidecar** (an entry in \`initContainers\` with \`restartPolicy: Always\`) one container can do both: it starts – and with a startup probe, becomes ready – before the app, then keeps running.
3. **Log shipping → sidecar** sharing the log volume (or better: log to stdout and let the node agent collect).

**Native sidecars** (stable since Kubernetes 1.33) start before the app containers, are restarted independently, keep running for the Pod's lifetime, are stopped **after** the app containers, and don't prevent a Job from completing – the old "regular second container" pattern had none of these guarantees.
`,
    explanationMd: "Good answers tie the pattern to lifecycle: run-to-completion before start vs. running alongside, plus the native sidecar ordering guarantees.",
    keyPoints: [
      kp("Init containers run to completion, in order, before the app", "init container", "completion", "before"),
      kp("Sidecars run alongside for the Pod's lifetime", "sidecar", "alongside", "lifetime"),
      kp("Native sidecar: initContainers with restartPolicy Always", "restartpolicy", "always", "native"),
      kp("Native sidecars start before and stop after the app; don't block Jobs", "stop after", "job", "order"),
    ],
    hints: ["Which helpers have to finish, and which have to keep running?"],
    relatedLabSlugs: ["k8s-init-containers", "k8s-emptydir-sidecar"],
    practicalLabSlug: "k8s-init-containers",
    timeMinutes: 6,
    sources: [k8s("Init Containers", "concepts/workloads/pods/init-containers/"), k8s("Sidecar Containers", "concepts/workloads/pods/sidecar-containers/")],
    weekOffset: 1,
  },

  // ───────────── Week +2 ─────────────
  {
    slug: "k8s-iq-config-probe-review",
    format: "CONFIG_DEBUG",
    difficulty: "MEDIUM",
    level: "INTERMEDIATE",
    category: "kubernetes-troubleshooting",
    topics: ["probes", "troubleshooting"],
    title: "Review these health checks",
    scenarioMd: "A JVM service needs up to 90 seconds to start. `/health` checks the process **and** its database connection.",
    promptMd: "Find the problems in this container spec and fix them.\n\n```yaml\ncontainers:\n  - name: billing\n    image: registry.example.com/billing:3.2\n    livenessProbe:\n      httpGet: { path: /health, port: 8080 }\n      initialDelaySeconds: 10\n      periodSeconds: 10\n      failureThreshold: 3\n      timeoutSeconds: 1\n```",
    referenceAnswerMd: `
1. **Killed during start-up.** Liveness starts at 10 s and restarts the container after 3 failures – around 40 s, long before the 90 s start completes – so it never comes up. Add a **startupProbe** (e.g. \`periodSeconds: 5\`, \`failureThreshold: 20\` → up to 100 s); liveness and readiness start only after it succeeds.
2. **Liveness depends on the database.** A database outage would make every replica fail liveness and get restarted at once – a cascading outage that restarts cannot fix. Liveness should check only the process itself (e.g. \`/livez\`); dependency checks belong in **readiness**.
3. **No readiness probe.** The Pod receives Service traffic as soon as the container starts. Add \`readinessProbe\` on a readiness endpoint.
4. **timeoutSeconds: 1** is fragile for a JVM under GC pauses or load – use a few seconds.
`,
    explanationMd: "Distinguishes the three probe types and the danger of dependency checks in liveness.",
    keyPoints: [
      kp("Startup probe for slow starts", "startupprobe", "startup probe"),
      kp("Liveness must not check dependencies", "dependency", "database", "cascad"),
      kp("Missing readiness probe", "readiness"),
      kp("Too-short timeout", "timeout"),
    ],
    hints: ["What happens to all replicas if the database is down for two minutes?"],
    relatedLabSlugs: ["scenario-k8s-liveness-slow-start", "k8s-health-probes", "scenario-k8s-not-ready"],
    practicalLabSlug: "scenario-k8s-liveness-slow-start",
    timeMinutes: 6,
    sources: [D.probes, D.podLifecycle],
    weekOffset: 2,
  },
  {
    slug: "k8s-iq-cli-debug-no-shell",
    format: "COMMAND_LINE",
    difficulty: "MEDIUM",
    level: "ADVANCED",
    category: "kubernetes-troubleshooting",
    topics: ["debugging", "kubectl"],
    title: "Debug a container that has no shell",
    scenarioMd: "Pod **pay-7d9f** runs a distroless image: `kubectl exec -it pay-7d9f -- sh` fails with *executable file not found*. Pod **crash-5c2a** (same image family) exits within a second of starting.",
    promptMd: "Which commands let you investigate each Pod, and what should you know about the mechanisms they use?",
    referenceAnswerMd: `
**Running Pod without tools – ephemeral container:**
~~~bash
kubectl debug -it pay-7d9f --image=busybox:1.37 --target=pay -- sh
# inside: ps, netstat -tln, ls /proc/1/root/app (the target's filesystem)
~~~
\`--target\` shares the process namespace of container **pay**, so its processes and, through \`/proc/<pid>/root\`, its files are visible.

**Crashing Pod – debug copy:**
~~~bash
kubectl debug crash-5c2a -it --copy-to=crash-debug --container=app -- sh   # or: -- sleep 1d
~~~
This creates a new Pod with the command replaced (add \`--image\` to swap in an image that has a shell; \`--share-processes\` is set by default on copies). The original stays untouched for evidence.

**Good to know:** ephemeral containers can't be removed or restarted – they disappear with the Pod. Creating them needs RBAC on \`pods/ephemeralcontainers\`, and Pod Security admission still applies. For node-level problems: \`kubectl debug node/<node> -it --image=…\` mounts the node's filesystem at \`/host\`.
`,
    explanationMd: "Expect both modes of kubectl debug, why --target matters, and the operational caveats.",
    keyPoints: [
      kp("Ephemeral container with kubectl debug", "kubectl debug", "ephemeral"),
      kp("--target shares the process namespace", "--target", "process namespace", "/proc"),
      kp("--copy-to for crashing Pods with a changed command", "--copy-to", "copy"),
      kp("Caveats: not removable, RBAC, node debugging", "rbac", "remove", "node/"),
    ],
    hints: ["You can't exec into what doesn't exist – but you can add a container."],
    relatedLabSlugs: ["k8s-ephemeral-debug"],
    practicalLabSlug: "k8s-ephemeral-debug",
    timeMinutes: 6,
    sources: [k8s("Debug Running Pods", "tasks/debug/debug-application/debug-running-pod/"), k8s("Ephemeral Containers", "concepts/workloads/pods/ephemeral-containers/")],
    weekOffset: 2,
  },

  // ───────────── Week +3 ─────────────
  {
    slug: "k8s-iq-troubleshoot-no-pods",
    format: "TROUBLESHOOTING",
    difficulty: "MEDIUM",
    level: "ADVANCED",
    category: "kubernetes-troubleshooting",
    topics: ["quotas", "admission", "troubleshooting"],
    title: "0/3 ready and not a single Pod",
    scenarioMd: "```\n$ kubectl -n team-a get deploy catalog\nNAME      READY   UP-TO-DATE   AVAILABLE   AGE\ncatalog   0/3     0            0           12m\n$ kubectl -n team-a get pods -l app=catalog\nNo resources found in team-a namespace.\n```",
    promptMd: "Where do you look, and what are the most likely causes?",
    referenceAnswerMd: `
No Pods at all means Pod **creation** was rejected – so there is nothing to describe at Pod level. Go one level up:
- \`kubectl -n team-a describe deploy catalog\` → condition \`ReplicaFailure\`.
- \`kubectl -n team-a describe rs -l app=catalog\` → **FailedCreate** events with the API server's reason.
- \`kubectl -n team-a get events --sort-by=.lastTimestamp\`.

Likely causes:
- **ResourceQuota**: compute quotas make requests/limits mandatory (*must specify limits.cpu…*) or the quota is used up (*exceeded quota*). Fix: set resources that fit, or add a LimitRange with defaults.
- **LimitRange**: a container's requests/limits outside the allowed min/max.
- **Pod Security admission** (\`enforce=restricted\`): *violates PodSecurity …* – fix the securityContext.
- **Missing ServiceAccount**: *error looking up service account*.
- **Admission webhooks** (policy engines) denying the Pod.
`,
    explanationMd: "The key insight is to move up to the ReplicaSet when Pods don't exist, then know the admission-time rejection causes.",
    keyPoints: [
      kp("No Pods → look at the ReplicaSet / Deployment events", "replicaset", "describe rs", "failedcreate", "events"),
      kp("ResourceQuota requires/limits resources", "quota", "requests", "limits"),
      kp("LimitRange or Pod Security admission rejections", "limitrange", "podsecurity", "pod security", "admission"),
      kp("Missing ServiceAccount or webhook denial", "serviceaccount", "service account", "webhook"),
    ],
    hints: ["Which object creates the Pods?"],
    relatedLabSlugs: ["scenario-k8s-quota-blocked", "k8s-quota-limitrange"],
    practicalLabSlug: "scenario-k8s-quota-blocked",
    timeMinutes: 5,
    sources: [D.quotas, D.psa, D.deployment],
    weekOffset: 3,
  },
  {
    slug: "k8s-iq-explain-downward-cpu",
    format: "EXPLAIN_OUTPUT",
    difficulty: "MEDIUM",
    level: "INTERMEDIATE",
    category: "kubernetes",
    topics: ["downward-api", "resources"],
    title: "Why does CPU_LIMIT say 1?",
    promptMd: "The container has `limits: { cpu: 250m, memory: 64Mi }`. CPU_LIMIT uses `resourceFieldRef: { resource: limits.cpu }` without a divisor; MEM_LIMIT uses `resourceFieldRef: { resource: limits.memory, divisor: 1Mi }`.\n\n```\n$ kubectl exec deploy/reporter -- sh -c 'echo $CPU_LIMIT $MEM_LIMIT'\n1 64\n```\n\nWhy is CPU_LIMIT 1?",
    options: [
      { id: "a", text: "The CPU limit was not applied to the container." },
      { id: "b", text: "The value is divided by the divisor (default 1 core) and rounded up – use divisor 1m to get 250." },
      { id: "c", text: "The scheduler rounds CPU limits to whole cores." },
      { id: "d", text: "Environment variables can only hold integers, so Kubernetes truncates the value." },
    ],
    correctOptionId: "b",
    referenceAnswerMd: "**b.** Downward API resource values are expressed in units of the `divisor` and rounded **up**. With the default divisor of 1 (one core), 250m becomes 1. Set `divisor: 1m` to get `250`. The memory value is 64 because 64Mi ÷ 1Mi = 64.",
    explanationMd: "Also worth knowing: if a container has no limit, the Downward API exposes the node's allocatable value instead – a classic source of over-sized thread pools.",
    keyPoints: [kp("Divisor and rounding up", "divisor", "round", "1m")],
    hints: ["What unit is the value expressed in?"],
    relatedLabSlugs: ["k8s-downward-api", "k8s-requests-limits-qos"],
    practicalLabSlug: "k8s-downward-api",
    timeMinutes: 2,
    sources: [k8s("Downward API", "concepts/workloads/pods/downward-api/"), k8s("Expose Pod Information to Containers Through Environment Variables", "tasks/inject-data-application/environment-variable-expose-pod-information/")],
    weekOffset: 3,
  },

  // ───────────── Week +4 ─────────────
  {
    slug: "k8s-iq-incident-disk-pressure",
    format: "INCIDENT",
    difficulty: "HARD",
    level: "SENIOR",
    category: "incident-management",
    topics: ["nodes", "eviction", "storage"],
    title: "Pods evicted across a node pool",
    scenarioMd: "Alerts at 14:05: dozens of Pods are `Evicted` with *The node was low on resource: ephemeral-storage*. Three nodes report `DiskPressure=True`, and new Pods stay Pending.",
    promptMd: "Lead the incident: stabilise, find the root cause, and prevent it from happening again.",
    referenceAnswerMd: `
**Stabilise**
- Scope it: \`kubectl get nodes\`, \`kubectl describe node <n>\` (conditions, taint \`node.kubernetes.io/disk-pressure:NoSchedule\` – which is why new Pods are Pending).
- Cordon the worst nodes, and add capacity (scale the pool) if healthy nodes can't take the load. Evicted Pods are only records – their controllers already replaced them; clean them up later.

**Root cause**
- On a node (\`kubectl debug node/<n> -it --image=busybox:1.37\`, filesystem at \`/host\`): \`du\` on \`/host/var/log/pods\`, \`/host/var/lib/kubelet/pods\` (emptyDir) and the container runtime's directory (writable layers, images).
- Typical culprits: an app writing to its container filesystem or an emptyDir without limits, a debug log level after a release, many large images.
- The eviction message names the containers that used the most ephemeral storage – correlate them with recent deploys.

**Prevent**
- \`ephemeral-storage\` requests and limits (and LimitRange defaults); \`emptyDir.sizeLimit\`.
- Kubelet container log rotation (\`containerLogMaxSize\`/\`containerLogMaxFiles\`) and image garbage-collection thresholds.
- Alert on node filesystem usage well before the eviction threshold, and review log levels in release checks.
`,
    explanationMd: "Senior answers separate mitigation from root-cause analysis, know where ephemeral storage is consumed on a node, and close with controls rather than a one-off cleanup.",
    keyPoints: [
      kp("Identify nodes/conditions and the disk-pressure taint", "diskpressure", "taint", "describe node"),
      kp("Mitigate: cordon, add capacity", "cordon", "capacity", "scale"),
      kp("Find consumers: logs, emptyDir, writable layers, images", "emptydir", "log", "image", "du"),
      kp("Prevent: ephemeral-storage requests/limits, sizeLimit, rotation, alerts", "ephemeral-storage", "sizelimit", "rotation", "alert"),
    ],
    hints: ["What counts as ephemeral storage on a node?"],
    relatedLabSlugs: ["k8s-requests-limits-qos", "scenario-k8s-node-notready"],
    timeMinutes: 10,
    sources: [k8s("Node-pressure Eviction", "concepts/scheduling-eviction/node-pressure-eviction/"), D.resources, D.taints],
    weekOffset: 4,
  },
  {
    slug: "k8s-iq-perf-slow-rollout",
    format: "PERFORMANCE",
    difficulty: "MEDIUM",
    level: "ADVANCED",
    category: "kubernetes",
    topics: ["deployments", "rollouts", "probes"],
    title: "A rollout that takes almost two hours",
    scenarioMd: "Deployment **search** has 60 replicas with `maxSurge: 1`, `maxUnavailable: 0`, a readiness probe with `initialDelaySeconds: 60`, `minReadySeconds: 30` and a 1.2 GB image that is pulled on every node.",
    promptMd: "Why is each rollout so slow, and how would you speed it up without risking availability?",
    referenceAnswerMd: `
**Why:** with \`maxSurge: 1\` and \`maxUnavailable: 0\`, the rollout replaces **one Pod at a time**. Each step waits for the image pull, the 60 s initial delay, a passing readiness check and another 30 s of \`minReadySeconds\` – about 100 s or more per Pod, times 60 Pods ≈ 1.5–2 hours.

**Faster, still safe:**
- Raise \`maxSurge\` (e.g. 25 %) while keeping \`maxUnavailable: 0\`, so capacity never drops – this needs spare cluster capacity for the surge Pods.
- Replace the fixed \`initialDelaySeconds\` with a **startupProbe** and a short readiness period, so Pods become ready as soon as they actually are.
- Shrink the image (multi-stage, slimmer base), use immutable tags with \`imagePullPolicy: IfNotPresent\`, or pre-pull the image on nodes.
- Keep \`minReadySeconds\` only as long as you need to catch early crashes, and set \`progressDeadlineSeconds\` so a stuck rollout is detected.
`,
    explanationMd: "Expect the per-Pod time × replicas calculation and levers that keep availability: surge rather than unavailability, probe tuning, image pull time.",
    keyPoints: [
      kp("One Pod at a time × fixed delays", "one at a time", "maxsurge", "per pod"),
      kp("Increase maxSurge, keep maxUnavailable 0", "maxsurge", "maxunavailable", "surge"),
      kp("Startup probe instead of initialDelaySeconds", "startupprobe", "startup probe", "initialdelay"),
      kp("Reduce image pull time", "image", "pull", "pre-pull", "smaller"),
    ],
    hints: ["How long does a single replacement take?"],
    relatedLabSlugs: ["k8s-rolling-update", "scenario-k8s-stuck-rollout"],
    timeMinutes: 6,
    sources: [D.deployment, D.probes],
    weekOffset: 4,
  },
];
