import type { CommandSpec } from "../types";

type P = [flag: string, description: string];
type E = [command: string, description: string];

function cmd(
  category: string,
  command: string,
  syntax: string,
  description: string,
  params: P[],
  examples: E[],
  relatedLabs: string[] = [],
  expectedOutput?: string,
): CommandSpec {
  return {
    slug: command.replace(/^docker\s+/, "").replace(/[^a-z0-9]+/gi, "-").toLowerCase(),
    category,
    command,
    syntax,
    description,
    parameters: params.map(([flag, d]) => ({ flag, description: d })),
    examples: examples.map(([c, d]) => ({ command: c, description: d })),
    expectedOutput,
    relatedLabs,
  };
}

export const commands: CommandSpec[] = [
  // System
  cmd("system", "docker version", "docker version [--format TEMPLATE]", "Show client and server (daemon) versions. An error in the Server section means the CLI cannot reach the daemon.", [["--format", "Go template, e.g. '{{.Server.Version}}'"]], [["docker version", "Both versions"], ["docker version -f '{{.Server.Version}}'", "Daemon version only"]], ["first-container"], "Client: Docker Engine - Community\n Version: 27.x\n...\nServer: Docker Engine - Community\n Engine:\n  Version: 27.x"),
  cmd("system", "docker info", "docker info [--format TEMPLATE]", "Display daemon-wide information: containers, images, storage and cgroup drivers, swarm status, registry mirrors.", [["--format", "Go template"]], [["docker info", "Full report"], ["docker info -f '{{.Swarm.LocalNodeState}}'", "Swarm state"]], ["first-container", "logging-and-daemon"]),
  cmd("system", "docker system df", "docker system df [-v]", "Show disk usage by images, containers, local volumes and build cache.", [["-v", "Per-object detail"]], [["docker system df", "Summary"]], []),
  cmd("system", "docker system prune", "docker system prune [-a] [--volumes] [-f]", "Remove stopped containers, unused networks, dangling images and build cache.", [["-a", "Also remove all unused images"], ["--volumes", "Also remove unused volumes"], ["-f", "No confirmation"]], [["docker system prune", "Safe cleanup"], ["docker system prune -a --volumes", "Aggressive cleanup – deletes data in unused volumes"]], []),
  cmd("system", "docker events", "docker events [--since T] [--until T] [--filter K=V]", "Stream real-time events from the daemon (container start/die, network connect, image pull…).", [["--since", "Start time or duration (10m)"], ["--filter", "type=container, event=die, container=NAME"]], [["docker events --since 10m --until 0s", "Last 10 minutes, then exit"], ["docker events --filter event=die", "Watch for crashing containers"]], ["logging-and-daemon"]),

  // Images
  cmd("images", "docker pull", "docker pull NAME[:TAG|@DIGEST]", "Download an image from a registry.", [["--platform", "Specific platform, e.g. linux/arm64"], ["-q", "Quiet"]], [["docker pull nginx:1.27-alpine", "Pinned tag"]], ["pull-tag-remove-images"]),
  cmd("images", "docker image ls", "docker image ls [REPOSITORY[:TAG]] [--filter K=V]", "List local images.", [["-a", "Include intermediate images"], ["--filter dangling=true", "Untagged images"], ["--format", "Go template"]], [["docker image ls", "All images"], ["docker images --format '{{.Repository}}:{{.Tag}} {{.Size}}'", "Compact list"]], ["pull-tag-remove-images"], "REPOSITORY   TAG       IMAGE ID       CREATED       SIZE\nnginx        alpine    1e5f3c5b981a   2 weeks ago   48MB"),
  cmd("images", "docker tag", "docker tag SOURCE[:TAG] TARGET[:TAG]", "Create an additional name that refers to an existing image.", [], [["docker tag app:1.0 registry.example.com/team/app:1.0", "Prepare for push"]], ["pull-tag-remove-images", "push-to-registry"]),
  cmd("images", "docker image rm", "docker image rm [-f] IMAGE [IMAGE...]", "Remove image tags; layers are deleted when no longer referenced.", [["-f", "Force removal"]], [["docker rmi busybox", "Remove an image"]], ["pull-tag-remove-images"]),
  cmd("images", "docker image history", "docker image history [--no-trunc] IMAGE", "Show the layers of an image and the instruction that created each.", [["--no-trunc", "Full commands"]], [["docker history nginx:alpine", "Layer list"]], ["build-secrets", "multistage-build"]),
  cmd("images", "docker image inspect", "docker image inspect [-f TEMPLATE] IMAGE", "Low-level image details: config, layers, labels, user, entrypoint.", [["-f", "Go template"]], [["docker image inspect -f '{{.Config.User}}' app:1.0", "Configured user"], ["docker image inspect -f '{{.Size}}' app:1.0", "Size in bytes"]], ["harden-container"]),
  cmd("images", "docker image prune", "docker image prune [-a] [-f]", "Remove dangling (or with -a, all unused) images.", [["-a", "All unused images"]], [["docker image prune -f", "Remove dangling images"]], []),

  // Build
  cmd("build", "docker build", "docker build [OPTIONS] PATH", "Build an image from a Dockerfile and a build context.", [["-t", "Name and tag"], ["-f", "Dockerfile path"], ["--target", "Build up to a stage"], ["--build-arg", "Build-time variable"], ["--secret", "id=…,src=… secret mount"], ["--no-cache", "Ignore cache"], ["--progress=plain", "Full build output"]], [["docker build -t app:1.0 .", "Build current directory"], ["docker build --target build -t app:build .", "Stop at a stage"]], ["first-dockerfile", "debug-image-build", "multistage-build"]),
  cmd("build", "docker buildx build", "docker buildx build [OPTIONS] PATH", "Build with BuildKit via buildx: multi-platform, cache import/export, push.", [["--platform", "Target platforms"], ["--load", "Load result into docker images"], ["--push", "Push to registry"], ["--cache-to / --cache-from", "Cache backends (local, registry, gha)"]], [["docker buildx build --load -t app:1.0 .", "Build and load"], ["docker buildx build --platform linux/amd64,linux/arm64 --push -t reg/app:1.0 .", "Multi-arch push"]], ["buildx-cache"]),
  cmd("build", "docker buildx create", "docker buildx create [--name N] [--driver D] [--use]", "Create a new BuildKit builder instance.", [["--driver", "docker-container, kubernetes, remote"], ["--use", "Switch to it"]], [["docker buildx create --name labbuilder --driver docker-container --use", "Isolated builder"]], ["buildx-cache"]),
  cmd("build", "docker builder prune", "docker builder prune [-a] [-f]", "Remove build cache.", [["-a", "All cache, not just dangling"]], [["docker builder prune -f", "Clear cache"]], []),

  // Containers
  cmd("containers", "docker run", "docker run [OPTIONS] IMAGE [COMMAND] [ARG...]", "Create and start a container.", [["-d", "Detached"], ["--name", "Container name"], ["-p", "Publish HOST:CONTAINER"], ["-e / --env-file", "Environment"], ["-v / --mount", "Volumes and bind mounts"], ["--network", "Attach to network"], ["--rm", "Remove on exit"], ["-it", "Interactive TTY"], ["--restart", "Restart policy"], ["--memory / --cpus", "Resource limits"], ["--user", "UID[:GID]"]], [["docker run -d --name web -p 8080:80 nginx:alpine", "Background web server"], ["docker run --rm -it alpine sh", "Throwaway shell"]], ["first-container", "run-nginx"]),
  cmd("containers", "docker ps", "docker ps [-a] [-q] [--filter K=V] [--format T]", "List containers (running by default).", [["-a", "All, including exited"], ["-q", "IDs only"], ["--filter", "status=exited, name=…, ancestor=…, network=…"]], [["docker ps -a", "Everything"], ["docker ps --format 'table {{.Names}}\\t{{.Status}}\\t{{.Ports}}'", "Custom table"]], ["container-lifecycle"], "CONTAINER ID   IMAGE          COMMAND                  STATUS         PORTS                  NAMES\n3f2a…          nginx:alpine   \"/docker-entrypoint.…\"   Up 2 minutes   0.0.0.0:8080->80/tcp   web"),
  cmd("containers", "docker stop", "docker stop [-t SECONDS] CONTAINER...", "Stop running containers (SIGTERM, then SIGKILL after the timeout).", [["-t", "Grace period in seconds"]], [["docker stop web", "Graceful stop"]], ["container-lifecycle"]),
  cmd("containers", "docker start", "docker start [-a] CONTAINER...", "Start stopped containers.", [["-a", "Attach to output"]], [["docker start app-2", "Start"]], ["container-lifecycle"]),
  cmd("containers", "docker restart", "docker restart CONTAINER...", "Stop and start containers.", [], [["docker restart web", "Restart"]], ["container-lifecycle"]),
  cmd("containers", "docker rm", "docker rm [-f] [-v] CONTAINER...", "Remove containers.", [["-f", "Force (kill if running)"], ["-v", "Remove anonymous volumes"]], [["docker rm old-job", "Remove stopped"], ["docker rm -f $(docker ps -aq)", "Remove everything – careful"]], ["container-lifecycle"]),
  cmd("containers", "docker logs", "docker logs [-f] [--tail N] [--since T] CONTAINER", "Fetch the stdout/stderr of a container's main process.", [["-f", "Follow"], ["--tail", "Last N lines"], ["--since", "Since time/duration"], ["-t", "Timestamps"]], [["docker logs --tail 50 -f api", "Follow last 50 lines"]], ["inspect-logs-exec"]),
  cmd("containers", "docker exec", "docker exec [-it] [-u USER] CONTAINER COMMAND", "Run an additional process inside a running container.", [["-it", "Interactive shell"], ["-u", "Run as user"], ["-e", "Extra env"], ["-w", "Working directory"]], [["docker exec -it web sh", "Shell inside"], ["docker exec api cat /etc/hosts", "One-off command"]], ["inspect-logs-exec"]),
  cmd("containers", "docker inspect", "docker inspect [-f TEMPLATE] NAME|ID...", "Return low-level JSON for any Docker object.", [["-f", "Go template"], ["--type", "container, image, network, volume"]], [["docker inspect -f '{{.State.Status}} {{.State.ExitCode}}' web", "State and exit code"], ["docker inspect -f '{{json .NetworkSettings.Networks}}' web | jq", "Networks"], ["docker inspect -f '{{json .State.Health}}' web | jq", "Health log"]], ["inspect-logs-exec", "debug-unhealthy"]),
  cmd("containers", "docker stats", "docker stats [--no-stream] [CONTAINER...]", "Live CPU, memory, network and block I/O usage.", [["--no-stream", "One snapshot"]], [["docker stats --no-stream", "Snapshot of all"]], ["resource-limits"]),
  cmd("containers", "docker update", "docker update [OPTIONS] CONTAINER...", "Change resource limits or restart policy of existing containers.", [["--memory", "Memory limit"], ["--cpus", "CPU limit"], ["--restart", "Restart policy"]], [["docker update --restart unless-stopped web", "Change policy in place"]], ["restart-policies"]),
  cmd("containers", "docker cp", "docker cp SRC DEST", "Copy files between a container and the local filesystem.", [], [["docker cp web:/etc/nginx/nginx.conf .", "Copy out"], ["docker cp ./site web:/usr/share/nginx/html", "Copy in"]], []),
  cmd("containers", "docker port", "docker port CONTAINER [PRIVATE_PORT]", "List port mappings.", [], [["docker port web", "All mappings"]], ["run-nginx"]),
  cmd("containers", "docker top", "docker top CONTAINER", "Show the processes running in a container (as seen from the host).", [], [["docker top web", "Processes"]], []),

  // Networks
  cmd("networks", "docker network ls", "docker network ls [--filter K=V]", "List networks.", [["--filter", "driver=bridge, name=…"]], [["docker network ls", "All networks"]], ["custom-bridge-network"]),
  cmd("networks", "docker network create", "docker network create [OPTIONS] NAME", "Create a network.", [["-d", "Driver: bridge, overlay, macvlan"], ["--subnet / --gateway", "Addressing"], ["--internal", "No external access"], ["--attachable", "Overlay usable by standalone containers"]], [["docker network create app-net", "User-defined bridge"], ["docker network create --internal --subnet 10.10.0.0/24 backend", "Isolated network"]], ["custom-bridge-network", "multi-tier-isolation"]),
  cmd("networks", "docker network inspect", "docker network inspect [-f T] NETWORK", "Show subnet, gateway, driver and connected containers.", [["-f", "Go template"]], [["docker network inspect app-net", "Full details"], ["docker network inspect -f '{{range .Containers}}{{.Name}} {{.IPv4Address}}{{\"\\n\"}}{{end}}' app-net", "Members and IPs"]], ["aliases-and-ips"]),
  cmd("networks", "docker network connect", "docker network connect [--alias A] [--ip IP] NETWORK CONTAINER", "Attach a running container to a network.", [["--alias", "Extra DNS name"], ["--ip", "Static IP"]], [["docker network connect back-net frontend", "Join second network"]], ["scenario-networking-failure"]),
  cmd("networks", "docker network disconnect", "docker network disconnect [-f] NETWORK CONTAINER", "Detach a container from a network.", [["-f", "Force"]], [["docker network disconnect bridge web", "Leave default bridge"]], ["multi-tier-isolation"]),
  cmd("networks", "docker network rm", "docker network rm NETWORK...", "Remove networks (no containers may be attached).", [], [["docker network rm app-net", "Remove"]], []),

  // Volumes
  cmd("volumes", "docker volume create", "docker volume create [-d DRIVER] [NAME]", "Create a named volume.", [["-d", "Volume driver"], ["--label", "Metadata"]], [["docker volume create app-data", "Local volume"]], ["named-volumes"]),
  cmd("volumes", "docker volume ls", "docker volume ls [--filter K=V]", "List volumes.", [["--filter", "dangling=true, label=…"]], [["docker volume ls -f dangling=true", "Unused volumes"]], ["named-volumes"]),
  cmd("volumes", "docker volume inspect", "docker volume inspect VOLUME", "Show driver, mountpoint and labels.", [], [["docker volume inspect pgdata", "Details"]], ["persist-database"]),
  cmd("volumes", "docker volume rm", "docker volume rm VOLUME...", "Remove volumes – deletes their data.", [["-f", "Force"]], [["docker volume rm app-data", "Delete volume and data"]], []),

  // Compose
  cmd("compose", "docker compose up", "docker compose [-f FILE] [-p NAME] up [-d] [--build] [--scale S=N]", "Create and start all services of a project.", [["-d", "Detached"], ["--build", "Rebuild images"], ["--scale", "Replica count"], ["-p", "Project name"], ["--profile", "Enable profile"]], [["docker compose up -d --build", "Start stack"], ["docker compose -p queue up -d --scale worker=3", "Scale a service"]], ["compose-node-mongo", "compose-scale-profiles"]),
  cmd("compose", "docker compose down", "docker compose down [-v] [--rmi all]", "Stop and remove containers and networks of a project.", [["-v", "Also remove named volumes"]], [["docker compose down", "Remove stack, keep data"]], ["compose-node-mongo"]),
  cmd("compose", "docker compose ps", "docker compose ps [-a]", "List a project's containers.", [["-a", "Include stopped"]], [["docker compose -p notes ps", "Project status"]], ["compose-node-mongo"]),
  cmd("compose", "docker compose logs", "docker compose logs [-f] [SERVICE...]", "View output from services.", [["-f", "Follow"], ["--tail", "Last N"]], [["docker compose logs -f api", "Follow one service"]], ["scenario-compose-db-failure"]),
  cmd("compose", "docker compose config", "docker compose config", "Validate and print the fully resolved compose file.", [], [["docker compose config", "Debug interpolation & YAML"]], ["scenario-compose-db-failure"]),
  cmd("compose", "docker compose exec", "docker compose exec SERVICE COMMAND", "Run a command in a service container.", [], [["docker compose exec mongo mongosh", "DB shell"]], []),

  // Registry
  cmd("registry", "docker login", "docker login [-u USER] [--password-stdin] [SERVER]", "Authenticate to a registry.", [["--password-stdin", "Read password/token from stdin"]], [["echo $TOKEN | docker login ghcr.io -u me --password-stdin", "Non-interactive login"]], []),
  cmd("registry", "docker push", "docker push NAME[:TAG]", "Upload an image to a registry.", [["-a", "All tags"]], [["docker push localhost:5000/team/alpine:3.20", "Push to private registry"]], ["push-to-registry"]),

  // Swarm
  cmd("swarm", "docker swarm init", "docker swarm init [--advertise-addr ADDR]", "Turn this engine into a swarm manager.", [["--advertise-addr", "Address other nodes use"]], [["docker swarm init --advertise-addr eth0", "Init on an interface"]], ["swarm-replicated-service"]),
  cmd("swarm", "docker swarm join", "docker swarm join --token TOKEN HOST:2377", "Join a node to a swarm.", [["--token", "Worker or manager token"]], [["docker swarm join-token worker", "Print join command (on manager)"]], ["project-swarm-multinode"]),
  cmd("swarm", "docker service create", "docker service create [OPTIONS] IMAGE", "Create a replicated or global service.", [["--replicas", "Desired tasks"], ["-p", "Publish via routing mesh"], ["--secret", "Grant secret"], ["--constraint", "Placement"], ["--mode global", "One task per node"]], [["docker service create --name web --replicas 3 -p 8088:80 nginx:alpine", "Replicated service"]], ["swarm-replicated-service"]),
  cmd("swarm", "docker service update", "docker service update [OPTIONS] SERVICE", "Change a service; performs a rolling update.", [["--image", "New image"], ["--update-parallelism", "Tasks per batch"], ["--update-delay", "Delay between batches"], ["--update-failure-action", "pause | continue | rollback"]], [["docker service update --image nginx:1.27-alpine --update-parallelism 1 --update-delay 5s api", "Rolling update"]], ["swarm-rolling-update"]),
  cmd("swarm", "docker service rollback", "docker service rollback SERVICE", "Revert a service to its previous spec.", [], [["docker service rollback checkout", "Undo last update"]], ["swarm-rollback"]),
  cmd("swarm", "docker service ps", "docker service ps [--no-trunc] SERVICE", "List the tasks of a service, including failures.", [["--no-trunc", "Full error messages"]], [["docker service ps --no-trunc checkout", "Why tasks fail"]], ["swarm-rollback"]),
  cmd("swarm", "docker stack deploy", "docker stack deploy -c FILE STACK", "Deploy or update a stack from a compose file.", [["-c", "Compose file"]], [["docker stack deploy -c stack.yaml shop", "Deploy"]], ["swarm-stack-secrets"]),
  cmd("swarm", "docker secret create", "docker secret create NAME FILE|-", "Create an encrypted swarm secret.", [], [["printf 'p@ss' | docker secret create db_password -", "From stdin"]], ["swarm-stack-secrets"]),
  cmd("swarm", "docker node ls", "docker node ls", "List swarm nodes (manager only).", [], [["docker node ls", "Nodes and status"]], ["project-swarm-multinode"]),
  cmd("swarm", "docker node update", "docker node update [--availability A] [--label-add K=V] NODE", "Update node availability or labels.", [["--availability", "active | pause | drain"], ["--label-add", "Add label"]], [["docker node update --availability drain worker2", "Evacuate a node"]], ["project-swarm-multinode"]),

  // Security
  cmd("security", "docker run (hardened)", "docker run --user U --cap-drop ALL --security-opt no-new-privileges --read-only --tmpfs /tmp IMAGE", "Run a container with least privilege.", [["--user", "Non-root UID"], ["--cap-drop ALL", "No capabilities"], ["--cap-add", "Add back one capability"], ["--security-opt no-new-privileges", "Block setuid escalation"], ["--read-only", "Read-only root fs"]], [["docker run -d --user 10001 --cap-drop ALL --security-opt no-new-privileges --read-only --tmpfs /tmp app:1.0", "Hardened run"]], ["harden-container", "scenario-security-hardening"]),
  cmd("security", "trivy image", "docker run --rm -v /var/run/docker.sock:/var/run/docker.sock aquasec/trivy image [OPTIONS] IMAGE", "Scan an image for known vulnerabilities.", [["--severity", "HIGH,CRITICAL"], ["--exit-code 1", "Fail on findings"], ["--format json", "Machine-readable report"]], [["docker run --rm -v /var/run/docker.sock:/var/run/docker.sock aquasec/trivy:0.57.0 image --severity HIGH,CRITICAL app:1.0", "Scan"]], ["scan-and-reduce"]),

  // Troubleshooting
  cmd("troubleshooting", "docker inspect (state)", "docker inspect -f '{{.State.Status}} exit={{.State.ExitCode}} oom={{.State.OOMKilled}} restarts={{.RestartCount}}' CONTAINER", "First look at why a container stopped or keeps restarting.", [], [["docker inspect -f '{{.State.ExitCode}}' web", "Exit code"]], ["scenario-container-not-starting"]),
  cmd("troubleshooting", "nslookup / getent (in container)", "docker exec CONTAINER nslookup NAME", "Check container DNS resolution on user-defined networks.", [], [["docker exec client nslookup api", "Resolve api"], ["docker exec client getent hosts api", "Resolve via libc"]], ["custom-bridge-network", "scenario-networking-failure"]),
];
