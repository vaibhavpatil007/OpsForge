import { rule, type LabSpec } from "../types";

const MB = 1024 * 1024;

/**
 * Second set of additional labs, keyed by module slug and merged into the
 * modules in src/index.ts after `extraLabs`.
 */
export const moreLabs: Record<string, LabSpec[]> = {
  // ───────────────────────── Level 1 ─────────────────────────
  "docker-fundamentals": [
    {
      slug: "format-filter-queries",
      title: "Query Docker with --filter and --format",
      difficulty: "EASY",
      stage: "BEGINNER",
      estimatedMinutes: 12,
      objective: "Answer questions about a busy host with one precise command each.",
      conceptMd: "`--filter` narrows what Docker lists (labels, status, ancestor…); `--format` takes a Go template and prints exactly the fields you need – ideal for scripts and reports.",
      instructionsMd: `
Six containers from different teams and environments are on this host. Explore them with \`docker ps -a --format 'table {{.Names}}\\t{{.Status}}\\t{{.Labels}}'\`.

1. Write **/root/lab/payments.txt**: one line per **running** container labelled \`team=payments\`, formatted \`<name> <image>\`, **sorted by name**.
   Tip: \`docker ps --filter label=team=payments --format '{{.Names}} {{.Image}}' | sort\`.
2. Write **/root/lab/pay-api-ip.txt** containing only the IP address of **pay-api** (use \`docker inspect -f\`).
3. Remove every **exited** container labelled \`env=ci\` in one command – keep **prod-migrate** (exited, but kept for the audit) and everything that is running.
`,
      environment: {
        setup: `docker run -d --name pay-api --label team=payments --label env=prod nginx:alpine >/dev/null
docker run -d --name pay-worker --label team=payments --label env=prod alpine:3.20 sleep infinity >/dev/null
docker run -d --name search-api --label team=search --label env=prod nginx:alpine >/dev/null
docker run --name ci-test-1 --label team=payments --label env=ci alpine:3.20 sh -c 'echo tests passed' >/dev/null
docker run --name ci-test-2 --label team=search --label env=ci alpine:3.20 sh -c 'exit 1' >/dev/null || true
docker run --name prod-migrate --label team=payments --label env=prod alpine:3.20 sh -c 'echo migrated' >/dev/null`,
      },
      tasks: [
        {
          title: "Team report",
          description: "payments.txt lists the running payments containers.",
          rules: [rule("file_matches_output", { path: "/root/lab/payments.txt", command: "docker ps --filter label=team=payments --format '{{.Names}} {{.Image}}' | sort" }, "payments.txt matches the running payments containers (name image, sorted)", "Only running containers, two fields separated by one space, sorted by name.")],
        },
        {
          title: "One field",
          description: "pay-api-ip.txt holds the container's IP.",
          rules: [rule("file_matches_output", { path: "/root/lab/pay-api-ip.txt", command: "docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' pay-api" }, "pay-api-ip.txt contains pay-api's IP address", "{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}")],
        },
        {
          title: "Targeted cleanup",
          description: "Exited CI containers gone, nothing else touched.",
          hint: "docker container prune accepts --filter label=…",
          rules: [
            rule("command_succeeds", { command: "[ -z \"$(docker ps -aq --filter label=env=ci --filter status=exited)\" ]" }, "No exited env=ci containers remain"),
            rule("container_exists", { name: "prod-migrate" }, "prod-migrate was kept"),
            rule("command_succeeds", { command: "[ \"$(docker ps -q | wc -l)\" -eq 3 ]" }, "The three running containers are untouched"),
          ],
        },
      ],
      skills: ["docker-cli", "operations"],
    },
  ],

  // ───────────────────────── Level 3 ─────────────────────────
  "docker-containers": [
    {
      slug: "live-resource-update",
      title: "Change limits on a running container",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 12,
      objective: "Resize a container's resources and restart policy without restarting it.",
      conceptMd: "`docker update` changes cgroup limits (memory, CPU, PIDs) and the restart policy of a live container – no restart, no lost state. Memory and swap are linked: the new memory limit can't exceed the current memory+swap limit unless you raise both.",
      instructionsMd: `
Container **worker** was started with \`--memory 64m --cpus 0.25\` and is now too small. Without restarting or recreating it:

1. Memory limit **256 MB** (hint: \`docker update --memory 256m\` alone fails – read the error and fix it with \`--memory-swap\`).
2. CPU limit **1.5** CPUs.
3. At most **200** processes (\`--pids-limit\`).
4. Restart policy **unless-stopped**.

Check with \`docker stats --no-stream worker\` and \`docker inspect worker\`.
`,
      environment: {
        setup: "docker run -d --name worker --memory 64m --cpus 0.25 alpine:3.20 sleep infinity >/dev/null\nmkdir -p /etc/dockerlab && docker inspect -f '{{.State.StartedAt}}' worker > /etc/dockerlab/worker.started",
      },
      tasks: [
        {
          title: "More memory",
          description: "256 MB memory limit.",
          rules: [rule("container_memory_limit", { name: "worker", bytes: 256 * MB }, "worker has a 256 MB memory limit", "Memory must stay ≤ memory-swap – raise both.")],
        },
        {
          title: "CPU and PIDs",
          description: "1.5 CPUs, 200 PIDs.",
          rules: [
            rule("container_cpu_limit", { name: "worker", cpus: 1.5 }, "worker may use 1.5 CPUs"),
            rule("command_succeeds", { command: "[ \"$(docker inspect -f '{{.HostConfig.PidsLimit}}' worker)\" = 200 ]" }, "worker is limited to 200 processes"),
          ],
        },
        {
          title: "Restart policy, no restart",
          description: "unless-stopped, same running container.",
          rules: [
            rule("container_restart_policy", { name: "worker", policy: "unless-stopped" }, "Restart policy is unless-stopped"),
            rule("command_succeeds", { command: "[ \"$(docker inspect -f '{{.State.StartedAt}}' worker)\" = \"$(cat /etc/dockerlab/worker.started)\" ]" }, "worker was never restarted or recreated"),
          ],
        },
      ],
      skills: ["resource-management", "operations"],
    },
  ],

  // ───────────────────────── Level 6 ─────────────────────────
  "docker-compose": [
    {
      slug: "compose-external-network",
      title: "Connect two Compose projects",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 15,
      objective: "Let a service in one Compose project reach a service in another by name.",
      conceptMd: "Each Compose project gets its own default network, so projects can't see each other. A network created outside Compose and declared `external: true` in both files is shared – services on it resolve each other by service name.",
      instructionsMd: `
Two teams own two projects: **platform** (\`/root/lab/platform\`, a Redis **cache**) and **shop** (\`/root/lab/shop\`, an **api**). Both are running, but api can't reach cache.

1. Create a network **platform-net** with \`docker network create\` (it must outlive both projects).
2. In **both** compose files, declare it as an external network and attach **cache** and **api** to it (keep each project's default network too).
3. Apply with \`docker compose up -d\` in each directory.
4. Verify: \`docker compose -p shop exec api redis-cli -h cache ping\` → \`PONG\`.
`,
      environment: {
        files: {
          "platform/compose.yaml": "name: platform\nservices:\n  cache:\n    image: redis:7-alpine\n",
          "shop/compose.yaml": "name: shop\nservices:\n  api:\n    image: redis:7-alpine\n    command: [\"sleep\", \"infinity\"]\n",
        },
        setup: "cd /root/lab/platform && docker compose up -d >/dev/null 2>&1\ncd /root/lab/shop && docker compose up -d >/dev/null 2>&1",
      },
      tasks: [
        {
          title: "Shared network",
          description: "platform-net exists outside Compose; both files use it.",
          rules: [
            rule("network_exists", { name: "platform-net" }, "Network platform-net exists"),
            rule("command_succeeds", { command: "docker network inspect platform-net >/dev/null 2>&1 && ! docker network inspect -f '{{json .Labels}}' platform-net | grep -q com.docker.compose" }, "platform-net was created outside Compose", "Create it with docker network create – a network created by one project would disappear with docker compose down."),
            rule("file_contains", { path: "/root/lab/platform/compose.yaml", pattern: "external:\\s*true" }, "platform declares an external network"),
            rule("file_contains", { path: "/root/lab/shop/compose.yaml", pattern: "external:\\s*true" }, "shop declares an external network"),
          ],
        },
        {
          title: "Cross-project traffic",
          description: "api reaches cache by name.",
          rules: [
            rule("compose_service_running", { project: "platform", service: "cache" }, "platform/cache is running"),
            rule("compose_service_running", { project: "shop", service: "api" }, "shop/api is running"),
            rule("command_succeeds", { command: "docker compose -p shop exec -T api redis-cli -h cache ping | grep -q PONG" }, "api gets PONG from cache", "Both services must be attached to platform-net."),
          ],
        },
      ],
      skills: ["compose", "networking"],
    },
  ],
};
