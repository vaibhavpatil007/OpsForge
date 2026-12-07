import { describe, expect, it } from "vitest";
import { normalizeRef } from "../src/providers/docker/validators";
import { actionToArgv } from "../src/providers/docker/resources";

describe("normalizeRef", () => {
  it.each([
    ["nginx", "nginx:latest"],
    ["docker.io/library/nginx:1.27", "nginx:1.27"],
    ["localhost:5000/team/app", "localhost:5000/team/app:latest"],
    ["nginx:1.27-alpine@sha256:abc", "nginx:1.27-alpine"],
  ])("%s → %s", (input, out) => expect(normalizeRef(input)).toBe(out));
});

describe("actionToArgv", () => {
  it("builds argv arrays (no shell)", () => {
    expect(actionToArgv({ type: "network.create", name: "app-net", internal: true, subnet: "10.1.0.0/24" })).toEqual(["docker", "network", "create", "--internal", "--subnet", "10.1.0.0/24", "app-net"]);
    expect(actionToArgv({ type: "network.connect", network: "n", container: "c", alias: "db" })).toEqual(["docker", "network", "connect", "--alias", "db", "n", "c"]);
    expect(actionToArgv({ type: "container.remove", name: "web" })).toEqual(["docker", "rm", "-f", "web"]);
  });
  it("rejects names that could smuggle flags or shell syntax", () => {
    expect(() => actionToArgv({ type: "container.stop", name: "--all" })).toThrow();
    expect(() => actionToArgv({ type: "network.create", name: "x; rm -rf /" })).toThrow();
    expect(() => actionToArgv({ type: "network.create", name: "ok", subnet: "1.2.3.4/24 --opt" })).toThrow();
  });
});
