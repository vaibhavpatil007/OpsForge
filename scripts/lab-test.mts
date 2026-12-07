/**
 * End-to-end test for labs: provisions a lab container the way the API does
 * (Docker-in-Docker, plus a k3s cluster for Kubernetes labs), writes the lab
 * files, runs its setup, validates (expect failures), applies the reference
 * solution from scripts/lab-solutions/<slug>.fix.sh, then validates again and
 * expects every rule to pass.
 *
 *   npm run lab:test -- <slug> [<slug>...]      test specific labs
 *   npm run lab:test -- --all                   every lab that has a reference solution
 *
 * Needs Docker running and the lab images built (npm run lab:image, npm run lab:image:k8s).
 * Set KEEP=1 to keep the lab container for inspection.
 */
import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { domainContents, type LabSpec } from "../packages/curriculum/src/index.ts";
import { validateDockerRules } from "../apps/api/src/providers/docker/validators.ts";
import { validateK8sRules } from "../apps/api/src/providers/kubernetes/validators.ts";
import { clusterArgs } from "../apps/api/src/providers/kubernetes/cluster-args.ts";

const SOLUTIONS = join(dirname(fileURLToPath(import.meta.url)), "lab-solutions");
type R = { exitCode: number; stdout: string; stderr: string; timedOut: boolean };

function run(cmd: string, args: string[], opts: { stdin?: string; timeoutMs?: number } = {}): Promise<R> {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "", stderr = "", timedOut = false;
    const t = setTimeout(() => { timedOut = true; p.kill("SIGKILL"); }, opts.timeoutMs ?? 60_000);
    p.stdout.on("data", (d) => (stdout += d));
    p.stderr.on("data", (d) => (stderr += d));
    p.on("close", (code) => { clearTimeout(t); resolve({ exitCode: code ?? -1, stdout, stderr, timedOut }); });
    p.stdin.end(opts.stdin ?? "");
  });
}

const labs = new Map<string, { lab: LabSpec; k8s: boolean }>();
for (const c of domainContents)
  for (const l of [...c.modules.flatMap((m) => m.labs), ...c.scenarios.map((s) => s.lab), ...c.projects.map((p) => p.lab)])
    labs.set(l.slug, { lab: l, k8s: c.domainSlug === "kubernetes" });

const script = (slug: string, kind: "fix" | "pre") => {
  const f = join(SOLUTIONS, `${slug}.${kind}.sh`);
  return existsSync(f) ? readFileSync(f, "utf8") : null;
};

async function test(slug: string): Promise<boolean> {
  const entry = labs.get(slug);
  if (!entry) throw new Error(`unknown lab "${slug}"`);
  const fix = script(slug, "fix");
  if (!fix) throw new Error(`no reference solution: create scripts/lab-solutions/${slug}.fix.sh`);
  const { lab, k8s } = entry;
  const name = `labtest-${slug}`.slice(0, 60);
  const log = (...a: unknown[]) => console.log(`[${slug}]`, ...a);
  const exec = (cmd: string[], opts: { timeoutMs?: number; env?: Record<string, string>; stdin?: string } = {}) =>
    run("docker", ["exec", "-i", "-w", "/root/lab", ...Object.entries(opts.env ?? {}).flatMap(([k, v]) => ["-e", `${k}=${v}`]), name, ...cmd], opts);
  const bash = (s: string) => exec(["bash", "-c", s], { timeoutMs: 600_000 });
  const rules = lab.tasks.flatMap((t, ti) => t.rules.map((r, ri) => ({ id: `${ti}.${ri}`, ...r })));
  const validate = () => (k8s ? validateK8sRules(exec, rules as never) : validateDockerRules(exec, rules as never));
  const report = (res: { ruleId: string; passed: boolean; observed?: string; error?: string }[]) =>
    res.map((x) => `${x.passed ? "PASS" : "FAIL"} ${rules.find((r) => r.id === x.ruleId)?.description}${x.passed ? "" : ` – ${x.observed ?? x.error ?? ""}`}`).join("\n    ");

  await run("docker", ["rm", "-f", "-v", name]);
  const mem = k8s ? "4096m" : "2048m";
  const image = k8s ? process.env.K8S_LAB_IMAGE ?? "dockerlab/lab-k8s:latest" : process.env.LAB_IMAGE ?? "dockerlab/lab-docker:latest";
  const c = await run("docker", ["run", "-d", "--privileged", "--init", "--name", name, "--hostname", "lab", "-e", "DOCKER_TLS_CERTDIR=", "--memory", mem, "--memory-swap", mem, image]);
  if (c.exitCode) throw new Error(c.stderr.trim());
  try {
    for (let i = 0; i < 90 && (await exec(["docker", "info"], { timeoutMs: 5000 })).exitCode; i++) await new Promise((r) => setTimeout(r, 1000));
    if (k8s) {
      const cr = await exec(clusterArgs(lab.environment ?? {}), { timeoutMs: 8 * 60_000 });
      if (cr.exitCode) throw new Error(`cluster did not start: ${(cr.stdout + cr.stderr).trim().slice(-500)}`);
    }
    for (const [rel, content] of Object.entries(lab.environment?.files ?? {}))
      await exec(["sh", "-c", 'mkdir -p "$(dirname "$F")" && cat > "$F"'], { env: { F: `/root/lab/${rel}` }, stdin: content });
    if (lab.environment?.setup?.trim()) {
      const s = await bash("set -e\n" + lab.environment.setup);
      if (s.exitCode) throw new Error(`setup failed (exit ${s.exitCode}): ${(s.stdout + s.stderr).trim().slice(-600)}`);
    }
    const pre = script(slug, "pre");
    if (pre) log("broken state:\n" + (await bash(pre)).stdout.trim().slice(-800));
    const before = await validate();
    log(`before the fix: ${before.filter((x) => x.passed).length}/${before.length} pass\n    ${report(before)}`);
    const f = await bash(fix);
    if (f.exitCode) log(`solution exited with ${f.exitCode}: ${(f.stdout + f.stderr).trim().slice(-400)}`);
    let after = await validate();
    for (let i = 0; i < 18 && after.some((x) => !x.passed); i++) {
      await new Promise((r) => setTimeout(r, 10_000));
      after = await validate();
    }
    const ok = after.every((x) => x.passed);
    log(`after the fix: ${after.filter((x) => x.passed).length}/${after.length} pass ${ok ? "OK" : "FAILED"}\n    ${report(after)}`);
    if (before.every((x) => x.passed)) log("WARNING: every rule already passed before the fix – the checks don't detect the broken state.");
    return ok;
  } finally {
    if (!process.env.KEEP) await run("docker", ["rm", "-f", "-v", name], { timeoutMs: 120_000 });
  }
}

const args = process.argv.slice(2);
const slugs = args.includes("--all") ? readdirSync(SOLUTIONS).filter((f) => f.endsWith(".fix.sh")).map((f) => f.replace(/\.fix\.sh$/, "")) : args;
if (!slugs.length) {
  console.error("usage: npm run lab:test -- <slug> [<slug>...] | --all");
  process.exit(2);
}
let failed = 0;
for (const slug of slugs) {
  try {
    if (!(await test(slug))) failed++;
  } catch (e) {
    failed++;
    console.error(`[${slug}] ERROR ${(e as Error).message}`);
  }
}
console.log(`\n${slugs.length - failed}/${slugs.length} labs passed`);
process.exit(failed ? 1 : 0);
