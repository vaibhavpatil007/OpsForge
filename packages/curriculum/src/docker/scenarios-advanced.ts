import { rule, type ScenarioSpec } from "../types";
import { tcpHealthApiFiles } from "./starter-files";

const scenario = (s: ScenarioSpec): ScenarioSpec => ({ ...s, lab: { ...s.lab, kind: "SCENARIO" } });

/**
 * Second wave of incident challenges. Each starts from a broken environment
 * built by `setup` and is graded only on the repaired state.
 */
export const advancedScenarios: ScenarioSpec[] = [
  scenario({
    context: "The nightly job scheduler was redeployed by a teammate who has since gone home. Monitoring shows it restarting every few seconds.",
    problem: "The scheduler container is stuck in a crash loop. Find out why from its logs and restart history, and get it running stably – keeping its restart policy.",
    resources: ["docker ps -a (STATUS shows Restarting)", "docker logs scheduler", "docker inspect scheduler"],
    solutionMd: `
\`docker logs scheduler\` repeats \`FATAL: JOB_QUEUE is not set\`. The startup script requires \`JOB_QUEUE\`, and the deploy forgot it. Environment variables can't be added to an existing container, so recreate it:
~~~bash
docker rm -f scheduler
docker run -d --name scheduler --restart always -e JOB_QUEUE=reports alpine:3.20 \\
  sh -c '[ -n "$JOB_QUEUE" ] || { echo "FATAL: JOB_QUEUE is not set"; exit 1; }; echo "scheduler consuming $JOB_QUEUE"; sleep infinity'
~~~
**Takeaway:** a crash loop is a symptom – the restart count tells you how long, the logs tell you why.
`,
    timeLimitMinutes: 15,
    lab: {
      slug: "scenario-crash-loop",
      title: "Crash loop",
      difficulty: "EASY",
      stage: "BEGINNER",
      estimatedMinutes: 15,
      objective: "Stop the scheduler crash loop.",
      conceptMd: "Restart policies hide crashes by restarting forever. Logs survive restarts.",
      instructionsMd: "Get **scheduler** running stably, consuming the queue **reports**. Keep the restart policy `always` and the same command.",
      environment: {
        setup: `docker run -d --name scheduler --restart always alpine:3.20 sh -c '[ -n "$JOB_QUEUE" ] || { echo "FATAL: JOB_QUEUE is not set"; exit 1; }; echo "scheduler consuming $JOB_QUEUE"; sleep infinity' >/dev/null`,
      },
      tasks: [
        {
          title: "Stable scheduler",
          description: "Running, configured and not restarting.",
          rules: [
            rule("container_running", { name: "scheduler" }, "scheduler is running"),
            rule("container_env", { name: "scheduler", key: "JOB_QUEUE", value: "reports" }, "JOB_QUEUE=reports"),
            rule("container_restart_policy", { name: "scheduler", policy: "always" }, "Restart policy still always"),
            rule("container_log_contains", { name: "scheduler", text: "scheduler consuming reports" }, "scheduler started consuming the queue"),
          ],
        },
      ],
      skills: ["troubleshooting", "configuration"],
    },
  }),
  scenario({
    context: "The new checkout service must replace the legacy one on port 8080, but the deployment script reports an error and checkout-v2 never started.",
    problem: "checkout-v2 fails to start because its port is already taken. Move legacy to port 8081 (it must keep running for a week) and get checkout-v2 serving on 8080.",
    resources: ["docker ps -a", "docker start checkout-v2 (read the error)", "docker port legacy"],
    solutionMd: `
\`docker start checkout-v2\` → *Bind for 0.0.0.0:8080 failed: port is already allocated*. **legacy** owns 8080. Port mappings are fixed at creation, so recreate legacy on 8081 and then start checkout-v2:
~~~bash
docker rm -f legacy
docker run -d --name legacy -p 8081:80 legacy-shop:1.0
docker start checkout-v2
~~~
`,
    timeLimitMinutes: 15,
    lab: {
      slug: "scenario-port-conflict",
      title: "Port already allocated",
      difficulty: "EASY",
      stage: "BEGINNER",
      estimatedMinutes: 15,
      objective: "Resolve the port conflict.",
      conceptMd: "Only one container can publish a given host port. Mappings can't be changed on an existing container.",
      instructionsMd: "End state: **legacy** serves on **8081**, **checkout-v2** serves on **8080**. Use the existing images (`legacy-shop:1.0`, `checkout:2.0`).",
      environment: {
        setup: `
mkdir -p /tmp/legacy /tmp/v2
printf 'FROM nginx:alpine\\nRUN echo "legacy shop" > /usr/share/nginx/html/index.html\\n' > /tmp/legacy/Dockerfile
printf 'FROM nginx:alpine\\nRUN echo "checkout v2" > /usr/share/nginx/html/index.html\\n' > /tmp/v2/Dockerfile
docker build -q -t legacy-shop:1.0 /tmp/legacy >/dev/null
docker build -q -t checkout:2.0 /tmp/v2 >/dev/null
docker run -d --name legacy -p 8080:80 legacy-shop:1.0 >/dev/null
docker create --name checkout-v2 -p 8080:80 checkout:2.0 >/dev/null
`,
      },
      tasks: [
        {
          title: "Both services up",
          description: "Each on its port.",
          rules: [
            rule("http_ok", { url: "http://localhost:8080", contains: "checkout v2" }, "8080 serves checkout v2"),
            rule("http_ok", { url: "http://localhost:8081", contains: "legacy shop" }, "8081 serves legacy"),
            rule("container_image", { name: "checkout-v2", image: "checkout:2.0" }, "checkout-v2 runs checkout:2.0"),
            rule("container_image", { name: "legacy", image: "legacy-shop:1.0" }, "legacy runs legacy-shop:1.0"),
          ],
        },
      ],
      skills: ["troubleshooting", "port-publishing"],
    },
  }),
  scenario({
    context: "The finance report builder dies every night at 02:00. No error in its log – the output just stops.",
    problem: "report-builder keeps dying without an application error. Find the real cause and fix it with the smallest safe resource change.",
    resources: ["docker inspect -f '{{.State.OOMKilled}} {{.State.ExitCode}}' report-builder", "docker stats", "docker inspect -f '{{.HostConfig.Memory}}'"],
    solutionMd: `
Exit code **137** and \`OOMKilled: true\`: the kernel killed it for exceeding its **32 MB** limit while building a ~40 MB report. Give it a realistic limit (not unlimited):
~~~bash
docker rm -f report-builder
docker run -d --name report-builder --memory 128m --memory-swap 128m report-builder:1.0
~~~
**Takeaway:** a silent death with 137 is SIGKILL – check OOMKilled before suspecting the app.
`,
    timeLimitMinutes: 15,
    lab: {
      slug: "scenario-oom-killed",
      title: "Silent OOM kill",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 15,
      objective: "Diagnose and fix an out-of-memory kill.",
      conceptMd: "The kernel OOM killer sends SIGKILL – the process gets no chance to log anything.",
      instructionsMd: "**report-builder** (image `report-builder:1.0`) must finish its report and stay running. Keep a memory limit – unlimited is not acceptable – but no more than 256 MB.",
      environment: {
        setup: `
mkdir -p /tmp/rb
cat > /tmp/rb/Dockerfile <<'EOF'
FROM alpine:3.20
CMD ["sh", "-c", "echo 'building report...'; head -c 41943040 /dev/zero | tail > /dev/null && echo 'report done' && sleep infinity"]
EOF
docker build -q -t report-builder:1.0 /tmp/rb >/dev/null
docker run -d --name report-builder --memory 32m --memory-swap 32m report-builder:1.0 >/dev/null
sleep 3
`,
      },
      tasks: [
        {
          title: "Report completes",
          description: "Running with a sensible limit.",
          rules: [
            rule("container_running", { name: "report-builder" }, "report-builder is running"),
            rule("container_log_contains", { name: "report-builder", text: "report done" }, "The report finished"),
            rule("command_succeeds", { command: "m=$(docker inspect -f '{{.HostConfig.Memory}}' report-builder); [ \"$m\" -gt 0 ] && [ \"$m\" -le 268435456 ]" }, "Memory limit set and ≤ 256 MB"),
          ],
        },
      ],
      skills: ["troubleshooting", "resource-management"],
    },
  }),
  scenario({
    context: "Security policy says containers must not run as root, so the media uploader was switched to UID 1000. Since then, uploads fail.",
    problem: "The uploader crashes with 'Permission denied' writing to its volume. Fix it without running the container as root.",
    resources: ["docker logs uploader", "docker run --rm -v media:/m alpine ls -ln /m"],
    solutionMd: `
The **media** volume was created by root, so UID 1000 can't write. Fix ownership once with a root helper, then start the uploader again as 1000:
~~~bash
docker run --rm -v media:/m alpine:3.20 chown -R 1000:1000 /m
docker start uploader
~~~
`,
    timeLimitMinutes: 15,
    lab: {
      slug: "scenario-volume-permissions",
      title: "Permission denied on a volume",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 15,
      objective: "Let a non-root container write to its volume.",
      conceptMd: "File ownership on volumes is by numeric UID. Containers don't 'own' a volume – the UIDs do.",
      instructionsMd: "**uploader** must run as user **1000**, use the volume **media** at `/media`, and write its log successfully. Existing files in the volume must be kept.",
      environment: {
        setup: `
docker volume create media >/dev/null
docker run --rm -v media:/m alpine:3.20 sh -c 'mkdir -p /m/archive && echo "2024 photos" > /m/archive/index.txt && chmod 755 /m'
docker run -d --name uploader --user 1000:1000 -v media:/media alpine:3.20 sh -c 'echo "upload ok $(date)" >> /media/upload.log && echo started && sleep infinity' >/dev/null
`,
      },
      tasks: [
        {
          title: "Uploads work",
          description: "Non-root writer succeeds, archive kept.",
          rules: [
            rule("container_running", { name: "uploader" }, "uploader is running"),
            rule("command_succeeds", { command: "u=$(docker inspect -f '{{.Config.User}}' uploader); [ \"${u%%:*}\" = 1000 ]" }, "uploader runs as UID 1000"),
            rule("volume_file_contains", { volume: "media", path: "upload.log", text: "upload ok" }, "upload.log written"),
            rule("volume_file_contains", { volume: "media", path: "archive/index.txt", text: "2024 photos" }, "Existing archive preserved"),
          ],
        },
      ],
      skills: ["storage", "security", "troubleshooting"],
    },
  }),
  scenario({
    context: "A developer moved two services from Compose to plain `docker run` commands. Now the client can't find the web service, although both containers are running.",
    problem: "client cannot resolve 'web' by name. Restore name-based connectivity – keep both containers running.",
    resources: ["docker network inspect bridge", "docker exec client nslookup web"],
    solutionMd: `
Both containers are on the **default bridge**, which has no embedded DNS – containers there can only use IPs. Create a user-defined network and connect both:
~~~bash
docker network create app-net
docker network connect app-net web
docker network connect app-net client
~~~
`,
    timeLimitMinutes: 15,
    lab: {
      slug: "scenario-default-bridge-dns",
      title: "Name resolution on the default bridge",
      difficulty: "EASY",
      stage: "INTERMEDIATE",
      estimatedMinutes: 15,
      objective: "Make web reachable by name from client.",
      conceptMd: "Only user-defined networks provide DNS-based service discovery.",
      instructionsMd: "`docker exec client wget -qO- http://web` must return the page. Don't remove or recreate the containers.",
      environment: {
        setup: `
docker run -d --name web nginx:alpine sh -c "echo web-is-up > /usr/share/nginx/html/index.html && exec nginx -g 'daemon off;'" >/dev/null
docker run -d --name client alpine:3.20 sh -c 'while true; do wget -qO- -T 2 http://web || echo "cannot resolve web"; sleep 5; done' >/dev/null
docker inspect -f '{{.Id}}' web client > /etc/dockerlab/dns.ids
`,
      },
      tasks: [
        {
          title: "Names resolve",
          description: "client reaches web by name.",
          rules: [
            rule("http_ok", { from: "client", url: "http://web", contains: "web-is-up" }, "client gets the page from http://web"),
            rule("command_succeeds", { command: "[ \"$(docker inspect -f '{{.Id}}' web client)\" = \"$(cat /etc/dockerlab/dns.ids)\" ]" }, "Original containers kept"),
          ],
        },
      ],
      skills: ["networking", "troubleshooting"],
    },
  }),
  scenario({
    context: "A Windows-based developer pushed a new worker image. It builds fine, but every container exits instantly with a cryptic 'not found' error – even though the file clearly exists.",
    problem: "worker containers exit immediately with 'no such file or directory'. Find the real cause, fix the source, and ship worker:1.1.",
    resources: ["docker logs worker", "/root/lab/worker/entrypoint.sh", "cat -A, od -c, file"],
    solutionMd: `
\`cat -A entrypoint.sh\` shows \`^M$\` at each line end: the script has **Windows (CRLF) line endings**, so the kernel looks for an interpreter called \`/bin/sh\\r\`, which doesn't exist. Convert and rebuild:
~~~bash
sed -i 's/\\r$//' /root/lab/worker/entrypoint.sh
docker build -t worker:1.1 /root/lab/worker
docker rm -f worker; docker run -d --name worker worker:1.1
~~~
Prevent it with \`.gitattributes\` (\`*.sh text eol=lf\`).
`,
    timeLimitMinutes: 20,
    lab: {
      slug: "scenario-crlf-entrypoint",
      title: "The invisible character",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 20,
      objective: "Get the worker image running.",
      conceptMd: "'No such file or directory' for a file that exists usually means the interpreter in its shebang line doesn't exist.",
      instructionsMd: "Ship **worker:1.1** built from `/root/lab/worker` and run it as **worker**. It must print `worker started`.",
      environment: {
        setup: `
mkdir -p /root/lab/worker
printf '#!/bin/sh\\r\\necho "worker started"\\r\\nexec sleep infinity\\r\\n' > /root/lab/worker/entrypoint.sh
chmod +x /root/lab/worker/entrypoint.sh
printf 'FROM alpine:3.20\\nCOPY entrypoint.sh /entrypoint.sh\\nENTRYPOINT ["/entrypoint.sh"]\\n' > /root/lab/worker/Dockerfile
docker build -q -t worker:1.0 /root/lab/worker >/dev/null
docker run -d --name worker worker:1.0 >/dev/null || true
`,
      },
      tasks: [
        {
          title: "Worker running",
          description: "Fixed source, new image, running container.",
          rules: [
            rule("command_succeeds", { command: "! grep -q \"$(printf '\\r')\" /root/lab/worker/entrypoint.sh" }, "entrypoint.sh has Unix line endings"),
            rule("container_image", { name: "worker", image: "worker:1.1" }, "worker runs worker:1.1"),
            rule("container_running", { name: "worker" }, "worker is running"),
            rule("container_log_contains", { name: "worker", text: "worker started" }, "worker printed its start message"),
          ],
        },
      ],
      skills: ["troubleshooting", "dockerfile"],
    },
  }),
  scenario({
    context: "A build server's disk is filling up. You must reclaim space – but this host also holds a stopped production database container and its data volume, which must not be touched.",
    problem: "Clean up dangling images, temporary stopped containers and orphaned volumes while preserving prod-db and its keep-me volume.",
    resources: ["docker system df -v", "docker images -f dangling=true", "docker ps -a", "docker volume ls -f dangling=true"],
    solutionMd: `
\`docker system prune --volumes\` would delete **prod-db** (stopped) and possibly its volume – the classic outage. Be selective:
~~~bash
docker image prune -f                          # dangling images only
docker rm $(docker ps -aq --filter name=tmp-)  # temp containers only
docker volume rm junk-1 junk-2 junk-3          # orphaned volumes only
~~~
Always check \`docker ps -a\` and what each volume is attached to before pruning.
`,
    timeLimitMinutes: 20,
    lab: {
      slug: "scenario-disk-cleanup",
      title: "Disk pressure without collateral damage",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 20,
      objective: "Reclaim space selectively.",
      conceptMd: "Prune commands are powerful and indiscriminate. Stopped ≠ unneeded.",
      instructionsMd: "Remove: all **dangling images**, all **tmp-*** containers, volumes **junk-1..3**. Keep: container **prod-db** (stopped) and volume **keep-me**, with its data.",
      environment: {
        setup: `
mkdir -p /tmp/b
for i in 1 2 3 4; do printf 'FROM alpine:3.20\\nRUN echo build-%s > /build.txt\\n' $i > /tmp/b/Dockerfile; docker build -q -t buildcache:latest /tmp/b >/dev/null; done
for i in 1 2 3 4 5; do docker run --name tmp-$i alpine:3.20 true; done
for i in 1 2 3; do docker volume create junk-$i >/dev/null; done
docker volume create keep-me >/dev/null
docker run --name prod-db -v keep-me:/data alpine:3.20 sh -c 'echo "customer records" > /data/db.txt'
`,
      },
      tasks: [
        {
          title: "Space reclaimed",
          description: "Junk removed.",
          rules: [
            rule("command_succeeds", { command: "[ -z \"$(docker images -q -f dangling=true)\" ]" }, "No dangling images"),
            rule("command_succeeds", { command: "[ -z \"$(docker ps -aq --filter name=tmp-)\" ]" }, "No tmp-* containers"),
            rule("command_succeeds", { command: "for v in junk-1 junk-2 junk-3; do docker volume inspect $v >/dev/null 2>&1 && exit 1; done; true" }, "junk volumes removed"),
          ],
        },
        {
          title: "Production untouched",
          description: "prod-db and its data survive.",
          rules: [
            rule("container_exists", { name: "prod-db" }, "prod-db still exists"),
            rule("volume_file_contains", { volume: "keep-me", path: "db.txt", text: "customer records" }, "keep-me data intact"),
          ],
        },
      ],
      skills: ["operations", "storage"],
    },
  }),
  scenario({
    context: "A pentest report flagged the billing image: the database password is readable by anyone who can pull it.",
    problem: "billing:1.0 has a password baked into it. Build billing:2.0 without any secret in its layers or metadata, and run it with the password supplied at runtime.",
    resources: ["docker image inspect billing:1.0", "docker history --no-trunc billing:1.0", "/root/lab/billing/Dockerfile", "/root/lab/billing/db_password.txt"],
    solutionMd: `
\`docker image inspect\` shows \`DB_PASSWORD=hunter2-prod\` in **Config.Env** – every image consumer can read it. Remove the \`ENV\` line, rebuild, and inject at runtime:
~~~bash
sed -i '/DB_PASSWORD/d' /root/lab/billing/Dockerfile
docker build -t billing:2.0 /root/lab/billing
docker rm -f billing 2>/dev/null
docker run -d --name billing -e DB_PASSWORD="$(cat /root/lab/billing/db_password.txt)" billing:2.0
~~~
Then rotate the leaked password – it's compromised. In Swarm/Kubernetes, prefer secrets mounted as files.
`,
    timeLimitMinutes: 20,
    lab: {
      slug: "scenario-leaked-secret",
      title: "Secret baked into an image",
      difficulty: "MEDIUM",
      stage: "ADVANCED",
      estimatedMinutes: 20,
      objective: "Remove the secret from the image and supply it at runtime.",
      conceptMd: "ENV and ARG values are stored in image metadata and history. Secrets belong in the runtime environment or secret mounts.",
      instructionsMd: "Build **billing:2.0** with no trace of the password, and run **billing** from it with `DB_PASSWORD` set at runtime from `db_password.txt`.",
      environment: {
        files: {
          "billing/Dockerfile": "FROM alpine:3.20\nENV DB_PASSWORD=hunter2-prod\nCMD [\"sh\", \"-c\", \"[ -n \\\"$DB_PASSWORD\\\" ] && echo billing connected && sleep infinity\"]\n",
          "billing/db_password.txt": "hunter2-prod\n",
        },
        setup: "docker build -q -t billing:1.0 /root/lab/billing >/dev/null",
      },
      tasks: [
        {
          title: "Clean image",
          description: "No password in billing:2.0.",
          rules: [
            rule("command_succeeds", { command: "docker image inspect billing:2.0 >/dev/null && ! docker image inspect billing:2.0 | grep -q hunter2" }, "billing:2.0 metadata has no password"),
            rule("command_succeeds", { command: "! docker history --no-trunc billing:2.0 | grep -q hunter2" }, "billing:2.0 history has no password"),
          ],
        },
        {
          title: "Runtime secret",
          description: "billing runs with the password injected.",
          rules: [
            rule("container_image", { name: "billing", image: "billing:2.0" }, "billing runs billing:2.0"),
            rule("container_env", { name: "billing", key: "DB_PASSWORD", value: "hunter2-prod" }, "DB_PASSWORD provided at runtime"),
            rule("container_log_contains", { name: "billing", text: "billing connected" }, "billing connected"),
          ],
        },
      ],
      skills: ["security", "dockerfile"],
    },
  }),
  scenario({
    context: "After every server reboot the inventory API is down until someone restarts it by hand. The logs show it gave up during startup.",
    problem: "In project 'inventory', the API starts before its database is ready and exits. Make the stack start reliably on its own.",
    resources: ["docker compose -p inventory logs api", "/root/lab/inventory/compose.yaml"],
    solutionMd: `
The api exits on its first failed connection, and the db needs ~12 s. Gate startup on health and add a restart policy as a safety net:
~~~yaml
services:
  api:
    depends_on:
      db:
        condition: service_healthy
    restart: unless-stopped
  db:
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 2s
      retries: 15
~~~
`,
    timeLimitMinutes: 20,
    lab: {
      slug: "scenario-startup-race",
      title: "Startup race condition",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 20,
      objective: "Make the inventory stack self-starting.",
      conceptMd: "Startup order isn't readiness. Health checks express readiness.",
      instructionsMd: "Fix `/root/lab/inventory/compose.yaml`. `docker compose -p inventory down && docker compose -p inventory up -d` must result in a working API on **3020** with no manual steps.",
      environment: {
        files: {
          "inventory/api/server.js": `const http = require("http");
const net = require("net");
const s = net.connect({ host: "db", port: 6379, timeout: 2000 }, () => {
  s.destroy();
  console.log("connected to db");
  http.createServer((q, r) => r.end(JSON.stringify({ service: "inventory", db: "up" }))).listen(3020);
});
const fail = (e) => { console.error("FATAL: cannot reach db:", e && e.code); process.exit(1); };
s.on("error", fail);
s.on("timeout", () => fail({ code: "TIMEOUT" }));
`,
          "inventory/api/Dockerfile": "FROM node:20-alpine\nWORKDIR /app\nCOPY server.js .\nUSER node\nCMD [\"node\", \"server.js\"]\n",
          "inventory/compose.yaml": "services:\n  api:\n    build: ./api\n    ports: [\"3020:3020\"]\n    depends_on: [db]\n  db:\n    image: redis:7-alpine\n    command: sh -c \"sleep 12 && redis-server\"\n",
        },
        setup: "cd /root/lab/inventory && docker compose -p inventory up -d --build >/dev/null 2>&1",
      },
      tasks: [
        {
          title: "Reliable startup",
          description: "Readiness expressed in the compose file; API up.",
          rules: [
            rule("file_contains", { path: "/root/lab/inventory/compose.yaml", pattern: "service_healthy" }, "api waits for a healthy db"),
            rule("file_contains", { path: "/root/lab/inventory/compose.yaml", pattern: "healthcheck" }, "db defines a healthcheck"),
            rule("http_ok", { url: "http://localhost:3020", contains: "\"db\":\"up\"" }, "inventory API answers on 3020"),
          ],
        },
      ],
      skills: ["compose", "reliability", "troubleshooting"],
    },
  }),
  scenario({
    context: "Someone tuned the Docker daemon configuration on this host and restarted it. Since then, no docker command works at all.",
    problem: "The Docker Engine won't start. Find the configuration error, fix it while keeping the intended settings, and bring the engine back.",
    resources: ["/var/log/dockerd.log", "/etc/docker/daemon.json", "jq", "dockerlab-restart-engine"],
    solutionMd: `
\`tail /var/log/dockerd.log\` → *unable to configure the Docker daemon with file /etc/docker/daemon.json: invalid character '}'*. There is a trailing comma, and \`max-file\` must be a string. Fixed:
~~~json
{ "live-restore": true, "log-driver": "json-file", "log-opts": { "max-size": "10m", "max-file": "3" } }
~~~
Validate with \`jq . /etc/docker/daemon.json\`, then \`dockerlab-restart-engine\`.
`,
    timeLimitMinutes: 20,
    lab: {
      slug: "scenario-broken-daemon",
      title: "Docker daemon won't start",
      difficulty: "HARD",
      stage: "ADVANCED",
      estimatedMinutes: 20,
      objective: "Bring the Docker Engine back.",
      conceptMd: "When the daemon is down, the CLI can't help you – read its log and its config file.",
      instructionsMd: "Repair `/etc/docker/daemon.json` and restart the engine. Keep the intent: live-restore on, json-file logging with **max-size 10m** and **max-file 3**.",
      environment: {
        setup: `
mkdir -p /etc/docker
cat > /etc/docker/daemon.json <<'EOF'
{
  "live-restore": true,
  "log-driver": "json-file",
  "log-opts": {
    "max-size": "10m",
    "max-file": 3,
  },
}
EOF
dockerlab-restart-engine >/dev/null 2>&1 || true
`,
      },
      tasks: [
        {
          title: "Engine restored",
          description: "Valid config, running engine, settings applied.",
          rules: [
            rule("command_succeeds", { command: "jq -e '.[\"live-restore\"] == true and .[\"log-opts\"][\"max-size\"] == \"10m\" and .[\"log-opts\"][\"max-file\"] == \"3\"' /etc/docker/daemon.json" }, "daemon.json is valid with the intended settings", "Log option values must be strings."),
            rule("command_succeeds", { command: "docker info >/dev/null 2>&1" }, "The Docker Engine is running"),
            rule("command_succeeds", { command: "[ \"$(docker info -f '{{.LiveRestoreEnabled}}')\" = true ]" }, "live-restore is active"),
          ],
        },
      ],
      skills: ["operations", "troubleshooting"],
    },
  }),
  scenario({
    context: "A deploy of the payments API to the swarm has been 'in progress' for twenty minutes. No task is running, and nobody knows why.",
    problem: "Service 'payments' has 0 running replicas; its tasks are stuck in Pending. Diagnose the scheduling problem and get 2/2 replicas running – without removing the placement constraint.",
    resources: ["docker service ps payments --no-trunc", "docker node inspect self", "docker service inspect payments --pretty"],
    solutionMd: `
\`docker service ps --no-trunc payments\` shows *no suitable node (scheduling constraints not satisfied on 1 node; insufficient resources on 1 node)*. Two problems:
1. Constraint \`node.labels.tier==payments\` – no node has that label → \`docker node update --label-add tier=payments self\`.
2. A memory **reservation** of 100 GB → \`docker service update --reserve-memory 64M payments\`.
`,
    timeLimitMinutes: 20,
    lab: {
      slug: "scenario-swarm-pending",
      title: "Swarm tasks stuck in Pending",
      difficulty: "HARD",
      stage: "ADVANCED",
      estimatedMinutes: 20,
      objective: "Get the payments service scheduled.",
      conceptMd: "The swarm scheduler needs a node that satisfies constraints AND has the reserved resources.",
      instructionsMd: "Make **payments** run **2/2** replicas. The constraint `node.labels.tier==payments` must stay.",
      environment: {
        setup: "docker swarm init --advertise-addr eth0 >/dev/null 2>&1 || true\ndocker service create -d --name payments --replicas 2 --constraint 'node.labels.tier==payments' --reserve-memory 100G nginx:alpine >/dev/null",
      },
      tasks: [
        {
          title: "Scheduled",
          description: "2/2 running with the constraint kept.",
          rules: [
            rule("swarm_service_replicas", { service: "payments", replicas: 2 }, "payments runs 2/2"),
            rule("command_succeeds", { command: "docker service inspect payments -f '{{json .Spec.TaskTemplate.Placement.Constraints}}' | grep -q 'node.labels.tier *== *payments'" }, "Placement constraint kept"),
          ],
        },
      ],
      skills: ["orchestration", "troubleshooting"],
    },
  }),
  scenario({
    context: "The monitoring dashboard is green: the checkout container reports 'healthy'. Customers, however, see errors on every request.",
    problem: "checkout is healthy according to Docker but broken for users. Find out why the health check lies, fix the service, and fix the health check so it would have caught this.",
    resources: ["docker inspect -f '{{json .State.Health}}' checkout", "curl -i localhost:8070", "docker logs checkout"],
    solutionMd: `
The health check is \`pgrep nginx\` – it only proves the *process* exists. The served config returns **500** for every request. Fix the config and make the health check test what users experience:
~~~bash
docker rm -f checkout
docker run -d --name checkout -p 8070:80 \\
  --health-cmd 'wget -qO- http://localhost/ || exit 1' --health-interval 5s \\
  checkout:fixed     # or nginx:alpine with a correct config
~~~
**Takeaway:** health checks must exercise the real request path.
`,
    timeLimitMinutes: 20,
    lab: {
      slug: "scenario-lying-healthcheck",
      title: "The health check that lies",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 20,
      objective: "Fix the service and its health check.",
      conceptMd: "A health check is only as good as what it tests.",
      instructionsMd: "**checkout** must serve `checkout ok` on **8070** with HTTP 200, report **healthy**, and its health check must perform an **HTTP request** (not a process check). The site content is in `/root/lab/checkout/`.",
      environment: {
        files: {
          "checkout/default.conf": "server {\n  listen 80;\n  location / {\n    return 500 \"internal error\\n\";\n  }\n}\n",
          "checkout/index.html": "checkout ok\n",
        },
        setup: "docker run -d --name checkout -p 8070:80 -v /root/lab/checkout/default.conf:/etc/nginx/conf.d/default.conf:ro -v /root/lab/checkout/index.html:/usr/share/nginx/html/index.html:ro --health-cmd 'pgrep nginx || exit 1' --health-interval 3s nginx:alpine >/dev/null",
      },
      tasks: [
        {
          title: "Real health",
          description: "Working service, meaningful health check.",
          rules: [
            rule("http_ok", { url: "http://localhost:8070/", status: [200], contains: "checkout ok" }, "8070 returns 200 with checkout ok"),
            rule("container_health", { name: "checkout", status: "healthy" }, "checkout is healthy"),
            rule("command_succeeds", { command: "docker inspect -f '{{json .Config.Healthcheck.Test}}' checkout | grep -Eq 'wget|curl|http'" }, "Health check performs an HTTP request"),
          ],
        },
      ],
      skills: ["reliability", "troubleshooting"],
    },
  }),
  scenario({
    context: "Black Friday, 09:00. The shop stack in project 'shop' was 'quickly fixed' overnight by three different people. The site is down, the API can't find its database, and the database lost yesterday's orders after a restart.",
    problem: "Final gauntlet: several independent faults across a multi-container stack. Find and fix all of them – web, API, data persistence – and leave the stack production-ready.",
    resources: ["/root/lab/shop/compose.yaml", "/root/lab/shop/web/nginx.conf", "docker compose -p shop ps / logs", "curl localhost:8000"],
    solutionMd: `
Faults planted:
1. **web** publishes \`8000:8080\` but Nginx listens on **80** → \`8000:80\`.
2. **web** proxies to \`http://shop-api:3000\` – the service is called **api** → \`proxy_pass http://api:3000/;\`.
3. **api** is missing \`DB_HOST\` → \`DB_HOST: db\` (and port 6379).
4. **db** (Redis) has no volume and no append-only persistence → \`command: redis-server --appendonly yes\` and \`volumes: [db-data:/data]\`.
5. Hardening: \`restart: unless-stopped\` on every service.

Then \`docker compose -p shop up -d --build\`.
`,
    timeLimitMinutes: 45,
    lab: {
      slug: "scenario-gauntlet-black-friday",
      title: "Gauntlet: Black Friday outage",
      difficulty: "EXPERT",
      stage: "EXPERT",
      estimatedMinutes: 45,
      objective: "Restore the entire shop stack.",
      conceptMd: "Real outages are rarely one bug. Work methodically: entry point → routing → service config → data.",
      instructionsMd: `
Bring project **shop** (\`/root/lab/shop\`) back:
- \`http://localhost:8000/\` serves the shop page;
- \`http://localhost:8000/api/health\` reports the database **up**;
- Redis data survives container recreation (named volume + append-only file);
- every service restarts automatically.
`,
      environment: {
        files: {
          ...tcpHealthApiFiles("shop/api", "shop-api", 3000),
          "shop/web/index.html": "<h1>Black Friday Shop</h1>\n",
          "shop/web/nginx.conf": "server {\n  listen 80;\n  location / { root /usr/share/nginx/html; }\n  location /api/ { proxy_pass http://shop-api:3000/; }\n}\n",
          "shop/compose.yaml": `services:
  web:
    image: nginx:alpine
    ports: ["8000:8080"]
    volumes:
      - ./web/nginx.conf:/etc/nginx/conf.d/default.conf:ro
      - ./web/index.html:/usr/share/nginx/html/index.html:ro
    depends_on: [api]
  api:
    build: ./api
    environment:
      DB_PORT: "6379"
    depends_on: [db]
  db:
    image: redis:7-alpine
`,
        },
        setup: "cd /root/lab/shop && docker compose -p shop up -d --build >/dev/null 2>&1",
      },
      tasks: [
        {
          title: "Site and API restored",
          description: "Entry point and routing work end to end.",
          rules: [
            rule("http_ok", { url: "http://localhost:8000/", contains: "Black Friday Shop" }, "Shop page on 8000"),
            rule("http_ok", { url: "http://localhost:8000/api/health", contains: "\"db\":\"up\"" }, "API reachable through web, database up"),
          ],
        },
        {
          title: "Durable and self-healing",
          description: "Persistence and restart policies.",
          rules: [
            rule("command_succeeds", { command: "c=$(docker compose -p shop ps -q db); docker inspect -f '{{range .Mounts}}{{.Type}}:{{.Destination}} {{end}}' $c | grep -q 'volume:/data'" }, "db stores /data on a named volume"),
            rule("command_succeeds", { command: "docker exec $(docker compose -p shop ps -q db) redis-cli config get appendonly | grep -qx yes" }, "Redis append-only persistence on"),
            rule("command_succeeds", { command: "for s in web api db; do c=$(docker compose -p shop ps -q $s); p=$(docker inspect -f '{{.HostConfig.RestartPolicy.Name}}' $c); case $p in always|unless-stopped|on-failure) ;; *) exit 1;; esac; done" }, "All services have a restart policy"),
          ],
        },
      ],
      skills: ["troubleshooting", "compose", "production", "networking"],
    },
  }),
];
