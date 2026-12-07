import { rule, type ModuleSpec } from "../types";

export const level7: ModuleSpec = {
  slug: "docker-advanced",
  title: "Advanced Docker",
  summary: "BuildKit, Buildx, build secrets, container security, vulnerability scanning, logging and daemon configuration.",
  stage: "ADVANCED",
  levelNumber: 7,
  topics: [
    "Multi-stage builds", "BuildKit", "Docker Buildx", "Build secrets", "Docker contexts", "Docker plugins",
    "Container resource management", "Security best practices", "Non-root containers", "Linux capabilities",
    "Seccomp", "AppArmor", "Image vulnerability scanning", "Container hardening", "Logging drivers",
    "Docker events", "Docker daemon configuration", "Docker troubleshooting",
  ],
  lessons: [
    {
      slug: "buildkit-buildx",
      title: "BuildKit, Buildx and build secrets",
      estimatedMinutes: 8,
      contentMd: `
**BuildKit** is Docker's build engine (default since 23.0): parallel stages, better caching, cache mounts and secrets. **Buildx** is the CLI plugin that drives it, including remote/multi-node builders and multi-platform images.

~~~dockerfile
# syntax=docker/dockerfile:1
FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN --mount=type=cache,target=/root/.npm npm ci          # persistent package cache
RUN --mount=type=secret,id=npm_token \\
    NPM_TOKEN=$(cat /run/secrets/npm_token) npm run fetch-private
~~~
~~~bash
docker build --secret id=npm_token,src=./token.txt -t app .
docker buildx create --name labbuilder --use              # docker-container driver
docker buildx build --cache-to type=local,dest=./cache --cache-from type=local,src=./cache --load -t app .
docker buildx build --platform linux/amd64,linux/arm64 --push -t registry/app:1.0 .
~~~

Never use \`ARG\`/\`ENV\` for secrets: they are stored in the image metadata (\`docker history\`). Secret mounts exist only during that one \`RUN\`.

**Docker contexts** (\`docker context create/use\`) point the CLI at different engines (local, SSH, remote). **Plugins** (\`buildx\`, \`compose\`, \`scout\`) are executables in \`~/.docker/cli-plugins\`.
`,
    },
    {
      slug: "container-security",
      title: "Container security: users, capabilities, seccomp, AppArmor",
      estimatedMinutes: 10,
      contentMd: `
Containers share the host kernel, so a compromised container should have as little power as possible.

| Control | How |
|---|---|
| Non-root user | \`USER 10001\` in the Dockerfile / \`--user 10001:10001\` |
| Drop capabilities | \`--cap-drop ALL --cap-add NET_BIND_SERVICE\` |
| No privilege escalation | \`--security-opt no-new-privileges\` |
| Read-only root filesystem | \`--read-only --tmpfs /tmp\` |
| Syscall filtering | default seccomp profile (never \`seccomp=unconfined\` in prod) |
| MAC policies | AppArmor (\`--security-opt apparmor=…\`) / SELinux labels |
| Never | \`--privileged\`, mounting \`/var/run/docker.sock\` into untrusted containers |

**Capabilities** split root's powers into ~40 pieces (\`CAP_NET_ADMIN\`, \`CAP_SYS_ADMIN\`…). Docker grants a default subset; most apps need none.

**Image scanning** (Trivy, Grype, Docker Scout) matches installed packages against CVE databases. Fewer packages → fewer CVEs: minimal bases are a security control.
~~~bash
docker run --rm -v /var/run/docker.sock:/var/run/docker.sock aquasec/trivy image --severity HIGH,CRITICAL myimage:1.0
~~~
(Mounting the socket is acceptable here because your lab engine is private to you.)
`,
    },
    {
      slug: "logging-events-daemon",
      title: "Logging drivers, events and daemon configuration",
      estimatedMinutes: 7,
      contentMd: `
- **Logging drivers**: \`json-file\` (default), \`local\`, \`journald\`, \`syslog\`, \`fluentd\`, \`awslogs\`, \`gelf\`… Without rotation, \`json-file\` grows forever – always set \`max-size\`/\`max-file\`.
~~~bash
docker run --log-driver json-file --log-opt max-size=10m --log-opt max-file=3 …
~~~
- **Events**: \`docker events --since 10m --filter type=container\` streams everything the daemon does – invaluable when containers restart mysteriously.
- **Daemon configuration** lives in \`/etc/docker/daemon.json\`:
~~~json
{ "log-driver": "json-file", "log-opts": { "max-size": "10m", "max-file": "3" },
  "live-restore": true, "default-address-pools": [{ "base": "10.10.0.0/16", "size": 24 }] }
~~~
Invalid JSON prevents the daemon from starting. Validate with \`jq . /etc/docker/daemon.json\` before restarting, and read the daemon log when it fails.

In DockerLab, restart your lab's engine with \`dockerlab-restart-engine\`; its log is at \`/var/log/dockerd.log\`.
`,
    },
  ],
  labs: [
    {
      slug: "harden-container",
      title: "Secure a production container",
      difficulty: "HARD",
      stage: "ADVANCED",
      estimatedMinutes: 20,
      objective: "Build a non-root image and run it with a minimal set of privileges.",
      conceptMd: "Defence in depth: non-root user, no capabilities, no privilege escalation, read-only filesystem.",
      instructionsMd: `
\`/root/lab/secure-app\` contains a tiny static web server script.

1. Write a Dockerfile (base \`alpine:3.20\`) that creates a non-root user and runs the app as that user. Build it as \`secure-app:1.0\`.
2. Run it as **secure** on port **8086** → 8080 with:
   - all capabilities dropped,
   - \`no-new-privileges\`,
   - a read-only root filesystem (give it a tmpfs at \`/tmp\`).
3. Verify: \`docker exec secure id\` must not show uid 0.
`,
      environment: {
        files: {
          "secure-app/serve.sh": "#!/bin/sh\nmkdir -p /tmp/www\necho 'secure app ok' > /tmp/www/index.html\nexec httpd -f -p 8080 -h /tmp/www\n",
        },
      },
      tasks: [
        { title: "Non-root image", description: "secure-app:1.0 declares a non-root USER.", rules: [rule("image_user", { ref: "secure-app:1.0", nonRoot: true }, "secure-app:1.0 runs as a non-root user", "Add a user (adduser -D -u 10001 app) and USER app.")] },
        {
          title: "Hardened runtime",
          description: "secure runs with minimal privileges.",
          rules: [
            rule("container_running", { name: "secure" }, "secure is running"),
            rule("container_user", { name: "secure", nonRoot: true }, "Process inside secure is not root"),
            rule("container_cap_drop", { name: "secure", capability: "ALL" }, "All capabilities dropped"),
            rule("container_security_opt", { name: "secure", option: "no-new-privileges" }, "no-new-privileges is set"),
            rule("container_readonly_rootfs", { name: "secure" }, "Root filesystem is read-only"),
            rule("http_ok", { url: "http://localhost:8086", contains: "secure app ok" }, "The app still serves on 8086"),
          ],
        },
      ],
      skills: ["security"],
    },
    {
      slug: "build-secrets",
      title: "Use build secrets safely",
      difficulty: "HARD",
      stage: "ADVANCED",
      estimatedMinutes: 15,
      objective: "Use a secret during a build without leaking it into the image.",
      conceptMd: "Secret mounts are available to one RUN step and never written to a layer.",
      instructionsMd: `
\`/root/lab/secret-build/token.txt\` contains an API token (\`S3CR3T-…\`). The build must use it to "download" a file, but the token must not end up anywhere in the image.

1. Write a Dockerfile (\`alpine:3.20\`) with a \`RUN --mount=type=secret,id=api_token …\` step that writes \`downloaded with token\` to \`/app/artifact.txt\` only if the secret is readable.
2. Build \`secret-app:1.0\` passing the secret with \`--secret\`.
3. Confirm the token appears neither in \`docker history --no-trunc\` nor in the image's filesystem.
`,
      environment: { setup: "mkdir -p /root/lab/secret-build\necho \"S3CR3T-$(head -c 4 /dev/urandom | od -An -tx1 | tr -d ' \\n')\" > /root/lab/secret-build/token.txt" },
      tasks: [
        {
          title: "Secret mount",
          description: "The Dockerfile uses a secret mount and the artifact exists.",
          rules: [
            rule("file_contains", { path: "/root/lab/secret-build/Dockerfile", pattern: "--mount=type=secret" }, "Dockerfile uses RUN --mount=type=secret"),
            rule("command_succeeds", { command: "docker run --rm secret-app:1.0 cat /app/artifact.txt | grep -q 'downloaded with token'" }, "secret-app:1.0 contains the artifact"),
          ],
        },
        {
          title: "No leak",
          description: "The token is not in history or filesystem.",
          rules: [
            rule("command_succeeds", { command: "T=$(cat /root/lab/secret-build/token.txt); ! docker history --no-trunc secret-app:1.0 | grep -q \"$T\"" }, "Token not in image history", "Don't pass the token with ARG or ENV."),
            rule("command_succeeds", { command: "T=$(cat /root/lab/secret-build/token.txt); ! docker run --rm -e T=\"$T\" secret-app:1.0 sh -c 'grep -rsl \"$T\" /app /etc /root /home /tmp /usr /var /opt /srv 2>/dev/null' | grep -q ." }, "Token not in image filesystem", "Don't COPY token.txt or write it to a file."),
          ],
        },
      ],
      skills: ["security", "dockerfile"],
    },
    {
      slug: "logging-and-daemon",
      title: "Configure logging and the Docker daemon",
      difficulty: "HARD",
      stage: "ADVANCED",
      estimatedMinutes: 20,
      objective: "Configure log rotation per container and engine-wide defaults in daemon.json.",
      conceptMd: "Per-container log options override daemon defaults. Daemon changes require an engine restart.",
      instructionsMd: `
1. Run \`alpine:3.20\` as **chatty** printing a line every second, with the \`json-file\` driver, \`max-size=1m\` and \`max-file=3\`.
2. Create \`/etc/docker/daemon.json\` enabling \`live-restore\` and default log options \`max-size: 10m\`, \`max-file: 3\`.
3. Restart your lab engine with \`dockerlab-restart-engine\` and confirm with \`docker info | grep -i "live restore"\`.
4. Use \`docker events --since 5m --until 0s\` to see what happened during the restart.
`,
      tasks: [
        {
          title: "Rotated container logs",
          description: "chatty has rotation configured.",
          rules: [
            rule("container_log_driver", { name: "chatty", driver: "json-file", options: { "max-size": "1m", "max-file": "3" } }, "chatty uses json-file with max-size=1m, max-file=3"),
          ],
        },
        {
          title: "Daemon configuration",
          description: "The engine runs with live-restore and default log rotation.",
          rules: [
            rule("command_succeeds", { command: "jq -e '.[\"live-restore\"] == true and .[\"log-opts\"][\"max-size\"] == \"10m\"' /etc/docker/daemon.json" }, "daemon.json is valid and sets live-restore and max-size"),
            rule("command_succeeds", { command: "[ \"$(docker info -f '{{.LiveRestoreEnabled}}')\" = true ]" }, "The running engine has live-restore enabled", "Restart the engine after editing daemon.json."),
          ],
        },
      ],
      skills: ["operations", "logging"],
    },
    {
      slug: "buildx-cache",
      title: "Buildx builders and exported cache",
      difficulty: "MEDIUM",
      stage: "ADVANCED",
      estimatedMinutes: 15,
      objective: "Create a dedicated BuildKit builder and reuse build cache across builders.",
      conceptMd: "Exported cache lets CI runners start warm instead of rebuilding every layer.",
      instructionsMd: `
1. Create a buildx builder named **labbuilder** with the \`docker-container\` driver and use it.
2. Build \`/root/lab/cache-demo\` as \`cache-demo:1.0\` with \`--load\`, exporting cache to \`/root/lab/buildcache\` (\`type=local\`).
3. Delete the image and rebuild using \`--cache-from\` – notice the \`CACHED\` steps.
`,
      environment: { files: { "cache-demo/Dockerfile": "FROM alpine:3.20\nRUN apk add --no-cache curl jq\nRUN sleep 5 && echo 'expensive step' > /expensive.txt\nCMD [\"cat\", \"/expensive.txt\"]\n" } },
      tasks: [
        {
          title: "Builder and cache",
          description: "labbuilder exists, cache exported, image loaded.",
          rules: [
            rule("command_succeeds", { command: "docker buildx inspect labbuilder | grep -q docker-container" }, "labbuilder uses the docker-container driver"),
            rule("file_exists", { path: "/root/lab/buildcache/index.json" }, "Cache exported to /root/lab/buildcache"),
            rule("image_exists", { ref: "cache-demo:1.0" }, "cache-demo:1.0 is loaded into the engine", "Use --load so the result appears in docker image ls."),
          ],
        },
      ],
      skills: ["dockerfile", "ci-cd"],
    },
    {
      slug: "scan-and-reduce",
      title: "Scan images and reduce the attack surface",
      difficulty: "HARD",
      stage: "ADVANCED",
      estimatedMinutes: 20,
      objective: "Find vulnerabilities with Trivy and fix them by changing the base image.",
      conceptMd: "Most CVEs come from the base image's packages; upgrading or minimizing the base removes them.",
      instructionsMd: `
The image \`legacy-tool:1.0\` was built from an end-of-life base image.

1. Scan it: \`docker run --rm -v /var/run/docker.sock:/var/run/docker.sock aquasec/trivy:0.57.0 image legacy-tool:1.0\`. Save a JSON report (\`--format json\`) to \`/root/lab/scan.json\`.
2. Edit \`/root/lab/legacy-tool/Dockerfile\` to fix the problem and build \`legacy-tool:2.0\` with **no HIGH or CRITICAL** findings. It must still print \`tool ok\`.
`,
      environment: {
        files: { "legacy-tool/Dockerfile": "FROM alpine:3.14\nRUN apk add --no-cache curl\nCMD [\"sh\", \"-c\", \"echo tool ok\"]\n" },
        setup: "docker build -q -t legacy-tool:1.0 /root/lab/legacy-tool >/dev/null",
      },
      tasks: [
        { title: "Scan report", description: "scan.json is a Trivy report.", rules: [rule("command_succeeds", { command: "jq -e '.ArtifactName' /root/lab/scan.json" }, "scan.json is a valid Trivy JSON report")] },
        {
          title: "Clean image",
          description: "legacy-tool:2.0 has no HIGH/CRITICAL CVEs.",
          rules: [
            rule("command_succeeds", { command: "docker run --rm legacy-tool:2.0 | grep -q 'tool ok'" }, "legacy-tool:2.0 still works"),
            rule("command_succeeds", { command: "docker run --rm -v /var/run/docker.sock:/var/run/docker.sock aquasec/trivy:0.57.0 image --quiet --severity HIGH,CRITICAL --exit-code 1 legacy-tool:2.0", timeoutSec: 240 }, "Trivy finds no HIGH/CRITICAL vulnerabilities in 2.0", "Move to a supported base image release."),
          ],
        },
      ],
      skills: ["security", "image-optimization"],
    },
  ],
};
