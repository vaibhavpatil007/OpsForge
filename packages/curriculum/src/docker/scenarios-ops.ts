import { rule, type ScenarioSpec } from "../types";

const MB = 1024 * 1024;

const scenario = (s: ScenarioSpec): ScenarioSpec => ({ ...s, lab: { ...s.lab, kind: "SCENARIO" } });

/**
 * Third wave of incident challenges: everyday operational failures (bind
 * addresses, mounts, logs, release builds). Each starts from a broken
 * environment built by `setup` and is graded only on the repaired state.
 */
export const opsScenarios: ScenarioSpec[] = [
  scenario({
    context: "The ledger service was containerized yesterday. The container is up, its log says it is listening, but every request to the published port fails.",
    problem: "ledger runs and logs \"listening\", yet nothing answers on localhost:8090. Find out why the published port doesn't reach the app and fix it without host networking.",
    resources: ["docker logs ledger", "docker port ledger", "docker exec ledger netstat -tln", "/root/lab/ledger"],
    solutionMd: `
1. \`curl localhost:8090\` → *connection reset* / *empty reply*. \`docker port ledger\` shows the mapping is fine.
2. \`docker logs ledger\` → \`ledger listening on 127.0.0.1:8090\`.
3. Inside a container, **127.0.0.1 is the container's own loopback**. Docker forwards published ports to the container's **eth0** address, where nothing listens.
4. The app reads \`BIND_ADDR\` (default \`127.0.0.1\`). Recreate it listening on all interfaces:
   \`docker rm -f ledger && docker run -d --name ledger -p 8090:8090 -e BIND_ADDR=0.0.0.0 ledger:1.0\`
   (or set \`ENV BIND_ADDR=0.0.0.0\` in the Dockerfile and rebuild).

**Takeaway:** a server in a container must bind \`0.0.0.0\` (or the container IP). Restrict exposure on the **host** side instead: \`-p 127.0.0.1:8090:8090\`. \`--network host\` "works" but throws away isolation.
`,
    timeLimitMinutes: 10,
    lab: {
      slug: "scenario-localhost-bind",
      title: "Listening, but unreachable",
      difficulty: "EASY",
      stage: "BEGINNER",
      estimatedMinutes: 10,
      objective: "Make the ledger service reachable on its published port.",
      conceptMd: "Published ports are forwarded to the container's network interface, not to its loopback.",
      instructionsMd: "Container **ledger** (image `ledger:1.0`, source in `/root/lab/ledger`) must answer on **localhost:8090** with `ledger ok`. Keep port 8090 and don't use `--network host`.",
      environment: {
        files: {
          "ledger/app.py": `import os
from http.server import BaseHTTPRequestHandler, HTTPServer

# Safe default for local development: only accept local connections.
addr = os.environ.get("BIND_ADDR", "127.0.0.1")
port = int(os.environ.get("PORT", "8090"))


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        body = b"ledger ok\\n"
        self.send_response(200)
        self.send_header("Content-Type", "text/plain")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


print(f"ledger listening on {addr}:{port}", flush=True)
HTTPServer((addr, port), Handler).serve_forever()
`,
          "ledger/Dockerfile": "FROM python:3.12-alpine\nWORKDIR /app\nCOPY app.py .\nUSER nobody\nEXPOSE 8090\nCMD [\"python\", \"-u\", \"app.py\"]\n",
        },
        setup: "cd /root/lab/ledger && docker build -q -t ledger:1.0 . >/dev/null\ndocker run -d --name ledger -p 8090:8090 ledger:1.0 >/dev/null",
      },
      tasks: [
        {
          title: "Reachable",
          description: "ledger answers on localhost:8090.",
          hint: "Where does the app say it listens – and what does 127.0.0.1 mean inside a container?",
          rules: [
            rule("container_running", { name: "ledger" }, "ledger is running"),
            rule("http_ok", { url: "http://localhost:8090", contains: "ledger ok" }, "localhost:8090 answers with ledger ok", "The port mapping is fine – look at the address the app binds to."),
          ],
        },
        {
          title: "Isolation kept",
          description: "Still a published port, not host networking.",
          rules: [
            rule("container_port", { name: "ledger", containerPort: 8090, hostPort: 8090 }, "Port 8090 is published to 8090"),
            rule("command_succeeds", { command: "[ \"$(docker inspect -f '{{.HostConfig.NetworkMode}}' ledger)\" != host ]" }, "ledger does not use host networking"),
          ],
        },
      ],
      skills: ["port-publishing", "networking", "troubleshooting"],
    },
  }),
  scenario({
    context: "To keep notes across redeploys, a teammate added a bind mount to the notes service. Since that change the container restarts every few seconds.",
    problem: "notes is stuck in a restart loop after a bind mount was added. Keep the data on the host in /root/lab/notes/data, but get the service running again.",
    resources: ["docker ps -a", "docker logs notes", "docker inspect -f '{{json .Mounts}}' notes", "/root/lab/notes"],
    solutionMd: `
1. \`docker ps -a\` → \`Restarting (1)\`. \`docker logs notes\` → *Error: Cannot find module '/app/server.js'*.
2. \`docker inspect -f '{{json .Mounts}}' notes\` → the host directory is mounted on **/app** – the image's working directory.
3. A bind mount **replaces** whatever the image has at the target path, so the application code disappeared behind the data directory.
4. Mount only the data path the app reads (\`/app/data\`):
   \`docker rm -f notes && docker run -d --name notes --restart unless-stopped -p 8095:8095 -v /root/lab/notes/data:/app/data notes:2.1\`

**Takeaway:** mount data **into a subdirectory** the app owns, never over the code. Named volumes copy image content on first use; bind mounts never do – the host side always wins.
`,
    timeLimitMinutes: 15,
    lab: {
      slug: "scenario-bind-mount-shadow",
      title: "The mount that ate the app",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 15,
      objective: "Run notes with its data on the host and its code intact.",
      conceptMd: "A bind mount hides everything the image has at the target path.",
      instructionsMd: "Container **notes** (image `notes:2.1`) must run with restart policy **unless-stopped**, serve the notes stored in **/root/lab/notes/data** on **localhost:8095**, and keep that data on the host.",
      environment: {
        files: {
          "notes/server.js": `const http = require("http");
const fs = require("fs");
const file = "/app/data/notes.txt";
http
  .createServer((req, res) => {
    fs.readFile(file, "utf8", (err, text) => {
      if (err) {
        res.writeHead(500);
        return res.end("cannot read " + file + "\\n");
      }
      res.end("notes:\\n" + text);
    });
  })
  .listen(8095, () => console.log("notes on :8095"));
`,
          "notes/Dockerfile": "FROM node:20-alpine\nWORKDIR /app\nCOPY server.js .\nUSER node\nCMD [\"node\", \"server.js\"]\n",
          "notes/data/notes.txt": "- rotate the API keys on Friday\n- renew the TLS certificate before the 14th\n",
        },
        setup: "cd /root/lab/notes && docker build -q -t notes:2.1 . >/dev/null\ndocker run -d --name notes --restart unless-stopped -p 8095:8095 -v /root/lab/notes/data:/app notes:2.1 >/dev/null",
      },
      tasks: [
        {
          title: "Running",
          description: "notes is stable and serves the stored notes.",
          hint: "Compare the mount target with the image's WORKDIR.",
          rules: [
            rule("container_running", { name: "notes" }, "notes is running"),
            rule("http_ok", { url: "http://localhost:8095", contains: "rotate the API keys" }, "localhost:8095 serves the notes from the host directory"),
          ],
        },
        {
          title: "Data on the host",
          description: "Same data directory, same restart policy.",
          rules: [
            rule("container_mount", { name: "notes", type: "bind", source: "/root/lab/notes/data", destination: "/app/data" }, "/root/lab/notes/data is mounted at /app/data", "Mount the data directory where the app reads it – not over the code."),
            rule("container_restart_policy", { name: "notes", policy: "unless-stopped" }, "Restart policy is unless-stopped"),
          ],
        },
      ],
      skills: ["storage", "troubleshooting"],
    },
  }),
  scenario({
    context: "The disk alarm on a small edge host fired at 03:00. `docker logs telemetry` takes ages to print, and nobody remembers configuring log rotation.",
    problem: "telemetry has written tens of megabytes of logs with no limit. Cap its logs at 10 MB per file and at most 3 files, reclaim the space, and keep the service running unchanged.",
    resources: ["docker inspect -f '{{.LogPath}}' telemetry", "docker inspect -f '{{json .HostConfig.LogConfig}}' telemetry", "du -sh /var/lib/docker/containers/*", "/etc/docker/daemon.json"],
    solutionMd: `
1. \`du -sh /var/lib/docker/containers/*\` → one directory is huge; \`docker inspect -f '{{.LogPath}}' telemetry\` points into it.
2. \`docker inspect -f '{{json .HostConfig.LogConfig}}' telemetry\` → \`{"Type":"json-file","Config":{}}\` – **no rotation**, the file grows forever.
3. Logging options are fixed at container creation, so recreate it with limits (same image and command):
   ~~~bash
   cmd=$(docker inspect -f '{{index .Config.Cmd 2}}' telemetry)
   docker rm -f telemetry        # also deletes the oversized log file
   docker run -d --name telemetry --log-opt max-size=10m --log-opt max-file=3 alpine:3.20 sh -c "$cmd"
   ~~~
   (\`--log-driver local\` with the same options is an even more compact choice.)
4. Prevent it for every future container: set defaults in \`/etc/docker/daemon.json\` –
   \`{"log-driver":"json-file","log-opts":{"max-size":"10m","max-file":"3"}}\` – and restart the engine. Defaults apply only to containers created afterwards.

**Takeaway:** never truncate a live json log file by hand (\`> file\`) – Docker keeps it open and \`docker logs\` can break. Rotate with log options; ship logs centrally for retention.
`,
    timeLimitMinutes: 15,
    lab: {
      slug: "scenario-log-flood",
      title: "Logs ate the disk",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 15,
      objective: "Bound telemetry's log usage and reclaim the space.",
      conceptMd: "Without rotation options, the json-file driver keeps every line a container ever printed.",
      instructionsMd: "Container **telemetry** must keep running with image `alpine:3.20` and its current command. Its logs must rotate at **10 MB or less per file** with **at most 3 files**, and its log storage must end up well under 35 MB.",
      environment: {
        setup: `docker run -d --name telemetry alpine:3.20 sh -c 'yes "DEBUG telemetry sample sensor=edge-07 temp=21.4 humidity=40 battery=97 firmware=4.2.1 status=nominal" | head -n 450000; while true; do echo "$(date -Iseconds) INFO heartbeat"; sleep 1; done' >/dev/null
for i in $(seq 1 30); do docker logs --tail 1 telemetry 2>/dev/null | grep -q heartbeat && break; sleep 1; done`,
      },
      tasks: [
        {
          title: "Rotation",
          description: "max-size ≤ 10 MB, max-file between 1 and 3.",
          hint: "Logging options are set when a container is created.",
          rules: [
            rule(
              "command_succeeds",
              {
                command:
                  "docker inspect -f '{{.HostConfig.LogConfig.Type}} {{index .HostConfig.LogConfig.Config \"max-size\"}} {{index .HostConfig.LogConfig.Config \"max-file\"}}' telemetry | awk '{t=$1; s=$2; f=$3+0; n=s+0; u=tolower(substr(s,length(s))); b=(u==\"k\")?n*1024:(u==\"m\")?n*1048576:(u==\"g\")?n*1073741824:n; exit !((t==\"json-file\"||t==\"local\") && b>0 && b<=10485760 && f>=1 && f<=3)}'",
              },
              "telemetry rotates its logs (max-size ≤ 10m, max-file ≤ 3)",
              "docker inspect -f '{{json .HostConfig.LogConfig}}' telemetry shows the current options.",
            ),
          ],
        },
        {
          title: "Space reclaimed",
          description: "Log storage is bounded; service unchanged.",
          rules: [
            rule("command_succeeds", { command: "[ \"$(du -sk /var/lib/docker/containers/$(docker inspect -f '{{.Id}}' telemetry) | cut -f1)\" -lt 35840 ]" }, "telemetry's container directory uses less than 35 MB"),
            rule("container_running", { name: "telemetry" }, "telemetry is running"),
            rule("container_image", { name: "telemetry", image: "alpine:3.20" }, "telemetry still runs alpine:3.20"),
            rule("command_succeeds", { command: "docker inspect -f '{{join .Config.Cmd \" \"}}' telemetry | grep -q 'INFO heartbeat'" }, "telemetry still runs its heartbeat command"),
          ],
        },
      ],
      skills: ["logging", "operations", "troubleshooting"],
    },
  }),
  scenario({
    context: "Release 2.4 of the marketing site was tagged an hour ago, but the CI image build fails and production still shows the stock nginx page.",
    problem: "The multi-stage build in /root/lab/site fails. Fix the build (keep it multi-stage), produce site:2.4 and replace the running site container with it.",
    resources: ["/root/lab/site/Dockerfile", "/root/lab/site/.dockerignore", "docker build --progress=plain"],
    solutionMd: `
The build fails three times in a row – each error hides the next:

1. \`COPY --from=builder\` → *pull access denied for builder*. The stage is named **build** (\`FROM alpine:3.20 AS build\`); an unknown name is treated as an **image** to pull.
2. \`RUN sh build.sh\` → *can't open 'VERSION'*. \`.dockerignore\` is an allowlist (\`*\` then \`!…\`) and **VERSION** isn't on it, so it never reaches the build context. Add \`!VERSION\`.
3. \`COPY --from=build /src/public …\` → *not found*. build.sh writes to **dist/**. Copy \`/src/dist\`.

~~~dockerfile
FROM alpine:3.20 AS build
WORKDIR /src
COPY . .
RUN sh build.sh

FROM nginx:1.27-alpine
COPY --from=build /src/dist /usr/share/nginx/html
~~~
Then \`docker build -t site:2.4 . && docker rm -f site && docker run -d --name site -p 8097:80 site:2.4\`.

**Takeaway:** read build errors from the top, fix one at a time, and use \`--progress=plain\` to see every step's output. Allowlist-style .dockerignore files are great for small contexts – remember to list new inputs.
`,
    timeLimitMinutes: 20,
    lab: {
      slug: "scenario-broken-release-build",
      title: "The release that won't build",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 20,
      objective: "Ship release 2.4 of the site.",
      conceptMd: "Multi-stage builds reference stages by name; the build context is whatever .dockerignore lets through.",
      instructionsMd: "Fix the build in **/root/lab/site** so it stays **multi-stage** with an nginx final stage. Build **site:2.4** and run it as container **site** on **localhost:8097** (replace the current container).",
      environment: {
        files: {
          "site/Dockerfile": "FROM alpine:3.20 AS build\nWORKDIR /src\nCOPY . .\nRUN sh build.sh\n\nFROM nginx:1.27-alpine\nCOPY --from=builder /src/public /usr/share/nginx/html\n",
          "site/.dockerignore": "# Only send what the build needs\n*\n!build.sh\n!index.html.tpl\n",
          "site/build.sh": "set -e\nversion=$(cat VERSION)\nmkdir -p dist\nsed \"s/{{VERSION}}/$version/g\" index.html.tpl > dist/index.html\necho \"built release $version\"\n",
          "site/index.html.tpl": "<!doctype html>\n<html><head><title>Acme</title></head>\n<body><h1>Acme</h1><p>Release {{VERSION}}</p></body></html>\n",
          "site/VERSION": "2.4\n",
        },
        setup: "docker run -d --name site -p 8097:80 nginx:1.27-alpine >/dev/null",
      },
      tasks: [
        {
          title: "Build fixed",
          description: "site:2.4 builds from a multi-stage Dockerfile.",
          hint: "Fix one error at a time – the next one only appears after the previous is gone.",
          rules: [
            rule("image_exists", { ref: "site:2.4" }, "Image site:2.4 exists"),
            rule("file_contains", { path: "/root/lab/site/Dockerfile", pattern: "COPY --from=" }, "The Dockerfile still copies from a build stage"),
            rule("file_contains", { path: "/root/lab/site/Dockerfile", pattern: "^FROM nginx", flags: "m" }, "The final stage is based on nginx"),
            rule("image_size_max", { ref: "site:2.4", bytes: 120 * MB }, "site:2.4 is under 120 MB (no build tooling in the final image)"),
          ],
        },
        {
          title: "Release live",
          description: "The site container serves release 2.4.",
          rules: [
            rule("container_image", { name: "site", image: "site:2.4" }, "Container site runs site:2.4"),
            rule("http_ok", { url: "http://localhost:8097", contains: "Release 2.4" }, "localhost:8097 shows Release 2.4"),
          ],
        },
      ],
      skills: ["dockerfile", "images", "troubleshooting"],
    },
  }),
];
