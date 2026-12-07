import { rule, type LabSpec } from "../types";

const MB = 1024 * 1024;

/**
 * Additional hands-on labs, keyed by module slug. Merged into the modules in
 * src/index.ts so each level gets deeper practice without touching the
 * original level files.
 */
export const extraLabs: Record<string, LabSpec[]> = {
  // ───────────────────────── Level 1 ─────────────────────────
  "docker-fundamentals": [
    {
      slug: "engine-system-info",
      title: "Read your engine's system information",
      difficulty: "EASY",
      stage: "BEGINNER",
      estimatedMinutes: 8,
      objective: "Extract specific facts about the Docker Engine with Go-template formatting.",
      conceptMd: "`docker version` and `docker info` accept `--format` (`-f`) with Go templates, so scripts can read single values instead of parsing text.",
      instructionsMd: `
1. Save the **server** (daemon) version – just the version number – to \`/root/lab/engine-version.txt\`. Hint: \`docker version -f '{{.Server.Version}}'\`.
2. Save the engine's **storage driver** name to \`/root/lab/storage-driver.txt\`.
3. Save the **number of CPUs** the engine sees to \`/root/lab/cpus.txt\`.

Explore \`docker info --format '{{json .}}' | jq\` to discover field names.
`,
      tasks: [
        {
          title: "Engine facts",
          description: "Three files with exact values from the engine.",
          rules: [
            rule("file_matches_output", { path: "/root/lab/engine-version.txt", command: "docker version -f '{{.Server.Version}}'" }, "engine-version.txt holds the server version"),
            rule("file_matches_output", { path: "/root/lab/storage-driver.txt", command: "docker info -f '{{.Driver}}'" }, "storage-driver.txt holds the storage driver"),
            rule("file_matches_output", { path: "/root/lab/cpus.txt", command: "docker info -f '{{.NCPU}}'" }, "cpus.txt holds the CPU count", "The field is called NCPU."),
          ],
        },
      ],
      skills: ["docker-cli"],
    },
    {
      slug: "pause-kill-signals",
      title: "Pause, kill and the meaning of exit codes",
      difficulty: "EASY",
      stage: "BEGINNER",
      estimatedMinutes: 10,
      objective: "Use the less common lifecycle commands and read exit codes.",
      conceptMd: "`docker pause` freezes processes with the cgroup freezer. `docker kill` sends SIGKILL immediately (exit code 137 = 128 + 9). `docker stop` sends SIGTERM first.",
      instructionsMd: `
Your environment runs **worker** and **api**.

1. **Pause** worker (do not stop it). Check \`docker ps\` – what does STATUS show?
2. Kill **api** immediately with \`docker kill\` (no graceful stop). Look at its exit code with \`docker ps -a\`.
3. Start a container named **quitter** from \`alpine:3.20\` that exits with code **3** (\`sh -c 'exit 3'\`).
`,
      environment: { setup: "docker run -d --name worker alpine:3.20 sh -c 'while true; do date; sleep 2; done' >/dev/null\ndocker run -d --name api nginx:alpine >/dev/null" },
      tasks: [
        { title: "Pause worker", description: "worker is paused.", rules: [rule("command_succeeds", { command: "[ \"$(docker inspect -f '{{.State.Status}}' worker)\" = paused ]" }, "worker is in the paused state", "docker pause, not docker stop.")] },
        { title: "Kill api", description: "api was SIGKILLed.", rules: [rule("command_succeeds", { command: "[ \"$(docker inspect -f '{{.State.ExitCode}}' api)\" = 137 ]" }, "api exited with code 137 (SIGKILL)", "docker stop gives SIGTERM first – use docker kill.")] },
        { title: "Custom exit code", description: "quitter exited with 3.", rules: [rule("command_succeeds", { command: "[ \"$(docker inspect -f '{{.State.ExitCode}}' quitter)\" = 3 ]" }, "quitter exited with code 3")] },
      ],
      skills: ["containers", "troubleshooting"],
    },
  ],

  // ───────────────────────── Level 2 ─────────────────────────
  "docker-images": [
    {
      slug: "entrypoint-vs-cmd",
      title: "ENTRYPOINT vs CMD",
      difficulty: "MEDIUM",
      stage: "BEGINNER",
      estimatedMinutes: 12,
      objective: "Design an image that behaves like a command with overridable default arguments.",
      conceptMd: "ENTRYPOINT is the executable; CMD supplies default arguments that `docker run IMAGE args…` replaces.",
      instructionsMd: `
In \`/root/lab/greeter\`, build \`greeter:1.0\` from \`alpine:3.20\` so that:

- \`docker run --rm greeter:1.0\` prints \`Hello world\`
- \`docker run --rm greeter:1.0 DockerLab\` prints \`Hello DockerLab\`

Use the exec (JSON) form for both instructions.
`,
      environment: { setup: "mkdir -p /root/lab/greeter" },
      tasks: [
        {
          title: "Command-like image",
          description: "Defaults and overrides both work.",
          rules: [
            rule("command_succeeds", { command: "docker run --rm greeter:1.0 | grep -qx 'Hello world'" }, "Default run prints Hello world"),
            rule("command_succeeds", { command: "docker run --rm greeter:1.0 DockerLab | grep -qx 'Hello DockerLab'" }, "Argument replaces the default", "Put the fixed part in ENTRYPOINT and the default argument in CMD."),
            rule("command_succeeds", { command: "docker image inspect -f '{{json .Config.Entrypoint}}' greeter:1.0 | grep -q '\\['" }, "ENTRYPOINT uses the exec form"),
          ],
        },
      ],
      skills: ["dockerfile"],
    },
    {
      slug: "build-args-labels",
      title: "Build arguments and image metadata",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 12,
      objective: "Parameterize a build and stamp provenance labels into the image.",
      conceptMd: "`ARG` exists only during the build; copy it into `ENV` if the running container needs it. `LABEL` adds metadata visible in `docker image inspect`.",
      instructionsMd: `
In \`/root/lab/versioned\`, write a Dockerfile (\`alpine:3.20\`) with \`ARG APP_VERSION\` that:
- exposes the version at runtime as the env var \`APP_VERSION\`;
- sets the label \`org.opencontainers.image.version\` to the same value;
- sets the label \`org.opencontainers.image.title=versioned\`.

Build it with \`--build-arg APP_VERSION=2.4.0\` as \`versioned:2.4.0\`.
`,
      environment: { setup: "mkdir -p /root/lab/versioned" },
      tasks: [
        {
          title: "Versioned image",
          description: "Version flows from the build argument to env and labels.",
          rules: [
            rule("image_label", { ref: "versioned:2.4.0", key: "org.opencontainers.image.version", value: "2.4.0" }, "Version label = 2.4.0"),
            rule("image_label", { ref: "versioned:2.4.0", key: "org.opencontainers.image.title", value: "versioned" }, "Title label set"),
            rule("command_succeeds", { command: "docker run --rm versioned:2.4.0 sh -c 'echo $APP_VERSION' | grep -qx 2.4.0" }, "APP_VERSION=2.4.0 inside the container", "ARG values disappear after the build – assign it to an ENV."),
            rule("file_contains", { path: "/root/lab/versioned/Dockerfile", pattern: "^ARG\\s+APP_VERSION", flags: "m" }, "Dockerfile declares ARG APP_VERSION"),
          ],
        },
      ],
      skills: ["dockerfile", "images"],
    },
    {
      slug: "dockerignore-context",
      title: "Control the build context with .dockerignore",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 12,
      objective: "Keep secrets and junk out of the build context and the image.",
      conceptMd: "The build context is uploaded to the builder in full. `.dockerignore` decides what is sent – and therefore what `COPY . .` can leak.",
      instructionsMd: `
\`/root/lab/ctx-app\` has an app script, an \`.env\` file with credentials, a 150 MB \`data/\` folder and a \`.git\` folder. Its Dockerfile does \`COPY . /app\`.

1. Run \`docker build -t ctx-app:0 /root/lab/ctx-app\` and note the "transferring context" size.
2. Write a \`.dockerignore\` so \`.env\`, \`data/\` and \`.git\` are excluded, **without changing the Dockerfile**.
3. Build \`ctx-app:1.0\` and compare the context size.
`,
      environment: {
        files: {
          "ctx-app/app.sh": "#!/bin/sh\necho \"ctx-app running\"\n",
          "ctx-app/.env": "DB_PASSWORD=prod-Sup3rSecret\n",
          "ctx-app/Dockerfile": "FROM alpine:3.20\nCOPY . /app\nCMD [\"sh\", \"/app/app.sh\"]\n",
        },
        setup: "mkdir -p /root/lab/ctx-app/data /root/lab/ctx-app/.git\ndd if=/dev/urandom of=/root/lab/ctx-app/data/blob.bin bs=1M count=150 status=none\necho ref > /root/lab/ctx-app/.git/HEAD",
      },
      tasks: [
        {
          title: "Clean image",
          description: "ctx-app:1.0 contains the app only.",
          rules: [
            rule("command_succeeds", { command: "docker run --rm ctx-app:1.0 test -f /app/app.sh" }, "app.sh is in the image"),
            rule("command_succeeds", { command: "! docker run --rm ctx-app:1.0 test -e /app/.env" }, ".env is NOT in the image"),
            rule("command_succeeds", { command: "! docker run --rm ctx-app:1.0 test -e /app/data" }, "data/ is NOT in the image"),
            rule("command_succeeds", { command: "! docker run --rm ctx-app:1.0 test -e /app/.git" }, ".git is NOT in the image"),
            rule("file_contains", { path: "/root/lab/ctx-app/Dockerfile", pattern: "COPY \\. /app" }, "Dockerfile unchanged (still COPY . /app)"),
          ],
        },
      ],
      skills: ["dockerfile", "security"],
    },
    {
      slug: "save-load-export",
      title: "Save, load and export images offline",
      difficulty: "EASY",
      stage: "INTERMEDIATE",
      estimatedMinutes: 10,
      objective: "Move images without a registry and understand save vs export.",
      conceptMd: "`docker save` writes an image with all layers and metadata; `docker export` writes a container's flattened filesystem only.",
      instructionsMd: `
1. \`docker save\` the image \`alpine:3.20\` to \`/root/lab/alpine.tar\`.
2. Remove \`alpine:3.20\` and \`docker load\` it back from the archive.
3. Run a container named **snap** from alpine that writes \`/snapshot.txt\`, then \`docker export\` it to \`/root/lab/snap.tar\`.
4. Compare: \`tar tf alpine.tar | head\` vs \`tar tf snap.tar | head\`.
`,
      environment: { setup: "docker pull -q alpine:3.20 >/dev/null" },
      tasks: [
        {
          title: "Image archive",
          description: "alpine.tar is a docker save archive and the image is back.",
          rules: [
            rule("command_succeeds", { command: "tar tf /root/lab/alpine.tar | grep -q manifest.json" }, "alpine.tar is an image archive (contains manifest.json)"),
            rule("image_exists", { ref: "alpine:3.20" }, "alpine:3.20 is loaded again"),
          ],
        },
        {
          title: "Filesystem export",
          description: "snap.tar is a flattened filesystem with your file.",
          rules: [rule("command_succeeds", { command: "tar tf /root/lab/snap.tar | grep -qx snapshot.txt && tar tf /root/lab/snap.tar | grep -q '^etc/os-release'" }, "snap.tar contains snapshot.txt and the root filesystem", "Use docker export on the container, not docker save.")],
        },
      ],
      skills: ["images"],
    },
  ],

  // ───────────────────────── Level 3 ─────────────────────────
  "docker-containers": [
    {
      slug: "pid1-init-stop",
      title: "PID 1, signals and graceful stop",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 12,
      objective: "Make a container stop quickly and cleanly.",
      conceptMd: "PID 1 has no default signal handlers in Linux, so many processes ignore SIGTERM when they are PID 1. `--init` adds tini, which forwards signals and reaps zombies.",
      instructionsMd: `
1. Run \`alpine:3.20\` as **stubborn** with the command \`sleep 1000\`. Time \`docker stop stubborn\` (\`time docker stop stubborn\`) – why ~10 s?
2. Run **graceful** with the same image and command, but with an init process and a stop timeout of **3** seconds. \`time docker stop graceful\` should be near-instant – then start it again so it is running.
`,
      tasks: [
        {
          title: "Graceful container",
          description: "graceful runs with --init and a 3 s stop timeout.",
          rules: [
            rule("container_running", { name: "graceful" }, "graceful is running"),
            rule("command_succeeds", { command: "[ \"$(docker inspect -f '{{.HostConfig.Init}}' graceful)\" = true ]" }, "graceful uses --init"),
            rule("command_succeeds", { command: "[ \"$(docker inspect -f '{{.Config.StopTimeout}}' graceful)\" = 3 ]" }, "Stop timeout is 3 seconds", "--stop-timeout 3"),
          ],
        },
      ],
      skills: ["containers", "reliability"],
    },
    {
      slug: "cp-diff-commit",
      title: "docker cp, diff and commit",
      difficulty: "EASY",
      stage: "INTERMEDIATE",
      estimatedMinutes: 10,
      objective: "Inspect a container's filesystem changes and snapshot them.",
      conceptMd: "`docker diff` lists changes in the writable layer (A=added, C=changed, D=deleted). `docker commit` turns them into an image – useful for debugging, never for production builds.",
      instructionsMd: `
1. Run \`nginx:alpine\` as **editor**.
2. Copy \`/root/lab/new-index.html\` into it as \`/usr/share/nginx/html/index.html\` with \`docker cp\`.
3. Check \`docker diff editor\`.
4. Commit the container as \`nginx-custom:snapshot\`.
`,
      environment: { files: { "new-index.html": "<h1>Copied in with docker cp</h1>\n" } },
      tasks: [
        {
          title: "Snapshot",
          description: "editor was changed and committed.",
          rules: [
            rule("command_succeeds", { command: "docker diff editor | grep -q 'usr/share/nginx/html/index.html'" }, "docker diff shows the changed index.html"),
            rule("command_succeeds", { command: "docker run --rm nginx-custom:snapshot cat /usr/share/nginx/html/index.html | grep -q 'Copied in'" }, "nginx-custom:snapshot contains the new page"),
          ],
        },
      ],
      skills: ["containers", "troubleshooting"],
    },
    {
      slug: "env-file-ulimits",
      title: "Env files, PID limits and ulimits",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 12,
      objective: "Configure a container from a file and constrain processes and file descriptors.",
      conceptMd: "`--env-file` loads KEY=VALUE lines. `--pids-limit` stops fork bombs. `--ulimit nofile=soft:hard` sets per-process descriptor limits.",
      instructionsMd: `
Run \`alpine:3.20\` as **configured** (\`sleep infinity\`) with:
- all variables from \`/root/lab/app.env\`;
- a PID limit of **50**;
- open-files ulimit soft **1024**, hard **2048**.
`,
      environment: { files: { "app.env": "APP_ENV=production\nLOG_LEVEL=warn\nFEATURE_FLAGS=search,checkout\n" } },
      tasks: [
        {
          title: "Configured container",
          description: "Env from file plus limits.",
          rules: [
            rule("container_env", { name: "configured", key: "APP_ENV", value: "production" }, "APP_ENV=production"),
            rule("container_env", { name: "configured", key: "FEATURE_FLAGS", value: "search,checkout" }, "FEATURE_FLAGS loaded"),
            rule("command_succeeds", { command: "[ \"$(docker inspect -f '{{.HostConfig.PidsLimit}}' configured)\" = 50 ]" }, "PID limit 50"),
            rule("command_succeeds", { command: "docker exec configured sh -c 'ulimit -n' | grep -qx 1024 && docker exec configured sh -c 'ulimit -Hn' | grep -qx 2048" }, "nofile ulimit 1024/2048"),
          ],
        },
      ],
      skills: ["configuration", "resource-management"],
    },
  ],

  // ───────────────────────── Level 4 ─────────────────────────
  "docker-networking": [
    {
      slug: "dns-round-robin",
      title: "DNS round-robin with shared aliases",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 12,
      objective: "Load-balance between containers using Docker's embedded DNS.",
      conceptMd: "When several containers share a network alias, DNS returns all their addresses – a simple client-side load-balancing mechanism.",
      instructionsMd: `
1. Create network **lb-net**.
2. Run two \`nginx:alpine\` containers, **backend-1** and **backend-2**, both on lb-net with the alias **backend**.
3. Run **probe** (\`alpine:3.20\`, \`sleep infinity\`) on lb-net and run \`nslookup backend\` from it – you should see two addresses.
`,
      tasks: [
        {
          title: "Shared alias",
          description: "Both backends answer to backend.",
          rules: [
            rule("network_alias", { name: "backend-1", network: "lb-net", alias: "backend" }, "backend-1 has alias backend"),
            rule("network_alias", { name: "backend-2", network: "lb-net", alias: "backend" }, "backend-2 has alias backend"),
            rule("command_succeeds", { command: "[ $(docker exec probe nslookup backend 2>/dev/null | awk '/^Name:/{f=1} f&&/^Address/{c++} END{print c+0}') -ge 2 ]" }, "backend resolves to 2 addresses from probe"),
          ],
        },
      ],
      skills: ["networking", "scaling"],
    },
    {
      slug: "live-network-rewiring",
      title: "Rewire networks on running containers",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 12,
      objective: "Change network membership without restarting anything.",
      conceptMd: "`docker network connect/disconnect` change a running container's interfaces live – no restart, no downtime.",
      instructionsMd: `
**cache** (Redis) lives on **old-net**; **app** lives on **new-net**. Move cache to new-net **with the alias redis**, remove it from old-net, and do it without restarting either container.
`,
      environment: {
        setup: "docker network create old-net >/dev/null\ndocker network create new-net >/dev/null\ndocker run -d --name cache --network old-net redis:7-alpine >/dev/null\ndocker run -d --name app --network new-net alpine:3.20 sleep infinity >/dev/null\ndocker inspect -f '{{.State.StartedAt}}' cache > /etc/dockerlab/cache.started",
      },
      tasks: [
        {
          title: "Rewired",
          description: "cache is reachable as redis from app.",
          rules: [
            rule("container_on_network", { name: "cache", network: "new-net" }, "cache is on new-net"),
            rule("container_on_network", { name: "cache", network: "old-net", connected: false }, "cache left old-net"),
            rule("dns_resolves", { from: "app", host: "redis" }, "app resolves redis"),
            rule("command_succeeds", { command: "[ \"$(docker inspect -f '{{.State.StartedAt}}' cache)\" = \"$(cat /etc/dockerlab/cache.started)\" ]" }, "cache was never restarted or recreated"),
          ],
        },
      ],
      skills: ["networking"],
    },
    {
      slug: "publish-loopback",
      title: "Publish ports safely",
      difficulty: "EASY",
      stage: "INTERMEDIATE",
      estimatedMinutes: 10,
      objective: "Expose public services broadly and admin services only on loopback.",
      conceptMd: "`-p 127.0.0.1:9000:80` binds only to the host's loopback interface, so the port is unreachable from other machines.",
      instructionsMd: `
1. Run \`nginx:alpine\` as **admin-panel** published **only on 127.0.0.1:9000** → 80.
2. Run \`nginx:alpine\` as **public-site** published on all interfaces on **8099** → 80.
`,
      tasks: [
        {
          title: "Port bindings",
          description: "Correct addresses and ports.",
          rules: [
            rule("command_succeeds", { command: "docker inspect -f '{{(index (index .HostConfig.PortBindings \"80/tcp\") 0).HostIp}}:{{(index (index .HostConfig.PortBindings \"80/tcp\") 0).HostPort}}' admin-panel | grep -qx 127.0.0.1:9000" }, "admin-panel bound to 127.0.0.1:9000"),
            rule("http_ok", { url: "http://127.0.0.1:9000" }, "admin-panel answers on loopback"),
            rule("container_port", { name: "public-site", containerPort: 80, hostPort: 8099 }, "public-site published on 8099"),
            rule("command_succeeds", { command: "ip=$(docker inspect -f '{{(index (index .HostConfig.PortBindings \"80/tcp\") 0).HostIp}}' public-site); [ -z \"$ip\" ] || [ \"$ip\" = 0.0.0.0 ]" }, "public-site listens on all interfaces"),
          ],
        },
      ],
      skills: ["networking", "security"],
    },
  ],

  // ───────────────────────── Level 5 ─────────────────────────
  "docker-volumes": [
    {
      slug: "volume-permissions",
      title: "Volumes and non-root users",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 15,
      objective: "Prepare a volume so a non-root container can write to it.",
      conceptMd: "New named volumes are owned by root. A container running as UID 1000 can't write until ownership is fixed – typically with a one-off root container or in the image.",
      instructionsMd: `
1. Create volume **uploads**.
2. Make it writable by UID **1000** (hint: a throwaway root container that runs \`chown\`).
3. Run **uploader** from \`alpine:3.20\` **as user 1000:1000** with uploads at \`/data\`, command:
   \`sh -c 'echo upload ok > /data/test.txt && sleep infinity'\`
`,
      tasks: [
        {
          title: "Non-root writer",
          description: "uploader writes as UID 1000.",
          rules: [
            rule("container_running", { name: "uploader" }, "uploader is running", "If it exited, check docker logs uploader for 'Permission denied'."),
            rule("container_user", { name: "uploader", nonRoot: true }, "uploader is not root"),
            rule("volume_file_contains", { volume: "uploads", path: "test.txt", text: "upload ok" }, "test.txt written into the volume"),
            rule("command_succeeds", { command: "docker run --rm -v uploads:/d alpine:3.20 stat -c %u /d/test.txt | grep -qx 1000" }, "File is owned by UID 1000"),
          ],
        },
      ],
      skills: ["storage", "security"],
    },
    {
      slug: "shared-readonly-volume",
      title: "Share a volume read-only",
      difficulty: "EASY",
      stage: "INTERMEDIATE",
      estimatedMinutes: 10,
      objective: "Give a consumer access to data without the ability to change it.",
      conceptMd: "The same volume can be mounted by many containers. `:ro` makes a particular mount read-only.",
      instructionsMd: `
1. Run **producer** (\`alpine:3.20\`) with volume **reports** at \`/reports\`, command \`sh -c 'date > /reports/latest.txt; sleep infinity'\`.
2. Run **reader** (\`alpine:3.20\`, \`sleep infinity\`) mounting **reports** at \`/reports\` **read-only**.
3. Prove it: \`docker exec reader cat /reports/latest.txt\` works, \`docker exec reader touch /reports/x\` fails.
`,
      tasks: [
        {
          title: "Read-only consumer",
          description: "reader sees data but cannot write.",
          rules: [
            rule("container_mount", { name: "producer", type: "volume", source: "reports", destination: "/reports", readOnly: false }, "producer mounts reports read-write"),
            rule("container_mount", { name: "reader", type: "volume", source: "reports", destination: "/reports", readOnly: true }, "reader mounts reports read-only"),
            rule("command_succeeds", { command: "docker exec reader cat /reports/latest.txt >/dev/null && ! docker exec reader touch /reports/x 2>/dev/null" }, "reader can read but not write"),
          ],
        },
      ],
      skills: ["storage"],
    },
  ],

  // ───────────────────────── Level 6 ─────────────────────────
  "docker-compose": [
    {
      slug: "compose-env-interpolation",
      title: "Compose variables and .env files",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 12,
      objective: "Make one Compose file serve many environments through variables.",
      conceptMd: "Compose substitutes `${VAR}` and `${VAR:-default}` from the shell and from a `.env` file next to the compose file.",
      instructionsMd: `
In \`/root/lab/envdemo\`, the compose file hard-codes the port and image tag.

1. Change it to use \`\${APP_PORT}\` for the published port and \`\${APP_TAG:-1.27-alpine}\` for the nginx tag.
2. Create \`/root/lab/envdemo/.env\` with \`APP_PORT=8188\` (no APP_TAG – let the default apply).
3. Check with \`docker compose config\`, then start project **envdemo**.
`,
      environment: { files: { "envdemo/compose.yaml": "services:\n  web:\n    image: nginx:1.26-alpine\n    ports:\n      - \"8080:80\"\n" } },
      tasks: [
        {
          title: "Parameterized stack",
          description: "Variables drive port and tag.",
          rules: [
            rule("file_contains", { path: "/root/lab/envdemo/compose.yaml", pattern: "\\$\\{APP_PORT" }, "compose.yaml uses ${APP_PORT}"),
            rule("file_contains", { path: "/root/lab/envdemo/compose.yaml", pattern: "\\$\\{APP_TAG:-1\\.27-alpine\\}" }, "compose.yaml uses ${APP_TAG:-1.27-alpine}"),
            rule("file_contains", { path: "/root/lab/envdemo/.env", pattern: "^APP_PORT=8188", flags: "m" }, ".env sets APP_PORT=8188"),
            rule("http_ok", { url: "http://localhost:8188" }, "envdemo answers on 8188"),
            rule("command_succeeds", { command: "docker inspect -f '{{.Config.Image}}' $(docker ps -q --filter label=com.docker.compose.project=envdemo --filter label=com.docker.compose.service=web) | grep -qx nginx:1.27-alpine" }, "Default tag 1.27-alpine is in use"),
          ],
        },
      ],
      skills: ["compose", "configuration"],
    },
    {
      slug: "compose-override-files",
      title: "Environment-specific override files",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 15,
      objective: "Layer Compose files for development vs production.",
      conceptMd: "`docker compose -f base.yaml -f prod.yaml` merges files left to right. `compose.override.yaml` is applied automatically – but only when no `-f` is given.",
      instructionsMd: `
\`/root/lab/layers\` has \`compose.yaml\` (base) and \`compose.override.yaml\` (dev: bind-mounts source, debug env).

1. Write \`compose.prod.yaml\` that sets \`restart: always\`, env \`APP_ENV=production\` and publishes **8280** → 80.
2. Start project **layers-prod** using **only** the base and prod files (the dev override must not apply).
`,
      environment: {
        files: {
          "layers/compose.yaml": "services:\n  web:\n    image: nginx:alpine\n    environment:\n      APP_ENV: base\n",
          "layers/compose.override.yaml": "services:\n  web:\n    environment:\n      APP_ENV: development\n      DEBUG: \"true\"\n    volumes:\n      - ./src:/usr/share/nginx/html\n    ports:\n      - \"8180:80\"\n",
          "layers/src/index.html": "<h1>dev build</h1>\n",
        },
      },
      tasks: [
        {
          title: "Production stack",
          description: "Base + prod merged, no dev override.",
          rules: [
            rule("compose_service_running", { project: "layers-prod", service: "web" }, "layers-prod/web is running"),
            rule("command_succeeds", { command: "c=$(docker ps -q --filter label=com.docker.compose.project=layers-prod --filter label=com.docker.compose.service=web | head -1); [ \"$(docker inspect -f '{{.HostConfig.RestartPolicy.Name}}' $c)\" = always ] && docker inspect -f '{{json .Config.Env}}' $c | grep -q 'APP_ENV=production'" }, "restart: always and APP_ENV=production"),
            rule("command_succeeds", { command: "c=$(docker ps -q --filter label=com.docker.compose.project=layers-prod --filter label=com.docker.compose.service=web | head -1); ! docker inspect -f '{{json .Config.Env}}' $c | grep -q DEBUG && [ \"$(docker inspect -f '{{len .Mounts}}' $c)\" = 0 ]" }, "Dev override not applied (no DEBUG, no bind mount)", "Pass both files explicitly with -f; compose.override.yaml is then ignored."),
            rule("http_ok", { url: "http://localhost:8280" }, "Production stack on 8280"),
          ],
        },
      ],
      skills: ["compose", "deployments"],
    },
    {
      slug: "compose-healthy-deps",
      title: "Health-gated startup order",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 15,
      objective: "Stop a service from starting before its database is ready.",
      conceptMd: "`depends_on` without a condition only orders container creation. `condition: service_healthy` waits for the dependency's health check.",
      instructionsMd: `
In \`/root/lab/gated\`, the **api** exits if Redis isn't reachable at startup, and **db** takes ~10 s to come up.

1. Add a health check to **db** (\`redis-cli ping\`).
2. Make **api** wait for db to be **healthy**.
3. Run project **gated** and confirm \`curl localhost:3010/health\`.
`,
      environment: {
        files: {
          "gated/api/server.js": `const http = require("http");
const net = require("net");
const host = process.env.DB_HOST || "db";
const s = net.connect({ host, port: 6379, timeout: 2000 }, () => {
  s.destroy();
  console.log("db reachable, starting api");
  http.createServer((q, r) => r.end(JSON.stringify({ status: "ok", db: "up" }))).listen(3010);
});
const fail = (e) => { console.error("FATAL: database not reachable at startup:", e && e.code); process.exit(1); };
s.on("error", fail);
s.on("timeout", () => fail({ code: "TIMEOUT" }));
`,
          "gated/api/Dockerfile": "FROM node:20-alpine\nWORKDIR /app\nCOPY server.js .\nUSER node\nCMD [\"node\", \"server.js\"]\n",
          "gated/compose.yaml": "services:\n  api:\n    build: ./api\n    ports: [\"3010:3010\"]\n    depends_on: [db]\n  db:\n    image: redis:7-alpine\n    command: sh -c \"sleep 10 && redis-server\"\n",
        },
      },
      tasks: [
        {
          title: "Gated startup",
          description: "db healthy, api waits for it.",
          rules: [
            rule("file_contains", { path: "/root/lab/gated/compose.yaml", pattern: "condition:\\s*service_healthy" }, "api uses condition: service_healthy"),
            rule("command_succeeds", { command: "c=$(docker ps -q --filter label=com.docker.compose.project=gated --filter label=com.docker.compose.service=db | head -1); [ \"$(docker inspect -f '{{.State.Health.Status}}' $c)\" = healthy ]" }, "db is healthy"),
            rule("compose_service_running", { project: "gated", service: "api" }, "api is running"),
            rule("http_ok", { url: "http://localhost:3010/health", contains: "\"db\":\"up\"" }, "api answers on 3010"),
          ],
        },
      ],
      skills: ["compose", "reliability"],
    },
  ],

  // ───────────────────────── Level 7 ─────────────────────────
  "docker-advanced": [
    {
      slug: "linux-capabilities",
      title: "Drop and add Linux capabilities",
      difficulty: "MEDIUM",
      stage: "ADVANCED",
      estimatedMinutes: 15,
      objective: "See exactly what a single capability allows.",
      conceptMd: "Root inside a container is limited by its capability set. Removing `CHOWN` stops even root from changing ownership; adding `NET_ADMIN` allows network configuration.",
      instructionsMd: `
1. Run **nochown** (\`alpine:3.20\`, \`sleep infinity\`) with the \`CHOWN\` capability dropped. Try \`docker exec nochown sh -c 'touch /tmp/f && chown nobody /tmp/f'\` – it fails even as root.
2. Run **netadmin** (\`alpine:3.20\`, \`sleep infinity\`) with \`NET_ADMIN\` added, then inside it add the address \`10.9.9.9/32\` to the \`lo\` interface with \`ip addr add\`.
`,
      tasks: [
        {
          title: "Capability changes",
          description: "Each container's capability set is as required and observed.",
          rules: [
            rule("container_cap_drop", { name: "nochown", capability: "CHOWN" }, "nochown drops CHOWN"),
            rule("command_succeeds", { command: "! docker exec nochown sh -c 'touch /tmp/f && chown nobody /tmp/f' 2>/dev/null" }, "chown is denied in nochown"),
            rule("command_succeeds", { command: "docker inspect -f '{{json .HostConfig.CapAdd}}' netadmin | grep -q NET_ADMIN" }, "netadmin adds NET_ADMIN"),
            rule("command_succeeds", { command: "docker exec netadmin ip addr show lo | grep -q 10.9.9.9" }, "10.9.9.9 configured on lo inside netadmin"),
          ],
        },
      ],
      skills: ["security"],
    },
    {
      slug: "seccomp-profile",
      title: "Write a custom seccomp profile",
      difficulty: "HARD",
      stage: "ADVANCED",
      estimatedMinutes: 20,
      objective: "Block specific system calls for a container.",
      conceptMd: "Seccomp filters syscalls. Docker's default profile blocks ~44 dangerous ones; a custom profile can deny anything your workload never needs.",
      instructionsMd: `
1. Write \`/root/lab/no-mkdir.json\`: default action \`SCMP_ACT_ALLOW\`, and the syscalls \`mkdir\` and \`mkdirat\` return an error (\`SCMP_ACT_ERRNO\`).
2. Run **sandboxed** (\`alpine:3.20\`, \`sleep infinity\`) with \`--security-opt seccomp=/root/lab/no-mkdir.json\`.
3. Verify: \`docker exec sandboxed mkdir /tmp/x\` fails, \`docker exec sandboxed touch /tmp/y\` works.
`,
      tasks: [
        {
          title: "Syscall filtering",
          description: "mkdir blocked, everything else works.",
          rules: [
            rule("command_succeeds", { command: "jq -e '.defaultAction == \"SCMP_ACT_ALLOW\" and ([.syscalls[] | select(.action == \"SCMP_ACT_ERRNO\") | .names[]] | index(\"mkdir\") and index(\"mkdirat\"))' /root/lab/no-mkdir.json" }, "Profile allows by default and denies mkdir/mkdirat"),
            rule("command_succeeds", { command: "docker inspect -f '{{json .HostConfig.SecurityOpt}}' sandboxed | grep -q seccomp" }, "sandboxed runs with a custom seccomp profile"),
            rule("command_succeeds", { command: "! docker exec sandboxed mkdir /tmp/blocked 2>/dev/null && docker exec sandboxed touch /tmp/allowed" }, "mkdir fails, touch succeeds"),
          ],
        },
      ],
      skills: ["security"],
    },
    {
      slug: "events-audit",
      title: "Audit activity with docker events",
      difficulty: "MEDIUM",
      stage: "ADVANCED",
      estimatedMinutes: 12,
      objective: "Use the event stream as an audit trail.",
      conceptMd: "`docker events` streams every daemon action. With `--since/--until` it replays history; `--filter` and `--format` turn it into a log.",
      instructionsMd: `
1. Run, stop and start a container named **audited** (\`alpine:3.20\`, \`sleep infinity\`).
2. Write the container events of the last 15 minutes **for audited only** to \`/root/lab/events.log\`, one line per event in the form \`<action> <container name>\`, e.g.:
   \`docker events --since 15m --until 0s --filter container=audited --format '{{.Action}} {{.Actor.Attributes.name}}' > /root/lab/events.log\`
`,
      tasks: [
        {
          title: "Audit log",
          description: "events.log records the lifecycle.",
          rules: [
            rule("container_running", { name: "audited" }, "audited is running"),
            rule("command_succeeds", { command: "grep -q '^start audited' /root/lab/events.log && grep -q '^die audited' /root/lab/events.log && grep -q '^stop audited' /root/lab/events.log" }, "events.log contains start, stop and die for audited"),
            rule("command_succeeds", { command: "! grep -v ' audited$' /root/lab/events.log | grep -q ." }, "Only audited's events are logged"),
          ],
        },
      ],
      skills: ["operations", "logging"],
    },
    {
      slug: "docker-contexts",
      title: "Docker contexts",
      difficulty: "EASY",
      stage: "ADVANCED",
      estimatedMinutes: 8,
      objective: "Point the CLI at different engines with named contexts.",
      conceptMd: "A context stores an engine endpoint (local socket, ssh://, tcp://). `docker context use` switches the default for all commands.",
      instructionsMd: `
1. Create a context **lab-local** for \`unix:///var/run/docker.sock\` with the description \`DockerLab engine\`.
2. Switch to it and run \`docker ps\` to prove it works.
3. List contexts – the active one has a \`*\`.

(In real life the endpoint would be e.g. \`ssh://deploy@prod-host\`.)
`,
      tasks: [
        {
          title: "Context in use",
          description: "lab-local exists and is active.",
          rules: [
            rule("command_succeeds", { command: "docker context inspect lab-local -f '{{.Endpoints.docker.Host}}' | grep -qx unix:///var/run/docker.sock" }, "lab-local points at the local socket"),
            rule("command_succeeds", { command: "docker context show | grep -qx lab-local" }, "lab-local is the active context", "docker context use lab-local"),
          ],
        },
      ],
      skills: ["docker-cli", "operations"],
    },
  ],

  // ───────────────────────── Level 8 ─────────────────────────
  "docker-swarm": [
    {
      slug: "swarm-global-placement",
      title: "Global services and placement constraints",
      difficulty: "MEDIUM",
      stage: "ADVANCED",
      estimatedMinutes: 15,
      objective: "Control where tasks run.",
      conceptMd: "Global services run one task on every node (agents, log shippers). Constraints and node labels pin replicated services to suitable nodes.",
      instructionsMd: `
1. Initialize a swarm (\`--advertise-addr eth0\`).
2. Create a **global** service **node-agent** (\`alpine:3.20\`, \`sleep infinity\`).
3. Label this node with \`zone=a\`.
4. Create a service **pinned** (\`nginx:alpine\`, 2 replicas) constrained to \`node.labels.zone==a\`.
`,
      tasks: [
        {
          title: "Placement",
          description: "Global agent and constrained service run.",
          rules: [
            rule("command_succeeds", { command: "docker service ls --filter name=node-agent --format '{{.Name}} {{.Mode}}' | grep -qx 'node-agent global'" }, "node-agent runs in global mode"),
            rule("command_succeeds", { command: "docker node inspect self -f '{{index .Spec.Labels \"zone\"}}' | grep -qx a" }, "Node labelled zone=a"),
            rule("command_succeeds", { command: "docker service inspect pinned -f '{{json .Spec.TaskTemplate.Placement.Constraints}}' | grep -q 'node.labels.zone *== *a'" }, "pinned has the zone constraint"),
            rule("swarm_service_replicas", { service: "pinned", replicas: 2 }, "pinned runs 2/2"),
          ],
        },
      ],
      skills: ["orchestration"],
    },
    {
      slug: "swarm-configs",
      title: "Swarm configs",
      difficulty: "MEDIUM",
      stage: "ADVANCED",
      estimatedMinutes: 12,
      objective: "Ship configuration files to services without baking them into images.",
      conceptMd: "Configs are like secrets for non-sensitive files: stored in the swarm, mounted into tasks, versioned by name.",
      instructionsMd: `
1. Create a config **site_index** from \`/root/lab/index.html\`.
2. Create service **site** (\`nginx:alpine\`, 1 replica, port **8091** → 80) mounting site_index at \`/usr/share/nginx/html/index.html\`.
`,
      environment: { setup: "docker swarm init --advertise-addr eth0 >/dev/null 2>&1 || true", files: { "index.html": "<h1>Served from a swarm config</h1>\n" } },
      tasks: [
        {
          title: "Config-driven service",
          description: "site serves the config file.",
          rules: [
            rule("command_succeeds", { command: "docker config inspect site_index >/dev/null" }, "Config site_index exists"),
            rule("swarm_service_replicas", { service: "site", replicas: 1 }, "site runs 1/1"),
            rule("http_ok", { url: "http://localhost:8091", contains: "Served from a swarm config" }, "site serves the config content"),
          ],
        },
      ],
      skills: ["orchestration", "configuration"],
    },
  ],

  // ───────────────────────── Level 9 ─────────────────────────
  "docker-production": [
    {
      slug: "registry-with-auth",
      title: "Run an authenticated private registry",
      difficulty: "HARD",
      stage: "EXPERT",
      estimatedMinutes: 20,
      objective: "Protect a registry with credentials and push to it.",
      conceptMd: "registry:2 supports htpasswd authentication. Clients must `docker login` before pushing or pulling.",
      instructionsMd: `
1. Create \`/root/lab/auth/htpasswd\` with user **admin**, password **s3cret** (bcrypt):
   \`docker run --rm --entrypoint htpasswd httpd:2 -Bbn admin s3cret > /root/lab/auth/htpasswd\`
2. Run \`registry:2\` as **secure-registry** on port **5001** → 5000 with htpasswd auth (\`REGISTRY_AUTH=htpasswd\`, \`REGISTRY_AUTH_HTPASSWD_REALM\`, \`REGISTRY_AUTH_HTPASSWD_PATH\`) and the file mounted.
3. Log in to \`localhost:5001\` and push \`alpine:3.20\` as \`localhost:5001/team/app:1.0\`.
`,
      environment: { setup: "mkdir -p /root/lab/auth" },
      tasks: [
        {
          title: "Protected registry",
          description: "Anonymous access refused, authenticated push succeeded.",
          rules: [
            rule("container_running", { name: "secure-registry" }, "secure-registry is running"),
            rule("http_ok", { url: "http://localhost:5001/v2/", status: [401] }, "Anonymous requests get 401"),
            rule("command_succeeds", { command: "curl -sf -u admin:s3cret localhost:5001/v2/team/app/tags/list | jq -e '.tags | index(\"1.0\")'" }, "team/app:1.0 is in the registry"),
          ],
        },
      ],
      skills: ["registries", "security"],
    },
    {
      slug: "scaled-behind-proxy",
      title: "Scale an app behind a load-balancing proxy",
      difficulty: "MEDIUM",
      stage: "EXPERT",
      estimatedMinutes: 15,
      objective: "Run several replicas behind one entry point and prove traffic is spread.",
      conceptMd: "Nginx resolving a Compose service name gets every replica's address and round-robins across them.",
      instructionsMd: `
\`/root/lab/scaled\` contains a stack with **lb** (Nginx) and **app** (prints its hostname).

1. Start project **scaled** with **3** app replicas.
2. Run \`for i in $(seq 6); do curl -s localhost:8380; done\` – you should see different hostnames.
3. Make sure **app** publishes no ports – only **lb** does.
`,
      environment: {
        files: {
          "scaled/compose.yaml": "services:\n  lb:\n    image: nginx:alpine\n    ports: [\"8380:80\"]\n    volumes: [\"./lb.conf:/etc/nginx/conf.d/default.conf:ro\"]\n    depends_on: [app]\n  app:\n    image: nginx:alpine\n    command: sh -c \"echo served-by-$$(hostname) > /usr/share/nginx/html/index.html && exec nginx -g 'daemon off;'\"\n",
          "scaled/lb.conf": "upstream app_pool {\n  server app:80;\n}\nserver {\n  listen 80;\n  location / { proxy_pass http://app_pool; }\n}\n",
        },
      },
      tasks: [
        {
          title: "Load-balanced replicas",
          description: "3 replicas behind lb.",
          rules: [
            rule("compose_service_count", { project: "scaled", service: "app", count: 3 }, "3 app replicas running"),
            rule("compose_service_running", { project: "scaled", service: "lb" }, "lb running"),
            rule("command_succeeds", { command: "[ $(for i in $(seq 12); do curl -s localhost:8380; done | sort -u | wc -l) -ge 2 ]" }, "Responses come from more than one replica", "Start lb after scaling (or restart it) so Nginx resolves all replica addresses."),
            rule("command_succeeds", { command: "for c in $(docker ps -q --filter label=com.docker.compose.project=scaled --filter label=com.docker.compose.service=app); do [ -z \"$(docker port $c)\" ] || exit 1; done" }, "app replicas publish no ports"),
          ],
        },
      ],
      skills: ["production", "scaling"],
    },
  ],
};
