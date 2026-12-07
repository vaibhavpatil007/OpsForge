import { rule, type ScenarioSpec } from "../types";
import { IMG, apply, deploymentReady, field, sh, single, waitFor } from "./common";

/**
 * Second set of Kubernetes troubleshooting scenarios: immutable Jobs, probes
 * that fight slow starts, and quotas that silently block rollouts. Setup
 * creates the broken state; validation checks only the repaired cluster.
 */
export const k8sScenarios2: ScenarioSpec[] = [
  {
    context: "Release day. The database migration Job was applied by the pipeline twenty minutes ago and the deploy is still waiting for it to finish.",
    problem: "Job migrate (namespace release) never completes. Find out why, fix it without renaming the platform's Secret, and get the migration to run to completion.",
    resources: ["kubectl -n release get jobs,pods", "kubectl -n release describe pod -l job-name=migrate", "/root/lab/migrate.yaml"],
    solutionMd: `
1. \`kubectl -n release get pods\` → the Job's Pod is in **CreateContainerConfigError**; \`describe\` says *secret "db-creds" not found*.
2. \`kubectl -n release get secrets\` → the platform's Secret is **db-credentials**.
3. Fix the reference in migrate.yaml – but \`kubectl apply\` now fails: *spec.template: field is immutable*. A Job's Pod template can't change after creation.
4. Recreate the Job: \`kubectl -n release delete job migrate && kubectl apply -f migrate.yaml\` (or \`kubectl replace --force -f migrate.yaml\`).
5. \`kubectl -n release wait --for=condition=complete job/migrate\`, then \`kubectl -n release logs job/migrate\`.

**Takeaway:** CreateContainerConfigError = the container can't be *configured* (missing Secret/ConfigMap or key), so it never starts and has no logs – \`describe\` and events tell you why. Jobs are run-once objects: fix by recreating, and give them generated names (or \`ttlSecondsAfterFinished\`) in pipelines.
`,
    timeLimitMinutes: 15,
    lab: {
      slug: "scenario-k8s-job-secret",
      title: "The migration that never runs",
      kind: "SCENARIO",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 15,
      objective: "Get the release migration Job to complete.",
      conceptMd: "A Pod that references a missing Secret never starts; a Job's Pod template is immutable.",
      instructionsMd: "Job **migrate** in namespace **release** must complete successfully using the password from the existing Secret **db-credentials**. Don't create a Secret named `db-creds`. The manifest is in `/root/lab/migrate.yaml`.",
      environment: {
        cluster: single,
        files: {
          "migrate.yaml": `apiVersion: batch/v1
kind: Job
metadata:
  name: migrate
  namespace: release
spec:
  backoffLimit: 2
  template:
    spec:
      restartPolicy: Never
      containers:
        - name: migrate
          image: ${IMG.busybox}
          command: ["sh", "-c", "test -n \\"$DB_PASSWORD\\" || { echo 'DB_PASSWORD missing' >&2; exit 1; }; echo \\"connecting as $DB_USER to db.release\\"; sleep 3; echo 'migrations applied: 0042_add_invoices'"]
          env:
            - name: DB_USER
              value: app
            - name: DB_PASSWORD
              valueFrom:
                secretKeyRef:
                  name: db-creds
                  key: password
`,
        },
        setup: `kubectl create namespace release >/dev/null
kubectl -n release create secret generic db-credentials --from-literal=username=app --from-literal=password=Rel3ase-2026 >/dev/null
kubectl apply -f /root/lab/migrate.yaml >/dev/null`,
      },
      tasks: [
        {
          title: "Correct reference",
          description: "The Job reads DB_PASSWORD from db-credentials.",
          hint: "Pods that can't be configured have no logs – describe them.",
          rules: [
            field("job", "migrate", "release", "spec.template.spec.containers[0].env[name=DB_PASSWORD].valueFrom.secretKeyRef.name", "equals", "db-credentials", "migrate takes DB_PASSWORD from Secret db-credentials", "kubectl apply refuses to change a Job's template – what can you do instead?"),
            rule("k8s_resource_absent", { kind: "secret", name: "db-creds", namespace: "release" }, "No db-creds Secret was created as a workaround"),
          ],
        },
        {
          title: "Migrated",
          description: "The Job completed and logged the migration.",
          rules: [
            rule("k8s_job_succeeded", { name: "migrate", namespace: "release" }, "Job release/migrate succeeded"),
            sh("kubectl -n release logs job/migrate | grep -q 'migrations applied'", "The migration log shows the migrations were applied"),
          ],
        },
      ],
      skills: ["workloads", "secrets", "troubleshooting"],
    },
  },
  {
    context: "The ledger service got a cache warm-up step that makes it take about half a minute to start. Since that release it never comes up.",
    problem: "Deployment ledger (namespace ledger) restarts endlessly. Make it start reliably while keeping fast failure detection once it is running.",
    resources: ["kubectl -n ledger describe pod", "kubectl -n ledger get events --sort-by=.lastTimestamp", "kubectl -n ledger logs <pod> --previous"],
    solutionMd: `
1. \`kubectl -n ledger get pods\` → restarts climbing, then CrashLoopBackOff. Logs show only *warming caches* – the app never crashed by itself.
2. Events: *Liveness probe failed: connection refused* … *Container ledger failed liveness probe, will be restarted*.
3. The liveness probe starts checking immediately (\`initialDelaySeconds: 0\`, \`periodSeconds: 5\`, \`failureThreshold: 2\`) – the kubelet kills the container after ~10 s, long before the 30 s warm-up ends. Every restart starts the warm-up from zero.
4. Add a **startup probe**; liveness and readiness only begin once it succeeds:
   ~~~yaml
   startupProbe:
     httpGet: { path: /, port: 80 }
     periodSeconds: 5
     failureThreshold: 12   # up to 60 s to start
   ~~~
   \`kubectl -n ledger edit deploy ledger\` (or patch), and the rollout completes.

**Takeaway:** liveness answers "is it stuck?", not "has it started?". Use a startupProbe for slow starts instead of a huge \`initialDelaySeconds\` – that would also delay detection after every restart.
`,
    timeLimitMinutes: 15,
    lab: {
      slug: "scenario-k8s-liveness-slow-start",
      title: "Killed while warming up",
      kind: "SCENARIO",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 15,
      objective: "Let ledger finish starting without weakening its liveness check.",
      conceptMd: "Liveness probes restart containers that fail them – including ones that simply haven't started yet.",
      instructionsMd: "Deployment **ledger** in namespace **ledger** must run **2** ready replicas with **no restarts**. Keep its liveness probe strict: `periodSeconds` ≤ 10, `failureThreshold` ≤ 3 and `initialDelaySeconds` ≤ 5. Don't change the image or command.",
      environment: {
        cluster: single,
        setup: `kubectl create namespace ledger >/dev/null
${apply(`
apiVersion: apps/v1
kind: Deployment
metadata: { name: ledger, namespace: ledger }
spec:
  replicas: 2
  selector: { matchLabels: { app: ledger } }
  template:
    metadata: { labels: { app: ledger } }
    spec:
      containers:
        - name: ledger
          image: ${IMG.nginx}
          command: ["sh", "-c", "echo 'warming caches (about 30s)'; sleep 30; echo 'ready'; exec nginx -g 'daemon off;'"]
          ports: [{ containerPort: 80 }]
          readinessProbe:
            httpGet: { path: /, port: 80 }
            periodSeconds: 5
          livenessProbe:
            httpGet: { path: /, port: 80 }
            periodSeconds: 5
            failureThreshold: 2
`)}`,
      },
      tasks: [
        {
          title: "Strict liveness kept",
          description: "Liveness still detects hangs quickly.",
          rules: [
            field("deployment", "ledger", "ledger", "spec.template.spec.containers[0].livenessProbe", "exists", null, "ledger still has a liveness probe"),
            sh(
              "p=$(kubectl -n ledger get deploy ledger -o jsonpath='{.spec.template.spec.containers[0].livenessProbe.periodSeconds} {.spec.template.spec.containers[0].livenessProbe.failureThreshold} {.spec.template.spec.containers[0].livenessProbe.initialDelaySeconds}'); set -- $p; [ \"${1:-10}\" -le 10 ] && [ \"${2:-3}\" -le 3 ] && [ \"${3:-0}\" -le 5 ]",
              "Liveness: period ≤ 10 s, failureThreshold ≤ 3, initialDelay ≤ 5 s",
              "Make the start-up allowance somewhere other than the liveness probe.",
            ),
          ],
        },
        {
          title: "Starts reliably",
          description: "2 ready replicas, no restarts.",
          hint: "Which probe type exists exactly for slow starts?",
          rules: [
            field("deployment", "ledger", "ledger", "spec.template.spec.containers[0].startupProbe", "exists", null, "ledger has a startup probe"),
            deploymentReady("ledger", "ledger", 2),
            rule("k8s_restarts_max", { namespace: "ledger", selector: "app=ledger", max: 0 }, "The current ledger Pods have not restarted"),
          ],
        },
      ],
      skills: ["health-checks", "troubleshooting"],
    },
  },
  {
    context: "Team A got its own namespace with a resource budget last week. Their new catalog service was deployed this morning – the Deployment exists, but there isn't a single Pod.",
    problem: "Deployment catalog (namespace team-a) shows 0/3 ready and no Pods at all. Get all 3 replicas running inside the team's existing budget.",
    resources: ["kubectl -n team-a get deploy,rs,pods", "kubectl -n team-a describe rs", "kubectl -n team-a describe resourcequota"],
    solutionMd: `
1. No Pods, so nothing to describe – look one level up: \`kubectl -n team-a describe rs -l app=catalog\` → *FailedCreate: … forbidden: failed quota: team-a-quota: must specify limits.cpu, limits.memory, requests.cpu, requests.memory*.
2. A ResourceQuota on compute resources makes requests/limits **mandatory** for every new Pod.
3. \`kubectl -n team-a describe resourcequota\` → search already uses 500m/512Mi of requests and 1/1Gi of limits. Remaining: **500m / 512Mi requests, 1 CPU / 1Gi limits** – for three replicas.
4. Give catalog resources that fit, e.g. requests \`100m\`/\`128Mi\`, limits \`200m\`/\`256Mi\` (×3 = 300m/384Mi and 600m/768Mi):
   \`kubectl -n team-a set resources deploy/catalog --requests=cpu=100m,memory=128Mi --limits=cpu=200m,memory=256Mi\`
   A LimitRange with defaults also works – as long as the defaults fit three replicas.

**Takeaway:** quota rejections happen at Pod **creation**, so they surface on the ReplicaSet, not on Pods. Pair every compute quota with a LimitRange that sets sensible defaults.
`,
    timeLimitMinutes: 20,
    lab: {
      slug: "scenario-k8s-quota-blocked",
      title: "A Deployment without Pods",
      kind: "SCENARIO",
      difficulty: "MEDIUM",
      stage: "ADVANCED",
      estimatedMinutes: 20,
      objective: "Run catalog within team A's resource quota.",
      conceptMd: "Compute quotas reject Pods without requests/limits – and the rejection is recorded on the ReplicaSet.",
      instructionsMd: "Deployment **catalog** in namespace **team-a** must have **3** ready replicas. Don't change ResourceQuota **team-a-quota**, and keep **search** running with its current resources.",
      environment: {
        cluster: single,
        setup: `kubectl create namespace team-a >/dev/null
${apply(`
apiVersion: v1
kind: ResourceQuota
metadata: { name: team-a-quota, namespace: team-a }
spec:
  hard:
    requests.cpu: "1"
    requests.memory: 1Gi
    limits.cpu: "2"
    limits.memory: 2Gi
    pods: "10"
---
apiVersion: apps/v1
kind: Deployment
metadata: { name: search, namespace: team-a }
spec:
  replicas: 1
  selector: { matchLabels: { app: search } }
  template:
    metadata: { labels: { app: search } }
    spec:
      containers:
        - name: search
          image: ${IMG.redis}
          resources:
            requests: { cpu: 500m, memory: 512Mi }
            limits: { cpu: "1", memory: 1Gi }
`)}
${waitFor("search", "team-a")}
${apply(`
apiVersion: apps/v1
kind: Deployment
metadata: { name: catalog, namespace: team-a }
spec:
  replicas: 3
  selector: { matchLabels: { app: catalog } }
  template:
    metadata: { labels: { app: catalog } }
    spec:
      containers:
        - name: catalog
          image: ${IMG.nginx}
`)}`,
      },
      tasks: [
        {
          title: "Budget unchanged",
          description: "Quota and search untouched.",
          rules: [
            field("resourcequota", "team-a-quota", "team-a", 'spec.hard["requests.cpu"]', "quantity", "1", "Quota requests.cpu is still 1"),
            field("resourcequota", "team-a-quota", "team-a", 'spec.hard["requests.memory"]', "quantity", "1Gi", "Quota requests.memory is still 1Gi"),
            field("resourcequota", "team-a-quota", "team-a", 'spec.hard["limits.cpu"]', "quantity", "2", "Quota limits.cpu is still 2"),
            field("resourcequota", "team-a-quota", "team-a", 'spec.hard["limits.memory"]', "quantity", "2Gi", "Quota limits.memory is still 2Gi"),
            field("deployment", "search", "team-a", "spec.template.spec.containers[0].resources.requests.memory", "quantity", "512Mi", "search keeps its 512Mi memory request"),
            deploymentReady("search", "team-a", 1),
          ],
        },
        {
          title: "catalog running",
          description: "3 ready replicas inside the quota.",
          hint: "With no Pods to describe, look at the ReplicaSet's events.",
          rules: [deploymentReady("catalog", "team-a", 3, "kubectl -n team-a describe rs -l app=catalog – and check what is left in the quota.")],
        },
      ],
      skills: ["resource-management", "troubleshooting"],
    },
  },
];
