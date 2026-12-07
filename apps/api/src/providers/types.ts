/**
 * Technology-independent execution provider contract.
 *
 * The lab management service only talks to this interface. Docker labs are
 * served by the Docker provider, Kubernetes labs by the Kubernetes provider (a
 * private k3s cluster per session); a Terraform provider would add a CLI workspace, and so on – each implementing
 * the same operations so lab lifecycle, terminal gateway and validation flow are
 * shared.
 */

export type IsolationTier = "standard" | "vm";

export interface ProviderCapabilities {
  tiers: IsolationTier[];
  terminal: boolean;
  fileAccess: boolean;
  /** Can describe the environment's resources (containers, networks… or pods, services…). */
  resourceInspection: boolean;
}

export interface EnvironmentSpec {
  setup?: string;
  files?: Record<string, string>;
  tier?: IsolationTier;
  /** Kubernetes labs: cluster to create before files and setup. */
  cluster?: { profile: "single" | "multi"; agents?: number; ingress?: boolean; etcd?: boolean };
}

export interface ProvisionRequest {
  sessionId: string;
  userId: string;
  labSlug: string;
  environment: EnvironmentSpec;
  onProgress?: (message: string) => void;
}

/** Opaque pointer to a provisioned environment, persisted in LabEnvironment. */
export interface EnvironmentHandle {
  externalId: string;
  workerHost: string;
  metadata: Record<string, unknown>;
}

export type EnvironmentState = "running" | "stopped" | "missing" | "error";

export interface EnvironmentStatus {
  state: EnvironmentState;
  detail?: string;
}

export interface ResourceStats {
  cpuPercent: number;
  memoryUsedBytes: number;
  memoryLimitBytes: number;
  storageUsedBytes: number | null;
  storageTotalBytes: number | null;
  pids: number | null;
}

export interface ExecResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}

export interface ExecOptions {
  timeoutMs?: number;
  env?: Record<string, string>;
  stdin?: string;
}

export interface TerminalSession {
  write(data: string | Buffer): void;
  resize(cols: number, rows: number): Promise<void>;
  onData(cb: (chunk: Buffer) => void): void;
  onExit(cb: () => void): void;
  close(): void;
}

export interface RuleSpec {
  id: string;
  type: string;
  params: Record<string, unknown>;
  description: string;
  failureHint?: string | null;
  weight: number;
}

export interface RuleResult {
  ruleId: string;
  passed: boolean;
  /** What was actually observed – shown to the learner on failure. */
  observed?: string;
  error?: string;
}

export interface ExecutionProvider {
  readonly key: string;
  readonly capabilities: ProviderCapabilities;

  /** Create, start and prepare an environment (including setup). */
  provision(req: ProvisionRequest): Promise<EnvironmentHandle>;
  start(h: EnvironmentHandle): Promise<void>;
  stop(h: EnvironmentHandle): Promise<void>;
  /** Discard all state and return a fresh environment for the same lab. */
  reset(h: EnvironmentHandle, req: ProvisionRequest): Promise<EnvironmentHandle>;
  status(h: EnvironmentHandle): Promise<EnvironmentStatus>;
  stats(h: EnvironmentHandle): Promise<ResourceStats>;
  openTerminal(h: EnvironmentHandle, opts: { cols: number; rows: number }): Promise<TerminalSession>;
  exec(h: EnvironmentHandle, cmd: string[], opts?: ExecOptions): Promise<ExecResult>;
  readFile(h: EnvironmentHandle, path: string): Promise<string>;
  writeFile(h: EnvironmentHandle, path: string, content: string): Promise<void>;
  /** Validate rules against live state. */
  validate(h: EnvironmentHandle, rules: RuleSpec[]): Promise<RuleResult[]>;
  /** Provider-specific description of what exists in the environment (for UI playgrounds). */
  inspectResources(h: EnvironmentHandle): Promise<unknown>;
  /** Details for one resource, e.g. ("image-history", "nginx:alpine") or ("container-logs", "web"). */
  resourceDetail?(h: EnvironmentHandle, kind: string, id: string, opts?: Record<string, string>): Promise<unknown>;
  /** Explicit user-initiated action from a playground; returns the equivalent CLI command. */
  performAction?(h: EnvironmentHandle, action: unknown): Promise<{ command: string; exitCode: number; output: string }>;
  destroy(h: EnvironmentHandle): Promise<void>;
  /** Every environment this provider manages, for orphan cleanup. */
  listManaged(): Promise<{ handle: EnvironmentHandle; sessionId: string }[]>;
  /** Startup self-check, e.g. engine reachable and lab image present. */
  healthCheck(): Promise<{ ok: boolean; detail: string }>;
}
