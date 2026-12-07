#!/usr/bin/env node
/**
 * Builds the Kubernetes lab image (dockerlab/lab-k8s).
 *
 *   npm run lab:image:k8s              build (reuses downloaded image archives)
 *   npm run lab:image:k8s -- --refresh re-download the preloaded images
 *   npm run lab:image:k8s -- --no-preload  skip preloading (labs then pull at start)
 *
 * Steps:
 *   1. Make sure the Docker lab image exists (the Kubernetes image extends it).
 *   2. Save the k3s node image and a few common workload images into cache/
 *      so every lab starts without pulling hundreds of MB from Docker Hub.
 *   3. docker build.
 *
 * Versions can be overridden with environment variables: K3S_TAG,
 * KUBECTL_VERSION, K3D_VERSION, HELM_VERSION.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../..");
const cache = join(here, "cache");

const V = {
  K3S_TAG: process.env.K3S_TAG ?? "v1.35.11-k3s1",
  KUBECTL_VERSION: process.env.KUBECTL_VERSION ?? "v1.35.11",
  K3D_VERSION: process.env.K3D_VERSION ?? "v5.8.3",
  HELM_VERSION: process.env.HELM_VERSION ?? "v4.2.0",
};
const BASE = "dockerlab/lab-docker:latest";
const TARGET = process.env.K8S_LAB_IMAGE ?? "dockerlab/lab-k8s:latest";

/** Images the labs use. Keep this list in sync with the curriculum (check-content warns on others). */
export const WORKLOAD_IMAGES = ["nginx:1.27-alpine", "nginx:1.28-alpine", "busybox:1.37", "redis:7.4-alpine"];
const NODE_IMAGES = [`rancher/k3s:${V.K3S_TAG}`, `ghcr.io/k3d-io/k3d-tools:${V.K3D_VERSION.replace(/^v/, "")}`];

const args = new Set(process.argv.slice(2));

function run(cmd, argv, { allowFail = false, quiet = false } = {}) {
  if (!quiet) console.log(`$ ${cmd} ${argv.join(" ")}`);
  const r = spawnSync(cmd, argv, { stdio: quiet ? "pipe" : "inherit", cwd: root, shell: false });
  if (r.error) throw r.error;
  if (r.status !== 0 && !allowFail) {
    console.error(`\n✖ ${cmd} ${argv[0]} failed (exit ${r.status})`);
    process.exit(r.status ?? 1);
  }
  return r.status === 0;
}

function imageExists(ref) {
  return spawnSync("docker", ["image", "inspect", ref], { stdio: "ignore" }).status === 0;
}

/** docker save, retrying with --platform for multi-platform images in the containerd image store. */
function save(file, images) {
  if (run("docker", ["save", "-o", file, ...images], { allowFail: true })) return true;
  const arch = process.arch === "arm64" ? "arm64" : "amd64";
  console.log(`  retrying with --platform linux/${arch}`);
  return run("docker", ["save", "--platform", `linux/${arch}`, "-o", file, ...images], { allowFail: true });
}

function preload(name, images) {
  const file = join(cache, name);
  if (existsSync(file) && !args.has("--refresh")) {
    console.log(`✓ ${name} already present (${Math.round(statSync(file).size / 1e6)} MB) – use --refresh to re-download`);
    return;
  }
  for (const img of images) run("docker", ["pull", img]);
  if (!save(file, images)) {
    rmSync(file, { force: true });
    console.warn(`⚠ could not save ${name}; labs will pull these images at start instead:\n  ${images.join("\n  ")}`);
  }
}

if (!run("docker", ["version", "--format", "{{.Server.Version}}"], { allowFail: true, quiet: true })) {
  console.error("✖ Docker Engine is not reachable. Start Docker Desktop (or dockerd) and try again.");
  process.exit(1);
}

if (!imageExists(BASE)) {
  console.log(`Base image ${BASE} not found – building it first`);
  run("docker", ["build", "-t", BASE, "infra/lab-images/docker"]);
}

mkdirSync(cache, { recursive: true });
if (args.has("--no-preload")) {
  console.log("Skipping image preload (--no-preload)");
} else {
  preload("node-images.tar", NODE_IMAGES);
  preload("workload-images.tar", WORKLOAD_IMAGES);
}

run("docker", [
  "build",
  ...Object.entries(V).flatMap(([k, v]) => ["--build-arg", `${k}=${v}`]),
  "--build-arg",
  `BASE_IMAGE=${BASE}`,
  "-t",
  TARGET,
  "infra/lab-images/kubernetes",
]);
console.log(`\n✓ Built ${TARGET} (k3s ${V.K3S_TAG}, kubectl ${V.KUBECTL_VERSION}, helm ${V.HELM_VERSION}, k3d ${V.K3D_VERSION})`);
