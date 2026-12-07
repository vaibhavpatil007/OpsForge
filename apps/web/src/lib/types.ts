export type Stage = "BEGINNER" | "INTERMEDIATE" | "ADVANCED" | "EXPERT";
export type Difficulty = "EASY" | "MEDIUM" | "HARD" | "EXPERT";
export type LabKind = "LAB" | "SCENARIO" | "PROJECT" | "ASSESSMENT";
export type ProgressStatus = "NOT_STARTED" | "IN_PROGRESS" | "COMPLETED";
export type SessionStatus = "PROVISIONING" | "STARTING" | "RUNNING" | "STOPPED" | "EXPIRED" | "FAILED" | "DESTROYED";

export interface Me {
  id: string;
  email: string;
  role: "LEARNER" | "ADMIN";
  displayName: string;
  theme: "dark" | "light";
  bio: string;
}

export interface Session {
  id: string;
  status: SessionStatus;
  statusMessage: string | null;
  lab?: { slug: string; title: string; kind: LabKind };
  providerKey: string;
  startedAt: string;
  readyAt: string | null;
  expiresAt: string;
  endedAt: string | null;
  durationSec: number;
  remainingSec: number;
}

export interface LabSummary {
  slug: string;
  title: string;
  kind: LabKind;
  difficulty: Difficulty;
  stage: Stage;
  estimatedMinutes: number;
  objective: string;
  module: { slug: string; title: string; levelNumber: number } | null;
  domain: { slug: string; name: string };
  tasks: number;
  problem: string | null;
  timeLimitMinutes: number | null;
  project: { slug: string; summary: string } | null;
  tier: string;
  progress: { status: ProgressStatus; bestScore: number; attempts: number };
}

export interface LabDetail {
  slug: string;
  title: string;
  kind: LabKind;
  difficulty: Difficulty;
  stage: Stage;
  estimatedMinutes: number;
  objective: string;
  conceptMd: string;
  instructionsMd: string;
  tier: string;
  domain: { slug: string; name: string };
  module: { slug: string; title: string; levelNumber: number; pathSlug: string } | null;
  tasks: { order: number; title: string; description: string; expectedOutcome: string | null; hasHint: boolean; checks: string[] }[];
  scenario: { context: string; problem: string; resources: string[]; timeLimitMinutes: number } | null;
  project: { slug: string; title: string; summary: string; requirementsMd: string; architecture: string; evaluationMd: string } | null;
  skills: string[];
  relatedCommands: { slug: string; command: string; syntax: string }[];
  progress: { status: ProgressStatus; bestScore: number; attempts: number; hintsUsed: number; completedAt: string | null };
}

export interface ValidationReport {
  id: string;
  passed: boolean;
  score: number;
  maxScore: number;
  tasks: { order: number; title: string; passed: boolean; checks: { id: string; description: string; passed: boolean; observed: string | null; hint: string | null; error: string | null }[] }[];
  firstCompletion: boolean;
  newAchievements: { slug: string; title: string }[];
  completionMd: string | null;
  at: string;
}

export interface ResourceStats {
  cpuPercent: number;
  memoryUsedBytes: number;
  memoryLimitBytes: number;
  storageUsedBytes: number | null;
  storageTotalBytes: number | null;
  pids: number | null;
}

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

export interface DashboardTrack {
  slug: string;
  name: string;
  pathSlug: string | null;
  pathTitle: string | null;
  completed: number;
  total: number;
  modulesCompleted: number;
  modules: number;
  currentLevel: string | null;
  nextLevel: { title: string; metCount: number; total: number } | null;
}

export interface Dashboard {
  tracks: DashboardTrack[];
  overall: { completed: number; total: number };
  currentLevel: string | null;
  nextLevel: { title: string; metCount: number; total: number } | null;
  stages: { stage: Stage; total: number; completed: number }[];
  modules: { id: string; slug: string; title: string; stage: Stage; levelNumber: number; totalLabs: number; completedLabs: number; completed: boolean; domain: { slug: string; name: string }; path: { slug: string; title: string } }[];
  labHours: number;
  challengesCompleted: number;
  projectsCompleted: number;
  streak: { current: number; longest: number; activeDays: string[] };
  proficiency: { slug: string; name: string; domain: string; points: number; max: number; percent: number }[];
  recentActivity: { id: string; lab: { slug: string; title: string; kind: LabKind }; passed: boolean; score: number; at: string }[];
  recommended: { slug: string; title: string; kind: LabKind; module: string | null; estimatedMinutes: number; difficulty: Difficulty } | null;
  achievements: { slug: string; title: string; description: string; earnedAt: string }[];
}

export interface Assessment {
  slug: string;
  title: string;
  skillLevel: string;
  description: string;
  domain: string;
  domainSlug: string;
  requirements: { label: string; met: boolean; progress: string }[];
  met: boolean;
  metCount: number;
  certificate: { verificationCode: string; issuedAt: string } | null;
}

export interface CommandRef {
  id: string;
  slug: string;
  category: string;
  command: string;
  syntax: string;
  description: string;
  parameters: { flag: string; description: string }[];
  examples: { command: string; description: string }[];
  expectedOutput: string | null;
  relatedLabs: string[];
  bookmarked: boolean;
  domain: { slug: string; name: string };
}

export interface Domain {
  slug: string;
  name: string;
  category: string;
  description: string;
  status: "AVAILABLE" | "COMING_SOON" | "DISABLED";
  paths: { slug: string; title: string }[];
  stats: { modules: number; labs: number; completed: number } | null;
}

// ───────────── Interview preparation ─────────────

export type QuestionFormat = "MULTIPLE_CHOICE" | "EXPLAIN_OUTPUT" | "TROUBLESHOOTING" | "SCENARIO" | "COMMAND_LINE" | "CONFIG_DEBUG" | "ARCHITECTURE" | "PERFORMANCE" | "SECURITY" | "INCIDENT";
export type InterviewLevel = "BEGINNER" | "INTERMEDIATE" | "ADVANCED" | "SENIOR";

export interface SourceRef {
  title: string;
  url: string;
  publisher: string;
  retrievedAt?: string;
  role?: string;
}

export interface InterviewQuestion {
  slug: string;
  title: string;
  format: QuestionFormat;
  difficulty: Difficulty;
  level: InterviewLevel;
  category: string;
  topics: string[];
  scenarioMd: string;
  promptMd: string;
  options: { id: string; text: string }[] | null;
  hints: string[];
  timeMinutes: number;
  practicalLabSlug: string | null;
  relatedLabSlugs: string[];
  sources: SourceRef[];
  origin: "ORIGINAL" | "ADAPTED_FROM_SOURCE" | "AI_DRAFT";
  weekKey: string | null;
  publishedAt: string | null;
  attempted?: boolean;
  bestScore?: number | null;
  solution?: { correctOptionId: string | null; referenceAnswerMd: string; explanationMd: string; keyPoints: string[] };
}

export interface Evaluation {
  score: number;
  verdict: "correct" | "partial" | "incorrect";
  evaluator: "mcq" | "rubric" | "ai";
  covered: string[];
  missing: string[];
  incorrect: string[];
  feedback: string;
  improvedAnswerMd: string | null;
}

export interface AttemptResult {
  attemptId: string;
  evaluation: Evaluation;
  question: InterviewQuestion;
  suggestedLabs: { slug: string; title: string; kind: LabKind }[];
  finished?: boolean;
}

export interface InterviewProgress {
  answered: number;
  attempts: number;
  averageScore: number | null;
  topics: { topic: string; average: number; answered: number }[];
  formats: { format: QuestionFormat; average: number; answered: number }[];
  weakTopics: { topic: string; average: number; answered: number }[];
  reviewQuestions: { slug: string; title: string; score: number }[];
  recommendedLabs: { slug: string; title: string; kind: LabKind }[];
  weeklyParticipation: number;
  recent: { slug: string; title: string; score: number; mode: string; at: string }[];
  sessions: { id: string; level: InterviewLevel; status: string; questions: number; answered: number; average: number | null; startedAt: string }[];
}

// ── Kubernetes lab state (mirrors apps/api/src/providers/kubernetes/resources.ts) ──
export interface K8sNode {
  name: string;
  roles: string[];
  ready: boolean;
  unschedulable: boolean;
  ip: string | null;
  kubeletVersion: string;
  taints: string[];
  labels: Record<string, string>;
  allocatable: { cpu: string; memory: string; pods: string };
  conditions: { type: string; status: string }[];
}
export interface K8sContainer {
  name: string;
  image: string;
  ready: boolean;
  restarts: number;
  state: string;
  reason: string | null;
  lastTermination: string | null;
}
export interface K8sPod {
  namespace: string;
  name: string;
  phase: string;
  status: string;
  ready: string;
  restarts: number;
  node: string | null;
  ip: string | null;
  owner: { kind: string; name: string } | null;
  labels: Record<string, string>;
  containers: K8sContainer[];
  createdAt: string;
  terminating: boolean;
}
export interface K8sWorkload {
  kind: "Deployment" | "StatefulSet" | "DaemonSet" | "ReplicaSet" | "Job" | "CronJob";
  namespace: string;
  name: string;
  desired: number;
  ready: number;
  updated: number;
  available: number;
  images: string[];
  selector: Record<string, string>;
  revision: string | null;
  owner: { kind: string; name: string } | null;
  detail: string | null;
}
export interface K8sService {
  namespace: string;
  name: string;
  type: string;
  clusterIP: string | null;
  ports: { name: string | null; port: number; targetPort: string; nodePort: number | null; protocol: string }[];
  selector: Record<string, string>;
  readyEndpoints: number;
  notReadyEndpoints: number;
  endpointPods: string[];
}
export interface K8sResources {
  cluster: { up: boolean; version: string | null; error?: string; nodes: number };
  nodes: K8sNode[];
  namespaces: { name: string; phase: string; labels: Record<string, string> }[];
  pods: K8sPod[];
  workloads: K8sWorkload[];
  services: K8sService[];
  ingresses: { namespace: string; name: string; className: string | null; rules: { host: string; paths: { path: string; service: string; port: string }[] }[] }[];
  pvcs: { namespace: string; name: string; phase: string; volume: string | null; capacity: string | null; storageClass: string | null; accessModes: string[] }[];
  pvs: { name: string; phase: string; capacity: string | null; claim: string | null; reclaimPolicy: string }[];
  configMaps: { namespace: string; name: string; keys: string[] }[];
  secrets: { namespace: string; name: string; type: string; keys: string[] }[];
  networkPolicies: { namespace: string; name: string; podSelector: Record<string, string>; policyTypes: string[] }[];
  hpas: { namespace: string; name: string; target: string; min: number; max: number; current: number; desired: number; metrics: string }[];
  serviceAccounts: { namespace: string; name: string }[];
  roleBindings: { namespace: string | null; name: string; role: string; subjects: string[] }[];
  events: { namespace: string; type: string; reason: string; object: string; message: string; count: number; lastSeen: string | null }[];
  capturedAt: string;
}
