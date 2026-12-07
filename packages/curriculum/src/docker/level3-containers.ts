import { rule, type ModuleSpec } from "../types";

export const level3: ModuleSpec = {
  slug: "docker-containers",
  title: "Docker Containers in Depth",
  summary: "Processes, isolation, configuration, resource limits, restart policies and health checks.",
  stage: "INTERMEDIATE",
  levelNumber: 3,
  topics: [
    "Container lifecycle", "Container processes", "Container isolation", "Environment variables",
    "Port mapping", "Container naming", "Resource constraints", "Restart policies", "Health checks",
    "Container logs", "Container inspection", "Container troubleshooting",
  ],
  lessons: [
    {
      slug: "processes-isolation",
      title: "Processes and isolation",
      estimatedMinutes: 7,
      contentMd: `
## A container is a process
Run \`docker run -d --name s alpine sleep 1000\` and then \`ps aux | grep sleep\` in the lab shell: the process is visible from the host. Inside the container (\`docker exec s ps\`) it is PID 1 and alone.

## Kernel features doing the work
- **Namespaces** – what a process can *see*: \`pid\`, \`net\`, \`mnt\`, \`uts\` (hostname), \`ipc\`, \`user\`.
- **cgroups** – what a process can *use*: CPU, memory, PIDs, I/O.
- **Capabilities, seccomp, AppArmor/SELinux** – what a process can *do* (Level 7).

## PID 1 matters
PID 1 receives \`docker stop\`'s SIGTERM. Shell-form \`CMD npm start\` makes \`/bin/sh\` PID 1, which may not forward signals, so the container waits 10 s and is SIGKILLed. Use exec form, or \`--init\` to add a tiny init process.
`,
    },
    {
      slug: "configuration",
      title: "Configuration: env vars, ports and names",
      estimatedMinutes: 6,
      contentMd: `
~~~bash
docker run -d --name api \\
  -e APP_ENV=staging -e LOG_LEVEL=debug \\   # or --env-file .env
  -p 8080:80 \\                              # host 8080 → container 80
  -p 127.0.0.1:9090:9090 \\                  # bind to loopback only
  nginx:alpine
docker port api
docker inspect -f '{{json .Config.Env}}' api
~~~

- Configuration belongs in the environment, not the image (twelve-factor).
- Env vars are visible to anyone who can \`docker inspect\` – use secrets for passwords (Level 7/8).
- Names must be unique per engine; containers on user-defined networks can reach each other **by name**.
`,
    },
    {
      slug: "resources-restart-health",
      title: "Resource limits, restart policies and health checks",
      estimatedMinutes: 8,
      contentMd: `
## Resource limits
~~~bash
docker run -d --memory 256m --cpus 0.5 --pids-limit 200 …
docker stats --no-stream
~~~
Exceeding the memory limit gets the process OOM-killed (\`docker inspect -f '{{.State.OOMKilled}}'\`). CPU limits throttle rather than kill.

## Restart policies
| Policy | Behaviour |
|---|---|
| \`no\` | default – never restart |
| \`on-failure[:N]\` | restart on non-zero exit, optionally N times |
| \`always\` | always restart, also after daemon restart |
| \`unless-stopped\` | like always, unless you stopped it manually |

## Health checks
A health check is a command Docker runs periodically inside the container. Exit 0 = healthy.
~~~bash
docker run -d --name web \\
  --health-cmd "wget -qO- http://localhost/ || exit 1" \\
  --health-interval 5s --health-retries 3 nginx:alpine
docker inspect -f '{{json .State.Health}}' web
~~~
Docker itself does not restart unhealthy containers – orchestrators (Swarm, Compose \`depends_on: condition: service_healthy\`) act on the status.
`,
    },
  ],
  labs: [
    {
      slug: "env-and-ports",
      title: "Configure environment variables and port mapping",
      difficulty: "EASY",
      stage: "INTERMEDIATE",
      estimatedMinutes: 10,
      objective: "Configure a container entirely from the outside.",
      conceptMd: "The same image runs in every environment; env vars and port mappings adapt it.",
      instructionsMd: `
Run \`nginx:alpine\` as **env-demo** with:
- \`APP_ENV=staging\`
- \`APP_VERSION=2.1\`
- container port 80 published on host port **8082**.

Then confirm with \`docker exec env-demo env\` and \`curl localhost:8082\`.
`,
      tasks: [
        {
          title: "Environment variables",
          description: "Both variables are set.",
          rules: [
            rule("container_env", { name: "env-demo", key: "APP_ENV", value: "staging" }, "APP_ENV=staging"),
            rule("container_env", { name: "env-demo", key: "APP_VERSION", value: "2.1" }, "APP_VERSION=2.1"),
          ],
        },
        {
          title: "Port mapping",
          description: "8082 → 80 and serving.",
          rules: [
            rule("container_port", { name: "env-demo", containerPort: 80, hostPort: 8082 }, "8082 maps to 80"),
            rule("http_ok", { url: "http://localhost:8082" }, "http://localhost:8082 answers"),
          ],
        },
      ],
      skills: ["containers", "configuration"],
    },
    {
      slug: "resource-limits",
      title: "Set memory and CPU limits",
      difficulty: "EASY",
      stage: "INTERMEDIATE",
      estimatedMinutes: 10,
      objective: "Constrain a container's memory and CPU, and observe an OOM kill.",
      conceptMd: "cgroups enforce limits. Memory overuse kills the process; CPU overuse is throttled.",
      instructionsMd: `
1. Run \`alpine:3.20\` as **limited** (\`sleep infinity\`) with a **256 MB** memory limit and **0.5** CPUs. Check it with \`docker stats --no-stream\`.
2. Run a container named **hog** with a 32 MB limit and no extra swap (\`--memory 32m --memory-swap 32m\`) whose command allocates more than that, for example \`sh -c 'dd if=/dev/zero bs=1M count=64 | tail'\` (tail buffers everything in memory). Confirm the kill with \`docker inspect -f '{{.State.OOMKilled}}' hog\`.
`,
      tasks: [
        {
          title: "Limit a container",
          description: "limited: 256 MB, 0.5 CPU, running.",
          rules: [
            rule("container_running", { name: "limited" }, "limited is running"),
            rule("container_memory_limit", { name: "limited", bytes: 268435456 }, "Memory limit is 256 MB", "--memory 256m"),
            rule("container_cpu_limit", { name: "limited", cpus: 0.5 }, "CPU limit is 0.5", "--cpus 0.5"),
          ],
        },
        { title: "Observe an OOM kill", description: "hog was OOM-killed.", rules: [rule("command_succeeds", { command: "[ \"$(docker inspect -f '{{.State.OOMKilled}}' hog)\" = true ]" }, "hog was killed for exceeding its memory limit", "Give hog --memory 32m and a command that uses more.")] },
      ],
      skills: ["resource-management", "containers"],
    },
    {
      slug: "restart-policies",
      title: "Configure restart policies",
      difficulty: "EASY",
      stage: "INTERMEDIATE",
      estimatedMinutes: 10,
      objective: "Make a crashing service come back automatically.",
      conceptMd: "The daemon watches the main process and restarts it according to the policy, increasing the delay between attempts.",
      instructionsMd: `
Run \`alpine:3.20\` as **resilient** with the \`unless-stopped\` policy and the command \`sh -c "echo starting; sleep 5; exit 1"\` – it crashes every 5 seconds.

Wait ~20 seconds and watch \`docker ps\` and \`docker inspect -f '{{.RestartCount}}' resilient\`.
`,
      tasks: [
        {
          title: "Self-healing container",
          description: "resilient uses unless-stopped and has restarted at least twice.",
          rules: [
            rule("container_restart_policy", { name: "resilient", policy: "unless-stopped" }, "Restart policy is unless-stopped"),
            rule("container_restart_count_min", { name: "resilient", count: 2 }, "Docker has restarted it at least twice", "Give it a few more seconds, then validate again."),
          ],
        },
      ],
      skills: ["containers", "reliability"],
    },
    {
      slug: "health-checks",
      title: "Implement health checks",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 12,
      objective: "Let Docker report whether the application inside a container actually works.",
      conceptMd: "A running process is not necessarily a working service. Health checks test the service itself.",
      instructionsMd: `
Run \`nginx:alpine\` as **healthy-web** with a health check that fetches \`http://localhost/\` every 5 seconds. \`docker ps\` should show \`(healthy)\` after a few seconds.
`,
      tasks: [{ title: "Healthy container", description: "healthy-web reports healthy.", rules: [rule("container_health", { name: "healthy-web", status: "healthy" }, "healthy-web is healthy", "Use --health-cmd with wget -qO- (curl is not in nginx:alpine) and a short --health-interval.")] }],
      skills: ["reliability", "containers"],
    },
    {
      slug: "debug-unhealthy",
      title: "Debug an unhealthy container",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 15,
      objective: "Use health check output to diagnose and fix a misconfiguration.",
      conceptMd: "`docker inspect` keeps the last health check results including their output – read them before guessing.",
      instructionsMd: `
The **checkout** container is running but reported as unhealthy. Find out why (\`docker inspect -f '{{json .State.Health}}' checkout | jq\`), then replace it with a container of the same name that is **healthy** and still publishes host port **8083** → 80.
`,
      environment: {
        setup: `docker run -d --name checkout -p 8083:80 --health-cmd "wget -qO- http://localhost:8080/ || exit 1" --health-interval 3s --health-retries 2 nginx:alpine`,
      },
      tasks: [
        {
          title: "Healthy checkout",
          description: "checkout is healthy and serves on 8083.",
          rules: [
            rule("container_health", { name: "checkout", status: "healthy" }, "checkout is healthy"),
            rule("container_port", { name: "checkout", containerPort: 80, hostPort: 8083 }, "8083 still maps to 80"),
          ],
        },
      ],
      skills: ["troubleshooting", "reliability"],
    },
  ],
};
