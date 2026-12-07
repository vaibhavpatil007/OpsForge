import type { DockerRuleType } from "@dockerlab/curriculum";
import type { ExecOptions, ExecResult, RuleResult, RuleSpec } from "../types";

export type Exec = (cmd: string[], opts?: ExecOptions) => Promise<ExecResult>;

/** Result of a single check: pass/fail plus what was actually observed. */
type Check = { passed: boolean; observed?: string };

interface Ctx {
  exec: Exec;
  sh(script: string, timeoutMs?: number): Promise<ExecResult>;
  container(name: string): Promise<ContainerInspect | null>;
  image(ref: string): Promise<ImageInspect | null>;
  network(name: string): Promise<NetworkInspect | null>;
}

// Minimal shapes of `docker inspect` output that the checks rely on.
interface ContainerInspect {
  Id: string;
  Name: string;
  RestartCount: number;
  State: { Status: string; Running: boolean; Restarting: boolean; ExitCode: number; OOMKilled: boolean; Health?: { Status: string; Log?: { Output: string }[] } };
  Config: { Image: string; Env: string[] | null; User: string; Labels: Record<string, string> | null };
  HostConfig: {
    PortBindings: Record<string, { HostIp: string; HostPort: string }[] | null> | null;
    RestartPolicy: { Name: string };
    Memory: number;
    NanoCpus: number;
    CpuQuota: number;
    CpuPeriod: number;
    Privileged: boolean;
    CapDrop: string[] | null;
    SecurityOpt: string[] | null;
    ReadonlyRootfs: boolean;
    NetworkMode: string;
    Tmpfs: Record<string, string> | null;
    LogConfig: { Type: string; Config: Record<string, string> };
  };
  Mounts: { Type: string; Name?: string; Source: string; Destination: string; RW: boolean }[];
  NetworkSettings: { Networks: Record<string, { IPAddress: string; Aliases: string[] | null; DNSNames?: string[] | null }> };
}
interface ImageInspect {
  Id: string;
  Size: number;
  Config: { User: string; Labels: Record<string, string> | null };
}
interface NetworkInspect {
  Name: string;
  Driver: string;
  Internal: boolean;
  Containers: Record<string, { Name: string }> | null;
}

const p = {
  str(params: Record<string, unknown>, key: string): string {
    const v = params[key];
    if (typeof v !== "string" || !v) throw new Error(`rule parameter "${key}" missing`);
    return v;
  },
  num(params: Record<string, unknown>, key: string): number {
    const v = Number(params[key]);
    if (!Number.isFinite(v)) throw new Error(`rule parameter "${key}" missing`);
    return v;
  },
};

/** "nginx" → "nginx:latest", strips docker.io/library prefixes and digests. */
export function normalizeRef(ref: string) {
  let r = ref.replace(/^docker\.io\//, "").replace(/^library\//, "");
  r = r.split("@")[0];
  const lastSlash = r.lastIndexOf("/");
  if (!r.slice(lastSlash + 1).includes(":")) r += ":latest";
  return r;
}

const isRootUser = (u: string) => !u || u === "root" || u === "0" || u.startsWith("0:") || u.startsWith("root:");

const missing = (kind: string, name: string): Check => ({ passed: false, observed: `${kind} "${name}" not found` });

type Validator = (params: Record<string, unknown>, ctx: Ctx) => Promise<Check>;

const validators: Record<DockerRuleType, Validator> = {
  async container_exists(params, ctx) {
    if (typeof params.image === "string") {
      const r = await ctx.exec(["docker", "ps", "-a", "-q", "--filter", `ancestor=${params.image}`]);
      const n = r.stdout.trim().split("\n").filter(Boolean).length;
      return { passed: n > 0, observed: `${n} container(s) from ${params.image}` };
    }
    const name = p.str(params, "name");
    const c = await ctx.container(name);
    return c ? { passed: true } : missing("container", name);
  },
  async container_absent(params, ctx) {
    const name = p.str(params, "name");
    const c = await ctx.container(name);
    return { passed: !c, observed: c ? `container "${name}" still exists (${c.State.Status})` : undefined };
  },
  async container_running(params, ctx) {
    const name = p.str(params, "name");
    const c = await ctx.container(name);
    if (!c) return missing("container", name);
    const ok = c.State.Running && !c.State.Restarting;
    return { passed: ok, observed: `state: ${c.State.Status}${c.State.Status === "exited" ? ` (exit code ${c.State.ExitCode})` : ""}` };
  },
  async container_stopped(params, ctx) {
    const name = p.str(params, "name");
    const c = await ctx.container(name);
    if (!c) return missing("container", name);
    return { passed: c.State.Status === "exited" || c.State.Status === "created", observed: `state: ${c.State.Status}` };
  },
  async container_image(params, ctx) {
    const name = p.str(params, "name");
    const c = await ctx.container(name);
    if (!c) return missing("container", name);
    return { passed: normalizeRef(c.Config.Image) === normalizeRef(p.str(params, "image")), observed: `image: ${c.Config.Image}` };
  },
  async container_env(params, ctx) {
    const name = p.str(params, "name");
    const c = await ctx.container(name);
    if (!c) return missing("container", name);
    const key = p.str(params, "key");
    const entry = (c.Config.Env ?? []).find((e) => e.startsWith(key + "="));
    return { passed: entry === `${key}=${String(params.value)}`, observed: entry ? entry : `${key} is not set` };
  },
  async container_port(params, ctx) {
    const name = p.str(params, "name");
    const c = await ctx.container(name);
    if (!c) return missing("container", name);
    const proto = typeof params.protocol === "string" ? params.protocol : "tcp";
    const bindings = c.HostConfig.PortBindings?.[`${p.num(params, "containerPort")}/${proto}`] ?? [];
    const ok = bindings.some((b) => b.HostPort === String(p.num(params, "hostPort")));
    const all = Object.entries(c.HostConfig.PortBindings ?? {})
      .flatMap(([cp, bs]) => (bs ?? []).map((b) => `${b.HostPort || "?"}->${cp}`))
      .join(", ");
    return { passed: ok, observed: all ? `published: ${all}` : "no ports published" };
  },
  async container_restart_policy(params, ctx) {
    const name = p.str(params, "name");
    const c = await ctx.container(name);
    if (!c) return missing("container", name);
    return { passed: c.HostConfig.RestartPolicy.Name === p.str(params, "policy"), observed: `policy: ${c.HostConfig.RestartPolicy.Name || "no"}` };
  },
  async container_restart_count_min(params, ctx) {
    const name = p.str(params, "name");
    const c = await ctx.container(name);
    if (!c) return missing("container", name);
    return { passed: c.RestartCount >= p.num(params, "count"), observed: `restart count: ${c.RestartCount}` };
  },
  async container_memory_limit(params, ctx) {
    const name = p.str(params, "name");
    const c = await ctx.container(name);
    if (!c) return missing("container", name);
    const mb = (b: number) => (b ? `${Math.round(b / 1048576)} MB` : "unlimited");
    return { passed: c.HostConfig.Memory === p.num(params, "bytes"), observed: `memory limit: ${mb(c.HostConfig.Memory)}` };
  },
  async container_cpu_limit(params, ctx) {
    const name = p.str(params, "name");
    const c = await ctx.container(name);
    if (!c) return missing("container", name);
    const cpus = c.HostConfig.NanoCpus ? c.HostConfig.NanoCpus / 1e9 : c.HostConfig.CpuQuota && c.HostConfig.CpuPeriod ? c.HostConfig.CpuQuota / c.HostConfig.CpuPeriod : 0;
    return { passed: Math.abs(cpus - p.num(params, "cpus")) < 0.001, observed: `cpus: ${cpus || "unlimited"}` };
  },
  async container_health(params, ctx) {
    const name = p.str(params, "name");
    const c = await ctx.container(name);
    if (!c) return missing("container", name);
    const h = c.State.Health;
    if (!h) return { passed: false, observed: "no health check configured" };
    const last = h.Log?.[h.Log.length - 1]?.Output?.trim().slice(0, 200);
    return { passed: h.Status === p.str(params, "status"), observed: `health: ${h.Status}${last ? ` – last check: ${last}` : ""}` };
  },
  async container_user(params, ctx) {
    const name = p.str(params, "name");
    const c = await ctx.container(name);
    if (!c) return missing("container", name);
    if (!c.State.Running) return { passed: false, observed: "container is not running" };
    const r = await ctx.exec(["docker", "exec", name, "id", "-u"]);
    const uid = r.stdout.trim();
    if (r.exitCode !== 0) return { passed: !isRootUser(c.Config.User), observed: `configured user: ${c.Config.User || "root"}` };
    return { passed: uid !== "0", observed: `process uid: ${uid}` };
  },
  async container_privileged(params, ctx) {
    const name = p.str(params, "name");
    const c = await ctx.container(name);
    if (!c) return missing("container", name);
    return { passed: c.HostConfig.Privileged === Boolean(params.privileged), observed: `privileged: ${c.HostConfig.Privileged}` };
  },
  async container_cap_drop(params, ctx) {
    const name = p.str(params, "name");
    const c = await ctx.container(name);
    if (!c) return missing("container", name);
    const want = p.str(params, "capability").toUpperCase().replace(/^CAP_/, "");
    const drops = (c.HostConfig.CapDrop ?? []).map((x) => x.toUpperCase().replace(/^CAP_/, ""));
    return { passed: drops.includes(want), observed: `cap-drop: ${drops.join(", ") || "none"}` };
  },
  async container_security_opt(params, ctx) {
    const name = p.str(params, "name");
    const c = await ctx.container(name);
    if (!c) return missing("container", name);
    const want = p.str(params, "option");
    const opts = c.HostConfig.SecurityOpt ?? [];
    const ok = opts.some((o) => o === want || o === `${want}:true` || o === `${want}=true`);
    return { passed: ok, observed: `security-opt: ${opts.join(", ") || "none"}` };
  },
  async container_readonly_rootfs(params, ctx) {
    const name = p.str(params, "name");
    const c = await ctx.container(name);
    if (!c) return missing("container", name);
    return { passed: c.HostConfig.ReadonlyRootfs, observed: `read-only rootfs: ${c.HostConfig.ReadonlyRootfs}` };
  },
  async container_mount(params, ctx) {
    const name = p.str(params, "name");
    const c = await ctx.container(name);
    if (!c) return missing("container", name);
    const type = p.str(params, "type");
    const dst = p.str(params, "destination");
    const src = typeof params.source === "string" ? params.source : undefined;
    const ro = typeof params.readOnly === "boolean" ? params.readOnly : undefined;
    const describe = c.Mounts.map((m) => `${m.Type}:${m.Name ?? m.Source}→${m.Destination}${m.RW ? "" : ":ro"}`);
    for (const t of Object.keys(c.HostConfig.Tmpfs ?? {})) describe.push(`tmpfs→${t}`);
    if (type === "tmpfs" && Object.prototype.hasOwnProperty.call(c.HostConfig.Tmpfs ?? {}, dst)) return { passed: true };
    const ok = c.Mounts.some(
      (m) =>
        m.Type === type &&
        m.Destination === dst &&
        (src === undefined || (type === "volume" ? m.Name === src : m.Source === src)) &&
        (ro === undefined || m.RW === !ro),
    );
    return { passed: ok, observed: describe.length ? `mounts: ${describe.join(", ")}` : "no mounts" };
  },
  async container_on_network(params, ctx) {
    const name = p.str(params, "name");
    const c = await ctx.container(name);
    if (!c) return missing("container", name);
    const want = params.connected !== false;
    const nets = Object.keys(c.NetworkSettings.Networks ?? {});
    return { passed: nets.includes(p.str(params, "network")) === want, observed: `networks: ${nets.join(", ") || "none"}` };
  },
  async container_network_mode(params, ctx) {
    const name = p.str(params, "name");
    const c = await ctx.container(name);
    if (!c) return missing("container", name);
    return { passed: c.HostConfig.NetworkMode === p.str(params, "mode"), observed: `network mode: ${c.HostConfig.NetworkMode}` };
  },
  async container_log_contains(params, ctx) {
    const name = p.str(params, "name");
    if (!(await ctx.container(name))) return missing("container", name);
    const r = await ctx.exec(["docker", "logs", "--tail", "2000", name]);
    const text = p.str(params, "text");
    return { passed: (r.stdout + r.stderr).includes(text), observed: `log text not found` };
  },
  async container_log_driver(params, ctx) {
    const name = p.str(params, "name");
    const c = await ctx.container(name);
    if (!c) return missing("container", name);
    const lc = c.HostConfig.LogConfig;
    const opts = (params.options ?? {}) as Record<string, string>;
    const ok = lc.Type === p.str(params, "driver") && Object.entries(opts).every(([k, v]) => lc.Config?.[k] === v);
    return { passed: ok, observed: `driver: ${lc.Type} ${JSON.stringify(lc.Config ?? {})}` };
  },
  async dns_resolves(params, ctx) {
    const from = p.str(params, "from");
    const host = p.str(params, "host");
    const expect = params.expect !== false;
    if (!(await ctx.container(from))) return missing("container", from);
    const r = await ctx.exec([
      "docker", "exec", from, "sh", "-c",
      'getent hosts "$1" >/dev/null 2>&1 && exit 0; nslookup "$1" 2>&1 | awk \'/^Name:/{f=1} END{exit !f}\'',
      "dns", host,
    ], { timeoutMs: 10_000 });
    const resolved = r.exitCode === 0;
    return { passed: resolved === expect, observed: `"${host}" ${resolved ? "resolves" : "does not resolve"} from ${from}` };
  },
  async http_ok(params, ctx) {
    const url = p.str(params, "url");
    const contains = typeof params.contains === "string" ? params.contains : undefined;
    const statuses = Array.isArray(params.status) ? (params.status as number[]) : typeof params.status === "number" ? [params.status] : null;
    if (typeof params.from === "string") {
      const from = params.from;
      if (!(await ctx.container(from))) return missing("container", from);
      const r = await ctx.exec(["docker", "exec", from, "wget", "-qO-", "-T", "5", url], { timeoutMs: 15_000 });
      if (r.exitCode !== 0) return { passed: false, observed: `request from ${from} failed: ${(r.stderr || r.stdout).trim().slice(0, 200)}` };
      const ok = !contains || r.stdout.includes(contains);
      return { passed: ok, observed: ok ? undefined : `response did not contain the expected text: ${r.stdout.trim().slice(0, 160)}` };
    }
    const args = ["curl", "-s", "--max-time", "6", "-w", "\n__DL_STATUS__%{http_code}"];
    if (params.insecure) args.push("-k");
    args.push(url);
    const r = await ctx.exec(args, { timeoutMs: 12_000 });
    const m = r.stdout.match(/\n__DL_STATUS__(\d{3})$/);
    const code = m ? Number(m[1]) : 0;
    const body = m ? r.stdout.slice(0, m.index) : r.stdout;
    if (!code) return { passed: false, observed: `no HTTP response from ${url}` };
    const statusOk = statuses ? statuses.includes(code) : code >= 200 && code < 400;
    const bodyOk = !contains || body.includes(contains);
    return { passed: statusOk && bodyOk, observed: `HTTP ${code}${bodyOk ? "" : `, body: ${body.trim().slice(0, 160)}`}` };
  },
  async image_exists(params, ctx) {
    const ref = p.str(params, "ref");
    return (await ctx.image(ref)) ? { passed: true } : missing("image", ref);
  },
  async image_absent(params, ctx) {
    const ref = p.str(params, "ref");
    const i = await ctx.image(ref);
    return { passed: !i, observed: i ? `image ${ref} still present` : undefined };
  },
  async image_size_max(params, ctx) {
    const ref = p.str(params, "ref");
    const i = await ctx.image(ref);
    if (!i) return missing("image", ref);
    return { passed: i.Size <= p.num(params, "bytes"), observed: `size: ${(i.Size / 1048576).toFixed(1)} MB` };
  },
  async image_label(params, ctx) {
    const ref = p.str(params, "ref");
    const i = await ctx.image(ref);
    if (!i) return missing("image", ref);
    const key = p.str(params, "key");
    const v = i.Config.Labels?.[key];
    const ok = v !== undefined && (params.value === undefined || v === String(params.value));
    return { passed: ok, observed: v === undefined ? `label ${key} not set` : `${key}=${v}` };
  },
  async image_user(params, ctx) {
    const ref = p.str(params, "ref");
    const i = await ctx.image(ref);
    if (!i) return missing("image", ref);
    return { passed: !isRootUser(i.Config.User), observed: `USER: ${i.Config.User || "(not set → root)"}` };
  },
  async network_exists(params, ctx) {
    const name = p.str(params, "name");
    return (await ctx.network(name)) ? { passed: true } : missing("network", name);
  },
  async network_driver(params, ctx) {
    const name = p.str(params, "name");
    const n = await ctx.network(name);
    if (!n) return missing("network", name);
    return { passed: n.Driver === p.str(params, "driver"), observed: `driver: ${n.Driver}` };
  },
  async network_internal(params, ctx) {
    const name = p.str(params, "name");
    const n = await ctx.network(name);
    if (!n) return missing("network", name);
    return { passed: n.Internal === (params.internal !== false), observed: `internal: ${n.Internal}` };
  },
  async network_container_count(params, ctx) {
    const name = p.str(params, "name");
    const n = await ctx.network(name);
    if (!n) return missing("network", name);
    const names = Object.values(n.Containers ?? {}).map((c) => c.Name);
    return { passed: names.length === p.num(params, "count"), observed: `${names.length} attached: ${names.join(", ") || "none"}` };
  },
  async network_alias(params, ctx) {
    const name = p.str(params, "name");
    const c = await ctx.container(name);
    if (!c) return missing("container", name);
    const net = c.NetworkSettings.Networks?.[p.str(params, "network")];
    if (!net) return { passed: false, observed: `${name} is not on ${params.network}` };
    const aliases = [...(net.Aliases ?? []), ...(net.DNSNames ?? [])];
    return { passed: aliases.includes(p.str(params, "alias")), observed: `names on network: ${aliases.join(", ")}` };
  },
  async volume_exists(params, ctx) {
    const name = p.str(params, "name");
    const r = await ctx.exec(["docker", "volume", "inspect", name]);
    return r.exitCode === 0 ? { passed: true } : missing("volume", name);
  },
  async volume_file_contains(params, ctx) {
    const vol = p.str(params, "volume");
    const v = await ctx.exec(["docker", "volume", "inspect", "-f", "{{.Mountpoint}}", vol]);
    if (v.exitCode !== 0) return missing("volume", vol);
    // The lab engine's volumes live inside the lab environment's filesystem: read directly.
    const path = p.str(params, "path").replace(/^\/+/, "");
    const r = await ctx.exec(["cat", `${v.stdout.trim()}/${path}`]);
    if (r.exitCode !== 0) return { passed: false, observed: `${path} not found in volume ${vol}` };
    return { passed: r.stdout.includes(p.str(params, "text")), observed: `content: ${r.stdout.trim().slice(0, 120)}` };
  },
  async file_exists(params, ctx) {
    const r = await ctx.exec(["test", "-e", p.str(params, "path")]);
    return { passed: r.exitCode === 0, observed: r.exitCode === 0 ? undefined : `${params.path} does not exist` };
  },
  async file_contains(params, ctx) {
    const path = p.str(params, "path");
    const r = await ctx.exec(["cat", path]);
    if (r.exitCode !== 0) return { passed: false, observed: `${path} does not exist` };
    const flags = typeof params.flags === "string" ? params.flags : "";
    return { passed: new RegExp(p.str(params, "pattern"), flags).test(r.stdout), observed: "expected content not found" };
  },
  async file_matches_output(params, ctx) {
    const path = p.str(params, "path");
    const [file, expected] = await Promise.all([ctx.exec(["cat", path]), ctx.sh(p.str(params, "command"))]);
    if (file.exitCode !== 0) return { passed: false, observed: `${path} does not exist` };
    const want = expected.stdout.trim();
    if (!want) return { passed: false, observed: "reference value is empty – is the source container still there?" };
    return { passed: file.stdout.trim() === want, observed: `file contains "${file.stdout.trim().slice(0, 80)}"` };
  },
  async compose_service_running(params, ctx) {
    const project = p.str(params, "project");
    const service = p.str(params, "service");
    const r = await ctx.exec(["docker", "ps", "-q", "--filter", `label=com.docker.compose.project=${project}`, "--filter", `label=com.docker.compose.service=${service}`, "--filter", "status=running"]);
    const n = r.stdout.trim().split("\n").filter(Boolean).length;
    return { passed: n > 0, observed: `${n} running container(s) for ${project}/${service}` };
  },
  async compose_service_count(params, ctx) {
    const project = p.str(params, "project");
    const service = p.str(params, "service");
    const r = await ctx.exec(["docker", "ps", "-q", "--filter", `label=com.docker.compose.project=${project}`, "--filter", `label=com.docker.compose.service=${service}`, "--filter", "status=running"]);
    const n = r.stdout.trim().split("\n").filter(Boolean).length;
    return { passed: n === p.num(params, "count"), observed: `${n} running` };
  },
  async swarm_active(_params, ctx) {
    const r = await ctx.exec(["docker", "info", "-f", "{{.Swarm.LocalNodeState}}"]);
    return { passed: r.stdout.trim() === "active", observed: `swarm: ${r.stdout.trim() || "unknown"}` };
  },
  async swarm_service_replicas(params, ctx) {
    const service = p.str(params, "service");
    const r = await ctx.exec(["docker", "service", "ls", "--filter", `name=${service}`, "--format", "{{.Name}} {{.Replicas}}"]);
    const line = r.stdout.split("\n").find((l) => l.split(" ")[0] === service);
    if (!line) return missing("service", service);
    const m = line.split(" ")[1]?.match(/^(\d+)\/(\d+)/);
    const want = p.num(params, "replicas");
    return { passed: !!m && Number(m[1]) === want && Number(m[2]) === want, observed: `replicas: ${line.split(" ")[1]}` };
  },
  async swarm_service_image(params, ctx) {
    const service = p.str(params, "service");
    const r = await ctx.exec(["docker", "service", "inspect", service, "-f", "{{.Spec.TaskTemplate.ContainerSpec.Image}}"]);
    if (r.exitCode !== 0) return missing("service", service);
    const img = r.stdout.trim();
    return { passed: normalizeRef(img) === normalizeRef(p.str(params, "image")), observed: `image: ${img.split("@")[0]}` };
  },
  async swarm_secret_exists(params, ctx) {
    const name = p.str(params, "name");
    const r = await ctx.exec(["docker", "secret", "inspect", name]);
    return r.exitCode === 0 ? { passed: true } : missing("secret", name);
  },
  async registry_has_tag(params, ctx) {
    const reg = p.str(params, "registry");
    const repo = p.str(params, "repository");
    const r = await ctx.exec(["curl", "-s", "--max-time", "5", `http://${reg}/v2/${repo}/tags/list`]);
    try {
      const tags: string[] = JSON.parse(r.stdout).tags ?? [];
      return { passed: tags.includes(p.str(params, "tag")), observed: `tags: ${tags.join(", ") || "none"}` };
    } catch {
      return { passed: false, observed: `registry ${reg} did not answer for ${repo}` };
    }
  },
  async command_succeeds(params, ctx) {
    const timeout = typeof params.timeoutSec === "number" ? params.timeoutSec * 1000 : 30_000;
    const r = await ctx.sh(p.str(params, "command"), timeout);
    return { passed: r.exitCode === 0, observed: r.timedOut ? "check timed out" : undefined };
  },
};

/** Run all rules for one validation pass, sharing inspect results between rules. */
export async function validateDockerRules(exec: Exec, rules: RuleSpec[]): Promise<RuleResult[]> {
  const cache = new Map<string, Promise<unknown>>();
  const inspect = <T>(kind: string, args: string[]) => {
    const key = kind + ":" + args.join(" ");
    if (!cache.has(key)) {
      cache.set(
        key,
        exec(["docker", ...args]).then((r) => {
          if (r.exitCode !== 0) return null;
          try {
            return (JSON.parse(r.stdout) as T[])[0] ?? null;
          } catch {
            return null;
          }
        }),
      );
    }
    return cache.get(key) as Promise<T | null>;
  };
  const ctx: Ctx = {
    exec,
    sh: (script, timeoutMs) => exec(["bash", "-c", script], { timeoutMs: timeoutMs ?? 30_000 }),
    container: (name) => inspect<ContainerInspect>("c", ["container", "inspect", name]),
    image: (ref) => inspect<ImageInspect>("i", ["image", "inspect", ref]),
    network: (name) => inspect<NetworkInspect>("n", ["network", "inspect", name]),
  };

  // If the lab engine itself is down, say so once instead of failing every rule cryptically.
  const engine = await exec(["docker", "info", "--format", "{{.ServerVersion}}"], { timeoutMs: 8000 });
  const engineDown = engine.exitCode !== 0;

  const results: RuleResult[] = [];
  for (const rule of rules) {
    const v = validators[rule.type as DockerRuleType];
    if (!v) {
      results.push({ ruleId: rule.id, passed: false, error: `Unknown rule type ${rule.type}` });
      continue;
    }
    if (engineDown && !["file_exists", "file_contains", "command_succeeds"].includes(rule.type)) {
      results.push({ ruleId: rule.id, passed: false, observed: "The lab's Docker Engine is not running (see /var/log/dockerd.log)" });
      continue;
    }
    try {
      const r = await v(rule.params, ctx);
      results.push({ ruleId: rule.id, passed: r.passed, observed: r.passed ? undefined : r.observed });
    } catch (e) {
      results.push({ ruleId: rule.id, passed: false, error: (e as Error).message });
    }
  }
  return results;
}
