import { rule, type ModuleSpec } from "../types";
import { notesApiFiles } from "./starter-files";

export const level6: ModuleSpec = {
  slug: "docker-compose",
  title: "Docker Compose",
  summary: "Describe multi-container applications declaratively: services, networks, volumes, dependencies, profiles and scaling.",
  stage: "INTERMEDIATE",
  levelNumber: 6,
  topics: [
    "Compose fundamentals", "Compose YAML", "Services", "Networks", "Volumes", "Environment configuration",
    "Dependencies", "Health checks", "Profiles", "Scaling services", "Compose troubleshooting",
  ],
  lessons: [
    {
      slug: "compose-fundamentals",
      title: "Compose fundamentals",
      estimatedMinutes: 8,
      contentMd: `
Compose turns a set of \`docker run\` commands into one versioned file, \`compose.yaml\`:

~~~yaml
services:
  api:
    build: ./api                 # or image: ghcr.io/acme/api:1.2
    ports: ["3000:3000"]
    environment:
      MONGO_URL: mongodb://mongo:27017/notes
    depends_on:
      mongo:
        condition: service_healthy
  mongo:
    image: mongo:7
    volumes: [mongo-data:/data/db]
    healthcheck:
      test: ["CMD", "mongosh", "--quiet", "--eval", "db.adminCommand('ping')"]
      interval: 5s
volumes:
  mongo-data:
~~~

~~~bash
docker compose up -d --build     # create/update everything
docker compose ps                # state of this project's services
docker compose logs -f api
docker compose down              # remove containers + network (add -v for volumes)
~~~

- The **project name** (directory name or \`-p\`) prefixes every resource: \`notes-api-1\`, \`notes_default\`, \`notes_mongo-data\`.
- Compose creates a default network for the project; services reach each other **by service name**.
- \`up\` is idempotent: it only recreates services whose configuration changed.
`,
    },
    {
      slug: "compose-advanced",
      title: "Environment, dependencies, profiles and scaling",
      estimatedMinutes: 7,
      contentMd: `
- **Environment**: \`environment:\`, \`env_file:\`, and \`\${VAR:-default}\` interpolation from a \`.env\` file next to compose.yaml.
- **Dependencies**: \`depends_on\` only orders startup; add \`condition: service_healthy\` to wait for a health check.
- **Profiles**: services with \`profiles: [debug]\` start only with \`docker compose --profile debug up\`.
- **Scaling**: \`docker compose up -d --scale worker=3\`. Scaled services must not publish a fixed host port.
- **Troubleshooting**: \`docker compose config\` prints the fully resolved file – the fastest way to spot indentation and interpolation mistakes.
`,
    },
  ],
  labs: [
    {
      slug: "compose-node-mongo",
      title: "Deploy a Node.js and MongoDB application",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 25,
      objective: "Write a Compose file for a two-service application with persistence and a health-gated dependency.",
      conceptMd: "Compose wires services together by name on a shared project network.",
      instructionsMd: `
\`/root/lab/notes\` contains a Node.js API (with its Dockerfile) that stores notes in MongoDB using \`MONGO_URL\`.

Write \`/root/lab/notes/compose.yaml\` so that:
- service **api** is built from \`.\`, published on **3000**, with \`MONGO_URL=mongodb://mongo:27017/notes\`;
- service **mongo** uses \`mongo:7\` with a named volume **mongo-data** at \`/data/db\` and a health check;
- api waits for mongo to be **healthy**.

Start it with project name **notes** (\`docker compose -p notes up -d --build\`) and test: \`curl localhost:3000/health\`.
`,
      environment: { files: notesApiFiles("notes") },
      tasks: [
        {
          title: "Stack running",
          description: "Both services run in project notes.",
          rules: [
            rule("compose_service_running", { project: "notes", service: "api" }, "notes/api is running"),
            rule("compose_service_running", { project: "notes", service: "mongo" }, "notes/mongo is running"),
            rule("volume_exists", { name: "notes_mongo-data" }, "Named volume notes_mongo-data exists"),
          ],
        },
        {
          title: "Working application",
          description: "The API reports a connected database.",
          rules: [rule("http_ok", { url: "http://localhost:3000/health", contains: "\"db\":\"up\"" }, "/health reports db up", "Check MONGO_URL uses the service name and that the api waits for mongo.")],
        },
      ],
      skills: ["compose", "databases"],
    },
    {
      slug: "compose-wordpress-mysql",
      title: "Deploy WordPress and MySQL",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 20,
      objective: "Deploy a classic two-tier application from public images with persistent storage.",
      conceptMd: "Many applications are configured purely through environment variables and volumes.",
      instructionsMd: `
In \`/root/lab/blog\`, write a \`compose.yaml\` with:
- **db**: \`mysql:8.4\`, database \`wordpress\`, user \`wp\` / password \`wp-secret\`, a root password, volume **db-data** at \`/var/lib/mysql\`, and a health check (\`mysqladmin ping -h localhost\`).
- **wordpress**: \`wordpress:6-apache\`, port **8085** → 80, pointing at \`db\` with the same credentials, waiting for db to be healthy.

Run it as project **blog**. MySQL needs ~30 s on first start.
`,
      environment: { setup: "mkdir -p /root/lab/blog" },
      tasks: [
        {
          title: "Services",
          description: "db and wordpress run in project blog.",
          rules: [
            rule("compose_service_running", { project: "blog", service: "db" }, "blog/db is running"),
            rule("compose_service_running", { project: "blog", service: "wordpress" }, "blog/wordpress is running"),
            rule("volume_exists", { name: "blog_db-data" }, "blog_db-data volume exists"),
          ],
        },
        { title: "Installer reachable", description: "WordPress answers on 8085.", rules: [rule("http_ok", { url: "http://localhost:8085", status: [200, 302] }, "WordPress responds on port 8085", "A 500 or 'Error establishing a database connection' means the credentials or host don't match.")] },
      ],
      skills: ["compose"],
    },
    {
      slug: "compose-scale-profiles",
      title: "Scale services and use profiles",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 15,
      objective: "Run several replicas of a service and keep optional tooling out of the default stack.",
      conceptMd: "Scaling creates numbered containers; profiles gate optional services.",
      instructionsMd: `
\`/root/lab/queue/compose.yaml\` defines **redis**, **worker** and an **inspector** tool.

1. Add \`profiles: [debug]\` to **inspector** so it does not start by default.
2. Start the project as **queue** with **3** worker replicas.
3. Make sure inspector is **not** running.
`,
      environment: {
        files: {
          "queue/compose.yaml": `services:
  redis:
    image: redis:7-alpine
  worker:
    image: alpine:3.20
    command: sh -c "while true; do echo processing; sleep 10; done"
    depends_on: [redis]
  inspector:
    image: redis:7-alpine
    command: sh -c "redis-cli -h redis monitor"
    depends_on: [redis]
`,
        },
      },
      tasks: [
        { title: "Scale workers", description: "3 worker containers run.", rules: [rule("compose_service_count", { project: "queue", service: "worker", count: 3 }, "queue/worker has 3 running replicas", "docker compose -p queue up -d --scale worker=3")] },
        {
          title: "Profile-gated tool",
          description: "inspector is opt-in.",
          rules: [
            rule("file_contains", { path: "/root/lab/queue/compose.yaml", pattern: "profiles:\\s*\\[?\\s*-?\\s*\"?debug" }, "inspector has the debug profile"),
            rule("compose_service_count", { project: "queue", service: "inspector", count: 0 }, "inspector is not running"),
          ],
        },
      ],
      skills: ["compose", "scaling"],
    },
  ],
};
