import type { Exec } from "./validators";

/**
 * Reads the real state of a lab's Docker Engine for the workspace side panels
 * and the visual playgrounds. Everything returned here comes from `docker
 * inspect` inside the learner's environment – nothing is simulated.
 */

export interface LabContainer {
  id: string;
  name: string;
  image: string;
  state: string;
  status: string;
  health: string | null;
  exitCode: number;
  restartCount: number;
  createdAt: string;
  ports: { containerPort: string; hostIp: string; hostPort: string }[];
  networks: { name: string; ip: string; mac: string; aliases: string[] }[];
  mounts: { type: string; source: string; destination: string; rw: boolean }[];
  composeProject: string | null;
  composeService: string | null;
  user: string;
  memoryLimit: number;
  nanoCpus: number;
}
export interface LabNetwork {
  id: string;
  name: string;
  driver: string;
  scope: string;
  internal: boolean;
  subnets: string[];
  gateways: string[];
  builtin: boolean;
  containers: { id: string; name: string; ipv4: string; mac: string }[];
}
export interface LabVolume {
  name: string;
  driver: string;
  mountpoint: string;
  createdAt: string;
  sizeBytes: number | null;
  usedBy: { container: string; destination: string; rw: boolean }[];
  composeProject: string | null;
}
export interface LabImage {
  id: string;
  tags: string[];
  sizeBytes: number;
  createdAt: string;
  layers: number;
  layerDigests: string[];
  user: string;
  cmd: string[] | null;
  entrypoint: string[] | null;
  exposedPorts: string[];
  labels: Record<string, string>;
}
export interface DockerResources {
  engine: { up: boolean; version: string | null; swarm: string | null; error?: string };
  containers: LabContainer[];
  networks: LabNetwork[];
  volumes: LabVolume[];
  images: LabImage[];
  capturedAt: string;
}

const SCRIPT = `
set +e
if ! docker info >/dev/null 2>&1; then echo '{"engineDown":true}'; exit 0; fi
c=$(docker ps -aq); n=$(docker network ls -q); v=$(docker volume ls -q); i=$(docker image ls -q | sort -u | head -n 60)
printf '{"info":%s' "$(docker info --format '{{json .}}')"
printf ',"containers":'; if [ -n "$c" ]; then docker container inspect $c; else printf '[]'; fi
printf ',"networks":'; if [ -n "$n" ]; then docker network inspect $n; else printf '[]'; fi
printf ',"volumes":'; if [ -n "$v" ]; then docker volume inspect $v; else printf '[]'; fi
printf ',"images":'; if [ -n "$i" ]; then docker image inspect $i; else printf '[]'; fi
printf ',"volumeSizes":{'
first=1
for name in $v; do
  mp=$(docker volume inspect -f '{{.Mountpoint}}' "$name" 2>/dev/null)
  sz=$(du -sk "$mp" 2>/dev/null | cut -f1)
  [ -z "$sz" ] && sz=0
  [ $first -eq 0 ] && printf ','
  printf '"%s":%s' "$name" "$sz"
  first=0
done
printf '}}'
`;

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function inspectDockerResources(exec: Exec): Promise<DockerResources> {
  const capturedAt = new Date().toISOString();
  const r = await exec(["bash", "-c", SCRIPT], { timeoutMs: 20_000 });
  let raw: any;
  try {
    raw = JSON.parse(r.stdout);
  } catch {
    return { engine: { up: false, version: null, swarm: null, error: (r.stderr || "Could not read engine state").slice(0, 300) }, containers: [], networks: [], volumes: [], images: [], capturedAt };
  }
  if (raw.engineDown) {
    return { engine: { up: false, version: null, swarm: null, error: "The lab's Docker Engine is not running. Check /var/log/dockerd.log." }, containers: [], networks: [], volumes: [], images: [], capturedAt };
  }

  const containers: LabContainer[] = (raw.containers as any[]).map((c) => ({
    id: c.Id.slice(0, 12),
    name: String(c.Name).replace(/^\//, ""),
    image: c.Config.Image,
    state: c.State.Status,
    status: c.State.Running ? `Up since ${c.State.StartedAt}` : `Exited (${c.State.ExitCode})`,
    health: c.State.Health?.Status ?? null,
    exitCode: c.State.ExitCode,
    restartCount: c.RestartCount,
    createdAt: c.Created,
    ports: Object.entries((c.HostConfig.PortBindings ?? {}) as Record<string, any[] | null>).flatMap(([cp, bs]) =>
      (bs ?? []).map((b) => ({ containerPort: cp, hostIp: b.HostIp || "0.0.0.0", hostPort: b.HostPort })),
    ),
    networks: Object.entries((c.NetworkSettings.Networks ?? {}) as Record<string, any>).map(([name, n]) => ({
      name,
      ip: n.IPAddress ?? "",
      mac: n.MacAddress ?? "",
      aliases: [...new Set([...(n.Aliases ?? []), ...(n.DNSNames ?? [])])] as string[],
    })),
    mounts: [
      ...(c.Mounts as any[]).map((m) => ({ type: m.Type, source: m.Name ?? m.Source, destination: m.Destination, rw: m.RW })),
      ...Object.keys(c.HostConfig.Tmpfs ?? {}).map((d) => ({ type: "tmpfs", source: "tmpfs", destination: d, rw: true })),
    ],
    composeProject: c.Config.Labels?.["com.docker.compose.project"] ?? null,
    composeService: c.Config.Labels?.["com.docker.compose.service"] ?? null,
    user: c.Config.User || "root",
    memoryLimit: c.HostConfig.Memory ?? 0,
    nanoCpus: c.HostConfig.NanoCpus ?? 0,
  }));

  const nameById = new Map((raw.containers as any[]).map((c) => [c.Id, String(c.Name).replace(/^\//, "")]));
  const networks: LabNetwork[] = (raw.networks as any[]).map((n) => ({
    id: n.Id.slice(0, 12),
    name: n.Name,
    driver: n.Driver,
    scope: n.Scope,
    internal: n.Internal,
    subnets: (n.IPAM?.Config ?? []).map((x: any) => x.Subnet).filter(Boolean),
    gateways: (n.IPAM?.Config ?? []).map((x: any) => x.Gateway).filter(Boolean),
    builtin: ["bridge", "host", "none"].includes(n.Name) || n.Name === "docker_gwbridge" || n.Name === "ingress",
    containers: Object.entries((n.Containers ?? {}) as Record<string, any>).map(([id, x]) => ({
      id: id.slice(0, 12),
      name: nameById.get(id) ?? x.Name,
      ipv4: x.IPv4Address ?? "",
      mac: x.MacAddress ?? "",
    })),
  }));

  const volumes: LabVolume[] = (raw.volumes as any[]).map((v) => ({
    name: v.Name,
    driver: v.Driver,
    mountpoint: v.Mountpoint,
    createdAt: v.CreatedAt,
    sizeBytes: raw.volumeSizes?.[v.Name] !== undefined ? raw.volumeSizes[v.Name] * 1024 : null,
    composeProject: v.Labels?.["com.docker.compose.project"] ?? null,
    usedBy: containers.flatMap((c) => c.mounts.filter((m) => m.type === "volume" && m.source === v.Name).map((m) => ({ container: c.name, destination: m.destination, rw: m.rw }))),
  }));

  const images: LabImage[] = (raw.images as any[]).map((i) => ({
    id: String(i.Id).replace("sha256:", "").slice(0, 12),
    tags: i.RepoTags ?? [],
    sizeBytes: i.Size,
    createdAt: i.Created,
    layers: i.RootFS?.Layers?.length ?? 0,
    layerDigests: (i.RootFS?.Layers ?? []) as string[],
    user: i.Config?.User || "root",
    cmd: i.Config?.Cmd ?? null,
    entrypoint: i.Config?.Entrypoint ?? null,
    exposedPorts: Object.keys(i.Config?.ExposedPorts ?? {}),
    labels: i.Config?.Labels ?? {},
  }));

  return {
    engine: { up: true, version: raw.info?.ServerVersion ?? null, swarm: raw.info?.Swarm?.LocalNodeState ?? null },
    containers,
    networks,
    volumes,
    images,
    capturedAt,
  };
}

/** Layer history of one image (Image Playground). */
export async function imageHistory(exec: Exec, ref: string) {
  const r = await exec(["docker", "image", "history", "--no-trunc", "--format", "{{json .}}", ref], { timeoutMs: 10_000 });
  if (r.exitCode !== 0) throw new Error(r.stderr.trim() || "image not found");
  return r.stdout
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as { ID: string; CreatedBy: string; Size: string; CreatedSince: string; Comment: string });
}

/** Per-container CPU/memory usage (docker stats snapshot). */
export async function containerStats(exec: Exec) {
  const r = await exec(["docker", "stats", "--no-stream", "--format", "{{json .}}"], { timeoutMs: 15_000 });
  return r.stdout
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as { Name: string; CPUPerc: string; MemUsage: string; MemPerc: string; NetIO: string; BlockIO: string; PIDs: string });
}

/** docker system df: images, containers, volumes and build cache usage. */
export async function diskUsage(exec: Exec) {
  const r = await exec(["docker", "system", "df", "--format", "{{json .}}"], { timeoutMs: 15_000 });
  return r.stdout
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as { Type: string; TotalCount: string; Active: string; Size: string; Reclaimable: string });
}

export async function containerLogs(exec: Exec, name: string, tail: number) {
  const r = await exec(["docker", "logs", "--timestamps", "--tail", String(tail), name], { timeoutMs: 10_000 });
  if (r.exitCode !== 0 && !r.stdout && !r.stderr) throw new Error("container not found");
  // docker logs writes the container's stdout to stdout and its stderr to stderr.
  return { stdout: r.stdout, stderr: r.stderr };
}

/**
 * Explicit, user-initiated actions from the playgrounds. Each one runs the
 * equivalent Docker CLI command inside the lab and returns it, so the UI can
 * show learners exactly what was executed.
 */
export type DockerAction =
  | { type: "network.create"; name: string; driver?: "bridge" | "overlay" | "macvlan"; internal?: boolean; subnet?: string }
  | { type: "network.remove"; name: string }
  | { type: "network.connect"; network: string; container: string; alias?: string }
  | { type: "network.disconnect"; network: string; container: string }
  | { type: "container.start"; name: string }
  | { type: "container.stop"; name: string }
  | { type: "container.restart"; name: string }
  | { type: "container.remove"; name: string }
  | { type: "volume.create"; name: string }
  | { type: "volume.remove"; name: string };

const NAME = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/;
const SUBNET = /^\d{1,3}(\.\d{1,3}){3}\/\d{1,2}$/;

export function actionToArgv(a: DockerAction): string[] {
  const check = (...names: (string | undefined)[]) => {
    for (const n of names) if (n !== undefined && !NAME.test(n)) throw new Error(`Invalid name: ${n}`);
  };
  switch (a.type) {
    case "network.create": {
      check(a.name);
      const argv = ["docker", "network", "create"];
      if (a.driver && a.driver !== "bridge") argv.push("--driver", a.driver);
      if (a.internal) argv.push("--internal");
      if (a.subnet) {
        if (!SUBNET.test(a.subnet)) throw new Error("Invalid subnet");
        argv.push("--subnet", a.subnet);
      }
      argv.push(a.name);
      return argv;
    }
    case "network.remove":
      check(a.name);
      return ["docker", "network", "rm", a.name];
    case "network.connect": {
      check(a.network, a.container, a.alias);
      const argv = ["docker", "network", "connect"];
      if (a.alias) argv.push("--alias", a.alias);
      argv.push(a.network, a.container);
      return argv;
    }
    case "network.disconnect":
      check(a.network, a.container);
      return ["docker", "network", "disconnect", a.network, a.container];
    case "container.start":
    case "container.stop":
    case "container.restart":
      check(a.name);
      return ["docker", a.type.split(".")[1], a.name];
    case "container.remove":
      check(a.name);
      return ["docker", "rm", "-f", a.name];
    case "volume.create":
      check(a.name);
      return ["docker", "volume", "create", a.name];
    case "volume.remove":
      check(a.name);
      return ["docker", "volume", "rm", a.name];
  }
}

export async function runDockerAction(exec: Exec, action: DockerAction) {
  const argv = actionToArgv(action);
  const result = await exec(argv, { timeoutMs: 30_000 });
  return { command: argv.join(" "), exitCode: result.exitCode, output: (result.stdout + result.stderr).trim() };
}
