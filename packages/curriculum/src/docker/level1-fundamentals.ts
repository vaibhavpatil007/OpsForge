import { rule, type ModuleSpec } from "../types";

export const level1: ModuleSpec = {
  slug: "docker-fundamentals",
  title: "Docker Fundamentals",
  summary: "What containers are, how Docker is put together, and your first hands-on work with the Docker CLI.",
  stage: "BEGINNER",
  levelNumber: 1,
  topics: [
    "What is Docker?", "Why Docker?", "Containers vs Virtual Machines", "Docker architecture",
    "Docker Engine", "Docker Client", "Docker Daemon", "Docker Registry", "Docker Hub",
    "Installing Docker", "Docker CLI fundamentals", "Docker version and system information",
  ],
  lessons: [
    {
      slug: "what-is-docker",
      title: "What Docker is and why it exists",
      estimatedMinutes: 6,
      contentMd: `
## The problem
An application never runs alone. It needs a runtime (Node, Python, a JVM), system libraries, configuration and other services. "Works on my machine" happens when any of those differ between laptops, CI and production.

## The idea
Docker packages an application **together with everything it needs to run** into an *image*. Running an image creates a *container*: an isolated process on a Linux kernel that sees its own filesystem, network stack and process tree.

## Containers vs virtual machines

| | Virtual machine | Container |
|---|---|---|
| Isolation boundary | Hypervisor, full guest OS | Linux kernel features (namespaces, cgroups) |
| Boot time | Tens of seconds | Milliseconds |
| Size | Gigabytes | Megabytes |
| Kernel | Own kernel per VM | Shares the host kernel |

Containers are not tiny VMs. They are ordinary Linux processes with a restricted view of the system. That is why they start fast, and also why container security is about restricting what that process can do.

## Why teams use Docker
- **Reproducible environments** – the same image runs in dev, CI and production.
- **Fast feedback** – start a database in one command, throw it away when done.
- **Standard delivery unit** – every orchestrator (Swarm, Kubernetes, ECS, Nomad) runs OCI images.

> In the next lab you will start real containers. Everything you type runs against a real Docker Engine that belongs only to your lab session.
`,
    },
    {
      slug: "docker-architecture",
      title: "Docker architecture: client, daemon, registry",
      estimatedMinutes: 7,
      contentMd: `
## The moving parts

~~~
 docker CLI  ──REST API──▶  dockerd (Docker daemon)  ──▶ containerd ──▶ runc ──▶ container process
                                   │
                                   └── pulls/pushes images ──▶ registry (Docker Hub, GHCR, ECR, your own)
~~~

- **Docker Client (\`docker\`)** – the CLI. It only sends API requests; it does no container work itself.
- **Docker Daemon (\`dockerd\`)** – the long-running service that manages images, containers, networks and volumes.
- **Docker Engine** – the daemon plus its API and the CLI, as shipped together.
- **containerd / runc** – the lower-level runtime that actually creates the isolated process. Kubernetes talks to containerd directly; Docker is one client of it.
- **Registry** – a server that stores images. **Docker Hub** is the default public registry; \`nginx\` really means \`docker.io/library/nginx:latest\`.

## Seeing it for yourself
~~~bash
docker version   # client AND server versions – two separate programs
docker info      # daemon-wide state: storage driver, cgroup driver, containers, images
~~~

If \`docker version\` shows a client section but an error for the server, the CLI is fine and the daemon is unreachable. Keeping the two apart is the first troubleshooting skill.

## Installing Docker
- **Linux**: Docker Engine packages from download.docker.com (\`docker-ce\`, \`docker-ce-cli\`, \`containerd.io\`, plugins).
- **macOS / Windows**: Docker Desktop runs the engine inside a small Linux VM.
- In DockerLab the engine is already installed in your lab environment.
`,
    },
    {
      slug: "docker-cli-basics",
      title: "Docker CLI fundamentals",
      estimatedMinutes: 6,
      contentMd: `
## Command shape
~~~
docker <object> <verb> [options]    # modern form:  docker container ls
docker <verb> [options]             # short form:   docker ps
~~~
Objects: \`container\`, \`image\`, \`network\`, \`volume\`, \`system\`, \`builder\`, \`compose\`…

## The commands you will use every day
| Command | What it does |
|---|---|
| \`docker run IMAGE\` | create **and** start a container |
| \`docker ps\` / \`docker ps -a\` | running / all containers |
| \`docker stop|start|restart NAME\` | lifecycle |
| \`docker rm NAME\` | delete a stopped container (\`-f\` to force) |
| \`docker logs NAME\` | stdout/stderr of the main process |
| \`docker exec -it NAME sh\` | run another process inside a running container |
| \`docker inspect NAME\` | full JSON description |

## Useful \`run\` flags
- \`-d\` detached (background) · \`--name\` give it a stable name · \`-p HOST:CONTAINER\` publish a port · \`--rm\` delete when it exits · \`-it\` interactive terminal.

## Container lifecycle
~~~
created ──start──▶ running ──stop──▶ exited ──rm──▶ (gone)
              ▲                 │
              └─────start───────┘
~~~
A container lives exactly as long as its **main process** (PID 1). When that process exits, the container exits.
`,
    },
  ],
  labs: [
    {
      slug: "first-container",
      title: "Run your first container",
      difficulty: "EASY",
      stage: "BEGINNER",
      estimatedMinutes: 10,
      objective: "Talk to a real Docker Engine, run containers and see that a container lives as long as its main process.",
      conceptMd: "A container is created from an image and runs one main process. `docker run` = pull (if needed) + create + start.",
      instructionsMd: `
1. Check that the client and the daemon both answer: \`docker version\` and \`docker info\`.
2. Run the classic test image: \`docker run hello-world\`. Read what it prints – it explains the steps the engine just performed.
3. Run an Alpine container named **first** whose main process prints \`hello from my first container\`.
4. List containers with \`docker ps\` and \`docker ps -a\`. Why does neither of your containers show in plain \`docker ps\`?
`,
      tasks: [
        {
          title: "Run hello-world",
          description: "Run the `hello-world` image once.",
          hint: "docker run <image>",
          expectedOutcome: "An exited container created from hello-world exists.",
          rules: [rule("container_exists", { image: "hello-world" }, "A container created from hello-world exists", "Run the hello-world image with docker run.")],
        },
        {
          title: "Name your container",
          description: "Run `alpine` as a container named `first` that echoes `hello from my first container`.",
          hint: "Anything after the image name replaces the image's default command.",
          expectedOutcome: "Container `first` exists and its logs contain the message.",
          rules: [
            rule("container_exists", { name: "first" }, "Container \"first\" exists", "Use --name first."),
            rule("container_image", { name: "first", image: "alpine" }, "\"first\" was created from alpine"),
            rule("container_log_contains", { name: "first", text: "hello from my first container" }, "\"first\" printed the message", "Pass a command after the image name, e.g. echo \"...\"."),
          ],
        },
      ],
      skills: ["docker-cli", "containers"],
    },
    {
      slug: "run-nginx",
      title: "Run an Nginx web server",
      difficulty: "EASY",
      stage: "BEGINNER",
      estimatedMinutes: 10,
      objective: "Run a long-lived service container in the background and reach it through a published port.",
      conceptMd: "Detached containers (`-d`) keep running in the background. Port publishing (`-p host:container`) forwards traffic from the host into the container's network namespace.",
      instructionsMd: `
1. Run \`nginx:alpine\` in the background as a container named **web**, publishing container port **80** on host port **8080**.
2. Verify it from the lab shell: \`curl -s localhost:8080 | head\`.
3. Look at \`docker ps\` – find the PORTS column and match it to what you configured.
`,
      tasks: [
        {
          title: "Start the web server",
          description: "Container `web`, image `nginx:alpine`, detached, port 8080 → 80.",
          hint: "docker run -d --name … -p HOST:CONTAINER image",
          rules: [
            rule("container_running", { name: "web" }, "Container \"web\" is running", "Start it detached with -d so it keeps running."),
            rule("container_image", { name: "web", image: "nginx:alpine" }, "\"web\" uses nginx:alpine"),
            rule("container_port", { name: "web", containerPort: 80, hostPort: 8080 }, "Port 8080 on the lab host maps to port 80 in \"web\"", "The order is -p <host>:<container>."),
          ],
        },
        {
          title: "Serve traffic",
          description: "The welcome page answers on http://localhost:8080.",
          rules: [rule("http_ok", { url: "http://localhost:8080", contains: "nginx" }, "http://localhost:8080 returns the Nginx welcome page")],
        },
      ],
      skills: ["containers", "port-publishing"],
    },
    {
      slug: "container-lifecycle",
      title: "Manage the container lifecycle",
      difficulty: "EASY",
      stage: "BEGINNER",
      estimatedMinutes: 12,
      objective: "List, stop, start and remove containers that already exist in your environment.",
      conceptMd: "Stopping sends SIGTERM (then SIGKILL after a grace period). A stopped container keeps its filesystem until you remove it.",
      instructionsMd: `
Your environment already contains three containers: **app-1**, **app-2** and **old-job**.

1. Use \`docker ps\` and \`docker ps -a\` to find each one's state.
2. Stop **app-1**.
3. Start **app-2** (it is currently stopped).
4. Remove **old-job** – it finished its work long ago.
`,
      environment: {
        setup: `
docker run -d --name app-1 alpine:3.20 sleep infinity
docker create --name app-2 alpine:3.20 sleep infinity
docker run --name old-job alpine:3.20 sh -c 'echo "nightly report done"'
`,
      },
      tasks: [
        { title: "Stop app-1", description: "app-1 should be stopped but not removed.", rules: [rule("container_stopped", { name: "app-1" }, "app-1 exists and is stopped", "docker stop, not docker rm.")] },
        { title: "Start app-2", description: "Bring app-2 up.", rules: [rule("container_running", { name: "app-2" }, "app-2 is running", "A created container is started with docker start.")] },
        { title: "Remove old-job", description: "Delete the finished container.", rules: [rule("container_absent", { name: "old-job" }, "old-job no longer exists")] },
      ],
      skills: ["containers", "docker-cli"],
    },
    {
      slug: "inspect-logs-exec",
      title: "Inspect, read logs and exec into containers",
      difficulty: "MEDIUM",
      stage: "BEGINNER",
      estimatedMinutes: 15,
      objective: "Gather information about a running container the way you would during an incident.",
      conceptMd: "`docker logs` shows the main process output, `docker exec` starts an extra process inside the container's namespaces, and `docker inspect` returns the full configuration and state as JSON.",
      instructionsMd: `
A container named **api** is already running in your environment.

1. Read its logs. Somewhere in them is a line \`deploy token: …\`. Save **only the token value** to \`/root/lab/token.txt\`.
2. Use \`docker exec\` to create an empty file \`/tmp/visited\` **inside** the api container.
3. Use \`docker inspect\` (try \`-f '{{.NetworkSettings.IPAddress}}'\`) to find api's IP address and save it to \`/root/lab/ip.txt\`.
`,
      environment: {
        setup: `
TOKEN=$(head -c 6 /dev/urandom | od -An -tx1 | tr -d ' \\n')
docker run -d --name api alpine:3.20 sh -c "echo 'booting api'; echo 'deploy token: $TOKEN'; echo 'listening'; sleep infinity"
`,
      },
      tasks: [
        {
          title: "Find the token in the logs",
          description: "Write the token value to /root/lab/token.txt.",
          hint: "docker logs api | grep token",
          rules: [rule("file_matches_output", { path: "/root/lab/token.txt", command: "docker logs api 2>&1 | sed -n 's/^deploy token: //p'" }, "token.txt contains the token from api's logs", "Save just the hex value, not the whole line.")],
        },
        {
          title: "Exec into the container",
          description: "Create /tmp/visited inside api.",
          rules: [rule("command_succeeds", { command: "docker exec api test -f /tmp/visited" }, "/tmp/visited exists inside api", "The file must be created inside the container, not in the lab shell.")],
        },
        {
          title: "Inspect the IP address",
          description: "Write api's IP address to /root/lab/ip.txt.",
          rules: [rule("file_matches_output", { path: "/root/lab/ip.txt", command: "docker inspect -f '{{.NetworkSettings.IPAddress}}' api" }, "ip.txt contains api's IP address")],
        },
      ],
      skills: ["troubleshooting", "containers"],
    },
  ],
};
