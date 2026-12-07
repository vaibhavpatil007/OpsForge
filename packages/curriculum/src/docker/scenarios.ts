import { rule, type ScenarioSpec } from "../types";
import { tcpHealthApiFiles } from "./starter-files";

const MB = 1024 * 1024;

/**
 * Scenario Lab: each scenario starts from a deliberately broken environment
 * created by `environment.setup`. Learners investigate with the real terminal;
 * validation checks the repaired state. Solutions are only revealed on request
 * after an attempt (enforced by the API).
 */
export const scenarios: ScenarioSpec[] = [
  {
    context: "You are on call for an online store. A deploy of the storefront's Nginx container went out ten minutes ago and the site is down.",
    problem: "The storefront container exits immediately after starting. Investigate the logs, identify the issue, fix it and get the service running on port 8080.",
    resources: ["/root/lab/storefront/nginx.conf – the config mounted into the container", "docker logs, docker inspect, docker ps -a"],
    solutionMd: `
1. \`docker ps -a\` shows **storefront** as *Exited (1)*.
2. \`docker logs storefront\` → \`nginx: [emerg] invalid number of arguments in "root" directive\` – a missing semicolon in \`nginx.conf\`, so the next line was parsed as part of the directive.
3. Fix the semicolon, then \`docker start storefront\` (the config is bind-mounted, so no rebuild or recreation is needed).
4. Verify with \`curl localhost:8080\`.

**Takeaway:** an exiting container is almost always explained by its last log lines. Validate configs before deploying (\`nginx -t\`).
`,
    timeLimitMinutes: 20,
    lab: {
      slug: "scenario-container-not-starting",
      title: "Container not starting",
      kind: "SCENARIO",
      difficulty: "EASY",
      stage: "BEGINNER",
      estimatedMinutes: 15,
      objective: "Restore the storefront service.",
      conceptMd: "Logs and exit codes explain why a container's main process stopped.",
      instructionsMd: "The **storefront** container must be running and serving the store page on port **8080**. Do not change the image or the port.",
      environment: {
        files: {
          "storefront/html/index.html": "<h1>Storefront</h1><p>Welcome to the shop.</p>\n",
          "storefront/nginx.conf": "server {\n    listen 80;\n    server_name _;\n    root /usr/share/nginx/html\n    index index.html;\n}\n",
        },
        setup: "docker run -d --name storefront -p 8080:80 -v /root/lab/storefront/nginx.conf:/etc/nginx/conf.d/default.conf:ro -v /root/lab/storefront/html:/usr/share/nginx/html:ro nginx:alpine >/dev/null\nsleep 2",
      },
      tasks: [
        { title: "Diagnose", description: "Find out why storefront exits.", hint: "Exit code and last log lines.", rules: [rule("container_running", { name: "storefront" }, "storefront is running")] },
        { title: "Serve traffic", description: "The store page is served on 8080.", rules: [rule("http_ok", { url: "http://localhost:8080", contains: "Storefront" }, "localhost:8080 serves the storefront")] },
      ],
      skills: ["troubleshooting"],
    },
  },
  {
    context: "The team split the app into a frontend and a backend container. In staging, the frontend reports it cannot reach the backend.",
    problem: "Your frontend container cannot communicate with the backend container. Investigate the network configuration and restore connectivity – without recreating either container.",
    resources: ["docker network ls / inspect", "docker exec frontend wget -qO- http://backend"],
    solutionMd: `
1. \`docker inspect -f '{{json .NetworkSettings.Networks}}' frontend backend\` shows them on **different** networks (\`front-net\` and \`back-net\`).
2. Containers can only talk over a shared network. Attach one to the other's network: \`docker network connect back-net frontend\`.
3. \`docker exec frontend wget -qO- http://backend\` → \`backend-ok\`.

**Takeaway:** check network membership first, then DNS, then the port. \`docker network connect\` fixes it live.
`,
    timeLimitMinutes: 20,
    lab: {
      slug: "scenario-networking-failure",
      title: "Networking failure",
      kind: "SCENARIO",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 15,
      objective: "Restore frontend → backend connectivity.",
      conceptMd: "Containers communicate only across a shared network.",
      instructionsMd: "Make `http://backend` reachable from **frontend**. Keep both containers (don't remove or recreate them).",
      environment: {
        setup: `
docker network create front-net >/dev/null
docker network create back-net >/dev/null
docker run -d --name backend --network back-net nginx:alpine sh -c "echo backend-ok > /usr/share/nginx/html/index.html && exec nginx -g 'daemon off;'" >/dev/null
docker run -d --name frontend --network front-net alpine:3.20 sh -c "while true; do wget -qO- -T 2 http://backend || echo 'cannot reach backend'; sleep 5; done" >/dev/null
docker inspect -f '{{.Id}}' frontend > /etc/dockerlab/frontend.id
docker inspect -f '{{.Id}}' backend > /etc/dockerlab/backend.id
`,
      },
      tasks: [
        {
          title: "Restore connectivity",
          description: "frontend reaches backend by name.",
          rules: [
            rule("http_ok", { from: "frontend", url: "http://backend", contains: "backend-ok" }, "frontend gets backend-ok from http://backend"),
            rule("command_succeeds", { command: "[ \"$(docker inspect -f '{{.Id}}' frontend)\" = \"$(cat /etc/dockerlab/frontend.id)\" ] && [ \"$(docker inspect -f '{{.Id}}' backend)\" = \"$(cat /etc/dockerlab/backend.id)\" ]" }, "The original containers were kept", "Fix the network wiring of the existing containers instead of recreating them."),
          ],
        },
      ],
      skills: ["networking", "troubleshooting"],
    },
  },
  {
    context: "The inventory service uses Redis as its datastore. After every deploy, stock levels reset to zero and the warehouse team is furious.",
    problem: "Your database loses all its data whenever the container is removed. Configure persistent storage to resolve this.",
    resources: ["Redis stores data in /data when persistence is enabled (--appendonly yes)", "docker volume create, docker run -v"],
    solutionMd: `
1. \`docker inspect -f '{{json .Mounts}}' inventory-db\` → no volume; data lives in the writable layer.
2. Create a volume and recreate the container with persistence enabled:
~~~bash
docker volume create inventory-data
docker rm -f inventory-db
docker run -d --name inventory-db -v inventory-data:/data redis:7-alpine redis-server --appendonly yes
docker exec inventory-db redis-cli set sku:1001 widget
~~~
3. Prove it: remove and recreate the container with the same volume – the key survives.
`,
    timeLimitMinutes: 20,
    lab: {
      slug: "scenario-database-persistence",
      title: "Database persistence",
      kind: "SCENARIO",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 15,
      objective: "Make the inventory database durable.",
      conceptMd: "Container writable layers die with the container; volumes don't.",
      instructionsMd: "Recreate **inventory-db** (`redis:7-alpine`) so its data lives in a named volume **inventory-data** at `/data` with append-only persistence, and store the key `sku:1001` = `widget`. It must survive the container being removed and recreated.",
      environment: { setup: "docker run -d --name inventory-db redis:7-alpine >/dev/null" },
      tasks: [
        {
          title: "Durable storage",
          description: "inventory-data is mounted and AOF persistence is on.",
          rules: [
            rule("container_mount", { name: "inventory-db", type: "volume", source: "inventory-data", destination: "/data" }, "inventory-data is mounted at /data"),
            rule("command_succeeds", { command: "docker exec inventory-db redis-cli config get appendonly | grep -qx yes" }, "Append-only persistence is enabled"),
          ],
        },
        {
          title: "Data survives",
          description: "The key exists and is on disk.",
          rules: [
            rule("command_succeeds", { command: "docker exec inventory-db redis-cli get sku:1001 | grep -qx widget" }, "sku:1001 = widget"),
            rule("command_succeeds", { command: "docker run --rm -v inventory-data:/d alpine:3.20 sh -c 'grep -rqs sku:1001 /d'" }, "The key is persisted in the volume"),
          ],
        },
      ],
      skills: ["storage", "troubleshooting"],
    },
  },
  {
    context: "The catalog service image is 1.1 GB. Deploys are slow, the registry bill is growing, and security flags hundreds of packages nobody uses.",
    problem: "Your application image is over 1 GB. Optimize the Dockerfile and reduce its size below 200 MB without breaking application functionality.",
    resources: ["/root/lab/catalog – app source and the current Dockerfile", "docker history, docker image ls"],
    solutionMd: `
The original Dockerfile uses the full \`node:20\` image (Debian + build toolchain) and installs extra packages.

~~~dockerfile
FROM node:20-alpine
WORKDIR /app
COPY server.js ./
USER node
EXPOSE 3001
CMD ["node", "server.js"]
~~~
Plus a \`.dockerignore\`. Result: ~135 MB. The app has no native dependencies, so Alpine is safe; for apps that do, use a multi-stage build that compiles in a full image and copies the result into a slim one.
`,
    timeLimitMinutes: 30,
    lab: {
      slug: "scenario-image-optimization",
      title: "Docker image optimization",
      kind: "SCENARIO",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 25,
      objective: "Ship the catalog service in a much smaller image.",
      conceptMd: "Base image choice dominates image size.",
      instructionsMd: "Build **catalog:slim** under **200 MB** and run it as **catalog** on port **3001** → 3001. The service must still answer on `http://localhost:3001/`.",
      environment: {
        files: {
          ...tcpHealthApiFiles("catalog", "catalog", 3001),
          "catalog/Dockerfile": "FROM node:20\nRUN apt-get update && apt-get install -y build-essential python3 git curl vim\nWORKDIR /app\nCOPY . .\nEXPOSE 3001\nCMD [\"node\", \"server.js\"]\n",
          "catalog/fixtures/README.txt": "Large test fixtures live here in the real project.\n",
        },
      },
      tasks: [
        { title: "Smaller image", description: "catalog:slim < 200 MB.", rules: [rule("image_size_max", { ref: "catalog:slim", bytes: 200 * MB }, "catalog:slim is under 200 MB", "Look at the base image and what's installed on top of it.")] },
        {
          title: "Still works",
          description: "catalog runs catalog:slim and still answers.",
          rules: [
            rule("container_image", { name: "catalog", image: "catalog:slim" }, "catalog runs catalog:slim"),
            rule("http_ok", { url: "http://localhost:3001/", contains: "catalog ok" }, "catalog answers on 3001"),
          ],
        },
      ],
      skills: ["image-optimization", "dockerfile"],
    },
  },
  {
    context: "The orders service runs as a Compose project. After a refactor of the compose file, the API's health check reports the database as down and orders are failing.",
    problem: "Your Compose deployment contains multiple services, but the API cannot connect to the database. Identify and fix the configuration issue.",
    resources: ["/root/lab/orders/compose.yaml", "docker compose -p orders logs api", "docker compose config"],
    solutionMd: `
Three bugs were introduced:
1. \`DB_HOST: database\` – but the service is called **cache**.
2. \`DB_PORT: "6380"\` – Redis listens on **6379** inside the network (published ports don't matter between containers).
3. **api** is on network \`public\` only while **cache** is on \`private\` only – they share no network.

Fix: \`DB_HOST: cache\`, \`DB_PORT: "6379"\`, add \`private\` to api's networks, then \`docker compose -p orders up -d\`.
`,
    timeLimitMinutes: 30,
    lab: {
      slug: "scenario-compose-db-failure",
      title: "Production deployment failure",
      kind: "SCENARIO",
      difficulty: "HARD",
      stage: "INTERMEDIATE",
      estimatedMinutes: 25,
      objective: "Restore the orders API's database connection.",
      conceptMd: "Service names, container ports and shared networks are what matter inside a Compose project.",
      instructionsMd: "Fix `/root/lab/orders/compose.yaml` so that `http://localhost:3002/health` reports the database as **up**. Keep the project name **orders**.",
      environment: {
        files: {
          ...tcpHealthApiFiles("orders/api", "orders-api", 3002),
          "orders/compose.yaml": `services:
  api:
    build: ./api
    ports: ["3002:3002"]
    environment:
      DB_HOST: database
      DB_PORT: "6380"
    networks: [public]
    depends_on: [cache]
  cache:
    image: redis:7-alpine
    ports: ["6380:6379"]
    networks: [private]
networks:
  public:
  private:
`,
        },
        setup: "cd /root/lab/orders && docker compose -p orders up -d --build >/dev/null 2>&1",
      },
      tasks: [
        {
          title: "Healthy stack",
          description: "api reports db up.",
          rules: [
            rule("compose_service_running", { project: "orders", service: "api" }, "orders/api is running"),
            rule("compose_service_running", { project: "orders", service: "cache" }, "orders/cache is running"),
            rule("http_ok", { url: "http://localhost:3002/health", contains: "\"db\":\"up\"" }, "/health reports db up", "Read the api logs – they print exactly which host:port it tries."),
          ],
        },
      ],
      skills: ["compose", "troubleshooting", "networking"],
    },
  },
  {
    context: "A security review of the payments service found it runs as root, privileged, with extra kernel capabilities and a writable filesystem.",
    problem: "Your container is running as root and exposes unnecessary capabilities. Harden the container configuration while keeping the service available.",
    resources: ["docker inspect payments", "nginxinc/nginx-unprivileged listens on 8080 as uid 101"],
    solutionMd: `
~~~bash
docker rm -f payments
docker run -d --name payments -p 8086:8080 \\
  --user 101:101 --cap-drop ALL --security-opt no-new-privileges \\
  --read-only --tmpfs /tmp \\
  nginxinc/nginx-unprivileged:alpine
~~~
Removed: \`--privileged\`, \`--cap-add ALL\`, root user. The unprivileged Nginx image listens on 8080 so it never needs \`NET_BIND_SERVICE\`, and writes only to /tmp.
`,
    timeLimitMinutes: 30,
    lab: {
      slug: "scenario-security-hardening",
      title: "Security vulnerability",
      kind: "SCENARIO",
      difficulty: "HARD",
      stage: "ADVANCED",
      estimatedMinutes: 25,
      objective: "Harden the payments container.",
      conceptMd: "Least privilege: no root, no capabilities, no privileged mode, read-only filesystem.",
      instructionsMd: "Replace **payments** with a hardened container that still serves on host port **8086**. You may switch to `nginxinc/nginx-unprivileged:alpine` (listens on 8080).",
      environment: { setup: "docker run -d --name payments --privileged --cap-add ALL -p 8086:80 nginx:alpine >/dev/null" },
      tasks: [
        {
          title: "Least privilege",
          description: "No root, no privileged mode, no capabilities.",
          rules: [
            rule("container_privileged", { name: "payments", privileged: false }, "payments is not privileged"),
            rule("container_user", { name: "payments", nonRoot: true }, "payments does not run as root"),
            rule("container_cap_drop", { name: "payments", capability: "ALL" }, "All capabilities dropped"),
            rule("container_security_opt", { name: "payments", option: "no-new-privileges" }, "no-new-privileges set"),
            rule("container_readonly_rootfs", { name: "payments" }, "Read-only root filesystem"),
          ],
        },
        { title: "Still available", description: "payments serves on 8086.", rules: [rule("http_ok", { url: "http://localhost:8086" }, "localhost:8086 answers")] },
      ],
      skills: ["security"],
    },
  },
];
