import Docker from "dockerode";
import { PassThrough } from "stream";
import { config } from "../../config";
import { logger } from "../../lib/logger";
import type {
  EnvironmentHandle,
  EnvironmentStatus,
  ExecOptions,
  ExecResult,
  ExecutionProvider,
  ProvisionRequest,
  ResourceStats,
  RuleResult,
  RuleSpec,
  TerminalSession,
} from "../types";
import { validateDockerRules } from "./validators";
import { containerLogs, containerStats, diskUsage, imageHistory, inspectDockerResources, runDockerAction, type DockerAction } from "./resources";

const LABEL_MANAGED = "org.dockerlab.managed";
const LABEL_SESSION = "org.dockerlab.session";
const LABEL_USER = "org.dockerlab.user";
const LABEL_PROVIDER = "org.dockerlab.provider";
const LAB_NETWORK = "dockerlab-labs";
const MAX_OUTPUT = 4 * 1024 * 1024;
const MAX_FILE_WRITE = 96 * 1024;

/**
 * LOCAL DEVELOPMENT ADAPTER for Docker labs.
 *
 * Talks to the Docker Engine on the API host and creates one disposable
 * Docker-in-Docker container per session from LAB_IMAGE. Learner commands only
 * ever execute inside that container, against its private engine. The host
 * engine socket is never mounted into a lab.
 *
 * Isolation:
 *  - LAB_RUNTIME=sysbox-runc  → no --privileged; strong isolation (recommended on Linux hosts).
 *  - LAB_RUNTIME=runc         → requires --privileged for DinD; acceptable only for local
 *                               development with trusted users. See docs/SECURITY.md.
 * Production deployments should replace this adapter with remote VM workers
 * implementing the same ExecutionProvider interface.
 */
/** Settings that differ between technologies built on the same isolated container runtime. */
export interface LabContainerOptions {
  key: string;
  image: string;
  cpuLimit: number;
  memoryMb: number;
  pidsLimit: number;
  /** Shown when the image is missing. */
  buildHint: string;
}

export class DockerLabProvider implements ExecutionProvider {
  readonly key: string;
  readonly capabilities = { tiers: ["standard", "vm"] as ("standard" | "vm")[], terminal: true, fileAccess: true, resourceInspection: true };
  protected docker: Docker;
  protected opts: LabContainerOptions;
  private networkReady: Promise<void> | null = null;

  constructor(opts?: Partial<LabContainerOptions>) {
    this.opts = {
      key: "docker",
      image: config.LAB_IMAGE,
      cpuLimit: config.LAB_CPU_LIMIT,
      memoryMb: config.LAB_MEMORY_MB,
      pidsLimit: config.LAB_PIDS_LIMIT,
      buildHint: "npm run lab:image",
      ...opts,
    };
    this.key = this.opts.key;
    this.docker = config.DOCKER_HOST_SOCKET ? new Docker({ socketPath: config.DOCKER_HOST_SOCKET }) : new Docker();
  }

  /** Hook: runs after the lab's private engine is up, before lab files and setup (e.g. create a cluster). */
  protected async prepareEnvironment(_h: EnvironmentHandle, _req: ProvisionRequest, _progress: (m: string) => void): Promise<void> {}

  /** Hook: runs after a stopped environment's engine is back (e.g. wait for the cluster). */
  protected async afterStart(_h: EnvironmentHandle): Promise<void> {}

  private container(h: EnvironmentHandle) {
    return this.docker.getContainer(h.externalId);
  }

  /** Dedicated bridge for lab containers with inter-container traffic disabled, so labs can't reach each other. */
  private ensureNetwork() {
    if (!this.networkReady) {
      this.networkReady = (async () => {
        const nets = await this.docker.listNetworks({ filters: { name: [LAB_NETWORK] } });
        if (!nets.some((n) => n.Name === LAB_NETWORK)) {
          await this.docker.createNetwork({
            Name: LAB_NETWORK,
            Driver: "bridge",
            Labels: { [LABEL_MANAGED]: "true" },
            Options: { "com.docker.network.bridge.enable_icc": "false" },
          });
          logger.info("created lab network", { network: LAB_NETWORK });
        }
      })().catch((e) => {
        this.networkReady = null;
        throw e;
      });
    }
    return this.networkReady;
  }

  async healthCheck() {
    try {
      await this.docker.ping();
    } catch (e) {
      return { ok: false, detail: `Docker Engine not reachable from the API: ${(e as Error).message}. Is Docker Desktop / dockerd running?` };
    }
    try {
      await this.docker.getImage(this.opts.image).inspect();
    } catch {
      return { ok: false, detail: `Lab image ${this.opts.image} not found. Build it with: ${this.opts.buildHint}` };
    }
    if (config.LAB_RUNTIME === "runc") {
      return { ok: true, detail: "Docker reachable. WARNING: LAB_RUNTIME=runc runs lab containers privileged – local development only." };
    }
    return { ok: true, detail: `Docker reachable, runtime ${config.LAB_RUNTIME}` };
  }

  async provision(req: ProvisionRequest): Promise<EnvironmentHandle> {
    const progress = req.onProgress ?? (() => {});
    await this.ensureNetwork();
    try {
      await this.docker.getImage(this.opts.image).inspect();
    } catch {
      throw new Error(`The lab image ${this.opts.image} is not built on this server. An administrator can build it with: ${this.opts.buildHint}`);
    }
    progress("Creating isolated environment");

    const privileged = config.LAB_RUNTIME === "runc";
    const memory = this.opts.memoryMb * 1024 * 1024;
    const env = ["DOCKER_TLS_CERTDIR="];
    if (config.DOCKERLAB_REGISTRY_MIRROR) env.push(`DOCKERLAB_REGISTRY_MIRROR=${config.DOCKERLAB_REGISTRY_MIRROR}`);

    const container = await this.docker.createContainer({
      name: `dockerlab-${req.sessionId}`,
      Image: this.opts.image,
      Hostname: "lab",
      Env: env,
      Labels: { [LABEL_MANAGED]: "true", [LABEL_PROVIDER]: this.key, [LABEL_SESSION]: req.sessionId, [LABEL_USER]: req.userId, "org.dockerlab.lab": req.labSlug },
      HostConfig: {
        Init: true,
        Privileged: privileged,
        Runtime: config.LAB_RUNTIME,
        NanoCpus: Math.round(this.opts.cpuLimit * 1e9),
        Memory: memory,
        MemorySwap: memory,
        PidsLimit: this.opts.pidsLimit,
        NetworkMode: LAB_NETWORK,
        RestartPolicy: { Name: "no" },
        // No ports are published: the lab's services are reachable only from inside the lab.
      },
    });
    const handle: EnvironmentHandle = { externalId: container.id, workerHost: "local", metadata: { name: `dockerlab-${req.sessionId}`, runtime: config.LAB_RUNTIME } };

    try {
      await container.start();
      progress("Starting Docker Engine");
      await this.waitForEngine(handle, 90_000);
      await this.prepareEnvironment(handle, req, progress);

      const files = req.environment.files ?? {};
      if (Object.keys(files).length) {
        progress("Preparing lab files");
        for (const [rel, content] of Object.entries(files)) {
          await this.writeFile(handle, `/root/lab/${rel}`, content);
        }
      }
      if (req.environment.setup?.trim()) {
        progress("Preparing lab scenario (pulling images can take a minute)");
        const r = await this.exec(handle, ["bash", "-c", "set -e\n" + req.environment.setup], { timeoutMs: 10 * 60_000 });
        if (r.exitCode !== 0) {
          throw new Error(`Lab setup failed (exit ${r.exitCode}${r.timedOut ? ", timed out" : ""}): ${(r.stderr || r.stdout).slice(-800)}`);
        }
      }
      progress("Ready");
      return handle;
    } catch (e) {
      await this.destroy(handle).catch(() => {});
      throw e;
    }
  }

  protected async waitForEngine(h: EnvironmentHandle, timeoutMs: number) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const r = await this.exec(h, ["docker", "info", "--format", "{{.ServerVersion}}"], { timeoutMs: 5000 }).catch(() => null);
      if (r && r.exitCode === 0) return;
      await new Promise((res) => setTimeout(res, 1000));
    }
    const log = await this.exec(h, ["tail", "-n", "20", "/var/log/dockerd.log"]).catch(() => null);
    throw new Error(`Lab Docker Engine did not start within ${timeoutMs / 1000}s. ${log?.stdout ?? ""}`.trim());
  }

  async start(h: EnvironmentHandle) {
    const c = this.container(h);
    const info = await c.inspect();
    if (!info.State.Running) await c.start();
    await this.waitForEngine(h, 90_000);
    await this.afterStart(h);
  }

  async stop(h: EnvironmentHandle) {
    const c = this.container(h);
    const info = await c.inspect().catch(() => null);
    if (info?.State.Running) await c.stop({ t: 10 });
  }

  async reset(h: EnvironmentHandle, req: ProvisionRequest) {
    await this.destroy(h);
    return this.provision(req);
  }

  async status(h: EnvironmentHandle): Promise<EnvironmentStatus> {
    try {
      const info = await this.container(h).inspect();
      if (info.State.Running) return { state: "running" };
      return { state: "stopped", detail: info.State.Status };
    } catch (e) {
      if ((e as { statusCode?: number }).statusCode === 404) return { state: "missing" };
      return { state: "error", detail: (e as Error).message };
    }
  }

  async stats(h: EnvironmentHandle): Promise<ResourceStats> {
    const c = this.container(h);
    const s = (await c.stats({ stream: false })) as unknown as {
      cpu_stats: { cpu_usage: { total_usage: number }; system_cpu_usage?: number; online_cpus?: number };
      precpu_stats: { cpu_usage: { total_usage: number }; system_cpu_usage?: number };
      memory_stats: { usage?: number; limit?: number; stats?: Record<string, number> };
      pids_stats?: { current?: number };
    };
    const cpuDelta = s.cpu_stats.cpu_usage.total_usage - (s.precpu_stats.cpu_usage?.total_usage ?? 0);
    const sysDelta = (s.cpu_stats.system_cpu_usage ?? 0) - (s.precpu_stats.system_cpu_usage ?? 0);
    const cpus = s.cpu_stats.online_cpus ?? 1;
    const cpuPercent = sysDelta > 0 && cpuDelta > 0 ? (cpuDelta / sysDelta) * cpus * 100 : 0;
    const cache = s.memory_stats.stats?.inactive_file ?? s.memory_stats.stats?.cache ?? 0;
    const memUsed = Math.max(0, (s.memory_stats.usage ?? 0) - cache);

    let storageUsed: number | null = null;
    let storageTotal: number | null = null;
    const df = await this.exec(h, ["df", "-kP", "/var/lib/docker"], { timeoutMs: 5000 }).catch(() => null);
    const line = df?.stdout.trim().split("\n")[1];
    if (line) {
      const parts = line.split(/\s+/);
      storageTotal = Number(parts[1]) * 1024;
      storageUsed = Number(parts[2]) * 1024;
    }
    return {
      // Normalise to the lab's CPU quota so 100% = the lab's full allowance.
      cpuPercent: Math.min(100, Math.round((cpuPercent / this.opts.cpuLimit) * 10) / 10),
      memoryUsedBytes: memUsed,
      memoryLimitBytes: s.memory_stats.limit ?? this.opts.memoryMb * 1024 * 1024,
      storageUsedBytes: storageUsed,
      storageTotalBytes: storageTotal,
      pids: s.pids_stats?.current ?? null,
    };
  }

  async exec(h: EnvironmentHandle, cmd: string[], opts: ExecOptions = {}): Promise<ExecResult> {
    const c = this.container(h);
    const exec = await c.exec({
      Cmd: cmd,
      AttachStdout: true,
      AttachStderr: true,
      AttachStdin: opts.stdin !== undefined,
      Tty: false,
      WorkingDir: "/root/lab",
      Env: Object.entries(opts.env ?? {}).map(([k, v]) => `${k}=${v}`),
    });
    const stream = await exec.start({ hijack: true, stdin: opts.stdin !== undefined });
    const out = new PassThrough();
    const err = new PassThrough();
    let stdout = "";
    let stderr = "";
    out.on("data", (d: Buffer) => {
      if (stdout.length < MAX_OUTPUT) stdout += d.toString("utf8");
    });
    err.on("data", (d: Buffer) => {
      if (stderr.length < MAX_OUTPUT) stderr += d.toString("utf8");
    });
    this.docker.modem.demuxStream(stream, out, err);
    if (opts.stdin !== undefined) {
      stream.write(opts.stdin);
      stream.end();
    }

    let timedOut = false;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        timedOut = true;
        stream.destroy();
        resolve();
      }, opts.timeoutMs ?? 30_000);
      const done = () => {
        clearTimeout(timer);
        resolve();
      };
      stream.on("end", done);
      stream.on("close", done);
      stream.on("error", done);
    });
    const info = await exec.inspect().catch(() => null);
    return { exitCode: timedOut ? 124 : (info?.ExitCode ?? -1), stdout, stderr, timedOut };
  }

  async openTerminal(h: EnvironmentHandle, opts: { cols: number; rows: number }): Promise<TerminalSession> {
    const c = this.container(h);
    const exec = await c.exec({
      Cmd: ["bash", "-l"],
      AttachStdin: true,
      AttachStdout: true,
      AttachStderr: true,
      Tty: true,
      WorkingDir: "/root/lab",
      Env: ["TERM=xterm-256color", "LANG=C.UTF-8"],
    });
    const stream = await exec.start({ hijack: true, stdin: true, Tty: true });
    const resize = async (cols: number, rows: number) => {
      await exec.resize({ w: Math.max(10, Math.min(500, cols)), h: Math.max(5, Math.min(200, rows)) }).catch(() => {});
    };
    await resize(opts.cols, opts.rows);
    return {
      write: (data) => {
        if (!stream.destroyed) stream.write(data);
      },
      resize,
      onData: (cb) => stream.on("data", cb),
      onExit: (cb) => {
        stream.on("end", cb);
        stream.on("close", cb);
      },
      close: () => stream.destroy(),
    };
  }

  async readFile(h: EnvironmentHandle, path: string): Promise<string> {
    const r = await this.exec(h, ["sh", "-c", 'if [ ! -e "$F" ]; then exit 3; fi; head -c 1048576 "$F"', "readfile"], { env: { F: path } });
    if (r.exitCode === 3) throw Object.assign(new Error("File not found"), { code: "ENOENT" });
    if (r.exitCode !== 0) throw new Error(r.stderr || "Could not read file");
    return r.stdout;
  }

  async writeFile(h: EnvironmentHandle, path: string, content: string): Promise<void> {
    const b64 = Buffer.from(content, "utf8").toString("base64");
    if (b64.length > MAX_FILE_WRITE * 1.4) throw new Error("File too large to write through the API (max ~96 KB). Use the terminal for larger files.");
    const r = await this.exec(h, ["sh", "-c", 'mkdir -p "$(dirname "$F")" && printf %s "$B64" | base64 -d > "$F"'], { env: { F: path, B64: b64 } });
    if (r.exitCode !== 0) throw new Error(r.stderr || "Could not write file");
  }

  validate(h: EnvironmentHandle, rules: RuleSpec[]): Promise<RuleResult[]> {
    return validateDockerRules((cmd, opts) => this.exec(h, cmd, opts), rules);
  }

  inspectResources(h: EnvironmentHandle): Promise<unknown> {
    return inspectDockerResources((cmd, opts) => this.exec(h, cmd, opts));
  }

  performAction(h: EnvironmentHandle, action: unknown): Promise<{ command: string; exitCode: number; output: string }> {
    return runDockerAction((cmd, opts) => this.exec(h, cmd, opts), action as DockerAction);
  }

  async resourceDetail(h: EnvironmentHandle, kind: string, id: string, opts: Record<string, string> = {}): Promise<unknown> {
    const exec = (cmd: string[], o?: { timeoutMs?: number }) => this.exec(h, cmd, o);
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_.:\/@-]{0,255}$/.test(id)) throw new Error("Invalid resource id");
    if (kind === "image-history") return imageHistory(exec, id);
    if (kind === "container-stats") return containerStats(exec);
    if (kind === "disk-usage") return diskUsage(exec);
    if (kind === "container-logs") return containerLogs(exec, id, Math.min(2000, Math.max(10, Number(opts.tail ?? 300) || 300)));
    throw new Error(`Unknown resource detail: ${kind}`);
  }

  async destroy(h: EnvironmentHandle) {
    try {
      await this.container(h).remove({ force: true, v: true });
    } catch (e) {
      if ((e as { statusCode?: number }).statusCode !== 404) throw e;
    }
  }

  async listManaged() {
    const list = await this.docker.listContainers({ all: true, filters: { label: [`${LABEL_MANAGED}=true`] } });
    // Environments created before provider labels existed belong to the Docker provider.
    return list.filter((c) => (c.Labels[LABEL_PROVIDER] ?? "docker") === this.key).map((c) => ({
      sessionId: c.Labels[LABEL_SESSION] ?? "",
      handle: { externalId: c.Id, workerHost: "local", metadata: { name: c.Names[0]?.replace(/^\//, "") } },
    }));
  }
}
