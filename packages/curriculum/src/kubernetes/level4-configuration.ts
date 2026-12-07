import { rule, type ModuleSpec } from "../types";
import { IMG, apply, deploymentReady, field, httpOk, sh, single, waitFor } from "./common";

const nginxHealthConf = `server {
    listen 80;
    server_name _;

    location / {
        root /usr/share/nginx/html;
        index index.html;
    }

    # TODO: answer GET /healthz with the plain text "ok" (status 200)
}
`;

export const k8sLevel4: ModuleSpec = {
  slug: "k8s-configuration",
  title: "Configuration, Secrets, Probes and Resources",
  summary: "Separate configuration from images, handle Secrets properly, tell Kubernetes when your app is alive and ready, and size containers with requests and limits.",
  stage: "INTERMEDIATE",
  levelNumber: 4,
  topics: ["ConfigMaps", "env and envFrom", "ConfigMap volumes", "Secrets", "Secret types", "Liveness probes", "Readiness probes", "Startup probes", "Requests and limits", "QoS classes", "OOMKilled", "CPU throttling"],
  lessons: [
    {
      slug: "k8s-configmaps-secrets",
      title: "ConfigMaps and Secrets",
      estimatedMinutes: 9,
      contentMd: `
## ConfigMaps
Non-secret configuration as key/value pairs or whole files.
~~~bash
kubectl create configmap app-config --from-literal=LOG_LEVEL=info --from-file=nginx.conf
~~~
Consume them three ways:
~~~yaml
env:
  - name: LOG_LEVEL
    valueFrom: { configMapKeyRef: { name: app-config, key: LOG_LEVEL } }
envFrom:
  - configMapRef: { name: app-config }          # every key becomes a variable
volumes:
  - name: conf
    configMap: { name: app-config }             # every key becomes a file
~~~
**Environment variables are read once, at container start** – after changing a ConfigMap, restart the workload (\`kubectl rollout restart\`). Mounted files are updated in place after a short delay (not with \`subPath\` mounts), but the app must re-read them.

## Secrets
Same API shape, for sensitive values: \`kubectl create secret generic db --from-literal=password=…\`.
- Values are **base64-encoded, not encrypted**. Anyone who can \`get secrets\` in the namespace can read them – restrict with RBAC.
- Enable **encryption at rest** for etcd in production, or use an external secret store (Vault, cloud secret managers, External Secrets Operator, Sealed Secrets for GitOps).
- Prefer mounting as files over env vars: env vars leak into crash dumps, \`/proc\`, and child processes.
- Types: \`Opaque\`, \`kubernetes.io/tls\`, \`kubernetes.io/dockerconfigjson\` (image pull secrets), \`kubernetes.io/service-account-token\`.
`,
    },
    {
      slug: "k8s-probes",
      title: "Liveness, readiness and startup probes",
      estimatedMinutes: 8,
      contentMd: `
| Probe | Question | On failure |
|---|---|---|
| **readiness** | Can this Pod take traffic *now*? | Removed from Service endpoints (not restarted) |
| **liveness** | Is the process stuck beyond recovery? | Container is **restarted** |
| **startup** | Has the app finished starting? | Liveness/readiness wait until it succeeds; failing it restarts |

~~~yaml
readinessProbe:
  httpGet: { path: /healthz, port: 80 }
  periodSeconds: 5
  failureThreshold: 3
livenessProbe:
  httpGet: { path: /healthz, port: 80 }
  initialDelaySeconds: 10
  periodSeconds: 10
~~~
Mechanisms: \`httpGet\` (2xx/3xx = success), \`tcpSocket\`, \`exec\` (exit 0), \`grpc\`.

**Pitfalls**
- A liveness probe that checks a *dependency* (database) turns a DB outage into a restart storm across every Pod. Liveness = "this process is broken"; readiness = "I can't serve right now".
- Too-short delays on slow-starting apps → CrashLoopBackOff from probe kills. Use a startup probe instead of a huge \`initialDelaySeconds\`.
- No readiness probe ⇒ Pods receive traffic the moment the container starts.
`,
    },
    {
      slug: "k8s-requests-limits",
      title: "Requests, limits and QoS",
      estimatedMinutes: 9,
      contentMd: `
~~~yaml
resources:
  requests: { cpu: 100m, memory: 128Mi }   # what the scheduler reserves
  limits:   { cpu: 500m, memory: 256Mi }   # what the kernel enforces
~~~
- **requests** decide *placement*: a Pod is scheduled only where the sum of requests fits a node's allocatable capacity. Unfittable requests ⇒ \`Pending\` with \`Insufficient cpu/memory\` events.
- **CPU limit** ⇒ throttling (slower, not killed). **Memory limit** ⇒ OOM kill (\`OOMKilled\`, exit 137) and a restart.
- \`100m\` = 0.1 CPU; \`Mi\` = mebibytes.

## QoS classes (who is evicted first under node pressure)
| Class | Condition |
|---|---|
| **Guaranteed** | every container has requests = limits for both CPU and memory |
| **Burstable** | at least one request or limit set, not Guaranteed |
| **BestEffort** | nothing set – evicted first |

Check with \`kubectl get pod <p> -o jsonpath='{.status.qosClass}'\`. Many teams set memory request = limit (predictable) and a CPU request without a CPU limit (avoid needless throttling).
`,
    },
  ],
  labs: [
    {
      slug: "k8s-configmap-env",
      title: "Configure an app with a ConfigMap",
      difficulty: "EASY",
      stage: "INTERMEDIATE",
      estimatedMinutes: 12,
      objective: "Create a ConfigMap and inject all of its keys as environment variables.",
      conceptMd: "envFrom turns every ConfigMap key into an environment variable; changes need a restart to be seen.",
      instructionsMd: `
1. In namespace **config-lab**, create ConfigMap **app-config** with \`APP_MODE=production\` and \`LOG_LEVEL=info\`.
2. Create Deployment **app** (1 replica, Pod label \`app=app\`, \`${IMG.busybox}\`, command \`sleep 1000000\`) that loads **all** keys of app-config as environment variables.
3. Verify with \`kubectl -n config-lab exec deploy/app -- env\`.
4. Change \`LOG_LEVEL\` to \`debug\`. Does the running container see it? Make it see it.
`,
      environment: { cluster: single, setup: "kubectl create namespace config-lab >/dev/null" },
      tasks: [
        { title: "ConfigMap", description: "app-config with both keys; LOG_LEVEL is debug in the end.", rules: [rule("k8s_configmap_key", { name: "app-config", namespace: "config-lab", key: "APP_MODE", equals: "production" }, "APP_MODE=production"), rule("k8s_configmap_key", { name: "app-config", namespace: "config-lab", key: "LOG_LEVEL", equals: "debug" }, "LOG_LEVEL=debug")] },
        {
          title: "Inject it",
          description: "Deployment app uses envFrom and sees the current values.",
          rules: [
            deploymentReady("app", "config-lab", 1),
            field("deployment", "app", "config-lab", "spec.template.spec.containers[0].envFrom[0].configMapRef.name", "equals", "app-config", "app loads app-config with envFrom"),
            rule("k8s_pod_exec", { namespace: "config-lab", selector: "app=app", command: ["printenv", "LOG_LEVEL"], contains: "debug" }, "The running container sees LOG_LEVEL=debug", "kubectl rollout restart deploy/app -n config-lab"),
          ],
        },
      ],
      skills: ["configuration"],
    },
    {
      slug: "k8s-configmap-volume",
      title: "Ship a config file with a ConfigMap volume",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 15,
      objective: "Replace a file inside a container image with one from a ConfigMap, without rebuilding the image.",
      conceptMd: "Each ConfigMap key becomes a file in the mounted directory.",
      instructionsMd: `
\`/root/lab/default.conf\` is the nginx server config for Deployment **gateway** (namespace **edge**), which currently runs stock nginx.

1. Complete the TODO: \`GET /healthz\` must return \`ok\` with status 200 (hint: \`return 200 'ok';\` inside a \`location = /healthz\` block).
2. Create ConfigMap **gateway-conf** from the file.
3. Mount it into **gateway** so the file ends up at \`/etc/nginx/conf.d/default.conf\`.
4. Check: \`kubectl -n edge exec deploy/gateway -- nginx -t\` and call \`/healthz\` through Service **gateway**.
`,
      environment: {
        cluster: single,
        files: { "default.conf": nginxHealthConf },
        setup: `kubectl create namespace edge >/dev/null
kubectl -n edge create deployment gateway --image=${IMG.nginx} --port=80 >/dev/null
kubectl -n edge expose deployment gateway --port=80 >/dev/null
${waitFor("gateway", "edge")}`,
      },
      tasks: [
        { title: "ConfigMap from file", description: "gateway-conf holds default.conf with a /healthz location.", rules: [rule("k8s_configmap_key", { name: "gateway-conf", namespace: "edge", key: "default.conf", contains: "/healthz" }, "gateway-conf contains default.conf with a /healthz location")] },
        {
          title: "Mount it",
          description: "nginx serves /healthz → ok.",
          rules: [
            deploymentReady("gateway", "edge"),
            field("deployment", "gateway", "edge", "spec.template.spec.volumes[0].configMap.name", "equals", "gateway-conf", "gateway mounts the gateway-conf ConfigMap"),
            httpOk("http://gateway.edge/healthz", "edge", "GET /healthz returns 200 ok", { status: 200, contains: "ok" }),
          ],
        },
      ],
      skills: ["configuration"],
    },
    {
      slug: "k8s-secrets",
      title: "Use Secrets for credentials",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 15,
      objective: "Store credentials in a Secret and consume them as a mounted file and a single env var.",
      conceptMd: "Secrets are base64-encoded objects protected by RBAC; mounting them as files is preferred over env vars.",
      instructionsMd: `
1. In namespace **payments**, create a generic Secret **db-credentials** with \`username=app\` and \`password=S3cure-Pa55\`.
2. Decode it to convince yourself it is *encoded*, not encrypted: \`kubectl -n payments get secret db-credentials -o jsonpath='{.data.password}' | base64 -d\`.
3. Create Deployment **ledger** (Pod label \`app=ledger\`, \`${IMG.busybox}\`, \`sleep 1000000\`) that:
   - gets **only** the username as env var \`DB_USER\` (secretKeyRef),
   - mounts the whole Secret read-only at \`/etc/db\` (so the password is the file \`/etc/db/password\`).
`,
      environment: { cluster: single, setup: "kubectl create namespace payments >/dev/null" },
      tasks: [
        { title: "Create the Secret", description: "db-credentials with both keys.", rules: [rule("k8s_secret_key", { name: "db-credentials", namespace: "payments", key: "username", equals: "app", type: "Opaque" }, "username is app"), rule("k8s_secret_key", { name: "db-credentials", namespace: "payments", key: "password", equals: "S3cure-Pa55" }, "password is set correctly")] },
        {
          title: "Consume it",
          description: "Env var for the user, file mount for the password.",
          rules: [
            deploymentReady("ledger", "payments", 1),
            field("deployment", "ledger", "payments", "spec.template.spec.containers[0].env[name=DB_USER].valueFrom.secretKeyRef.key", "equals", "username", "DB_USER comes from the Secret's username key"),
            rule("k8s_pod_exec", { namespace: "payments", selector: "app=ledger", command: ["cat", "/etc/db/password"], contains: "S3cure-Pa55" }, "/etc/db/password is mounted from the Secret"),
            rule("k8s_pod_exec", { namespace: "payments", selector: "app=ledger", command: ["sh", "-c", "env | grep -c S3cure-Pa55 || true"], contains: "0" }, "The password is not exposed as an environment variable"),
          ],
        },
      ],
      skills: ["configuration", "secrets", "security"],
    },
    {
      slug: "k8s-health-probes",
      title: "Add readiness and liveness probes",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 15,
      objective: "Make Kubernetes route traffic only to ready Pods and restart hung ones.",
      conceptMd: "Readiness gates Service endpoints; liveness restarts containers.",
      instructionsMd: `
Deployment **api** (namespace **probes**) serves \`/\` and a health page \`/healthz\` (nginx, port 80) – but has no probes.

1. Add a **readinessProbe** (\`httpGet /healthz\` on port 80, period 5s).
2. Add a **livenessProbe** (\`httpGet /healthz\` on port 80, initialDelaySeconds 5, period 10s).
3. Experiment: \`kubectl -n probes exec <pod> -- rm /usr/share/nginx/html/healthz\` and watch \`kubectl -n probes get pods -w\` and the endpoints. Which probe reacts first, and what does each do? (The file comes back when the container restarts, because the container's start command recreates it.)
`,
      environment: {
        cluster: single,
        setup: `kubectl create namespace probes >/dev/null
${apply(`
apiVersion: apps/v1
kind: Deployment
metadata: { name: api, namespace: probes }
spec:
  replicas: 2
  selector: { matchLabels: { app: api } }
  template:
    metadata: { labels: { app: api } }
    spec:
      containers:
        - name: nginx
          image: ${IMG.nginx}
          ports: [{ containerPort: 80 }]
          command: ["sh", "-c", "echo ok > /usr/share/nginx/html/healthz && exec nginx -g 'daemon off;'"]
---
apiVersion: v1
kind: Service
metadata: { name: api, namespace: probes }
spec:
  selector: { app: api }
  ports: [{ port: 80 }]
`)}
${waitFor("api", "probes")}`,
      },
      tasks: [
        {
          title: "Readiness",
          description: "httpGet /healthz:80.",
          rules: [
            field("deployment", "api", "probes", "spec.template.spec.containers[0].readinessProbe.httpGet.path", "equals", "/healthz", "readinessProbe checks /healthz"),
            field("deployment", "api", "probes", "spec.template.spec.containers[0].readinessProbe.httpGet.port", "equals", 80, "readinessProbe uses port 80"),
          ],
        },
        {
          title: "Liveness",
          description: "httpGet /healthz:80 with an initial delay.",
          rules: [
            field("deployment", "api", "probes", "spec.template.spec.containers[0].livenessProbe.httpGet.path", "equals", "/healthz", "livenessProbe checks /healthz"),
            field("deployment", "api", "probes", "spec.template.spec.containers[0].livenessProbe.initialDelaySeconds", "gte", 5, "livenessProbe waits at least 5s"),
          ],
        },
        { title: "Healthy rollout", description: "All replicas ready behind the Service.", rules: [deploymentReady("api", "probes", 2), rule("k8s_service_endpoints", { name: "api", namespace: "probes", min: 2 }, "Both Pods are Service endpoints")] },
      ],
      skills: ["health-checks", "configuration"],
    },
    {
      slug: "k8s-requests-limits-qos",
      title: "Requests, limits and QoS classes",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 15,
      objective: "Size containers deliberately and control which QoS class each workload gets.",
      conceptMd: "Requests drive scheduling; limits are enforced at runtime; together they decide the QoS class.",
      instructionsMd: `
Namespace **qos** has two single-replica Deployments without any resources: **critical** and **batch**.

1. Make **critical** \`Guaranteed\`: CPU \`200m\` and memory \`128Mi\` for both requests and limits.
2. Make **batch** \`Burstable\`: request CPU \`50m\` / memory \`64Mi\`, limit memory \`256Mi\` (no CPU limit).
3. Check each Pod's \`status.qosClass\` and \`kubectl describe node\` → *Allocated resources*.
`,
      environment: {
        cluster: single,
        setup: `kubectl create namespace qos >/dev/null
for d in critical batch; do kubectl -n qos create deployment $d --image=${IMG.nginx} >/dev/null; done
${waitFor("critical", "qos")}`,
      },
      tasks: [
        {
          title: "Guaranteed",
          description: "critical has requests = limits.",
          rules: [
            field("deployment", "critical", "qos", "spec.template.spec.containers[0].resources.limits.memory", "quantity", "128Mi", "critical memory limit is 128Mi"),
            field("deployment", "critical", "qos", "spec.template.spec.containers[0].resources.limits.cpu", "quantity", "200m", "critical CPU limit is 200m"),
            deploymentReady("critical", "qos", 1),
            sh("test \"$(kubectl -n qos get pods -l app=critical --field-selector=status.phase=Running -o jsonpath='{.items[0].status.qosClass}')\" = Guaranteed", "critical's Pod is in the Guaranteed QoS class"),
          ],
        },
        {
          title: "Burstable",
          description: "batch has requests and a memory limit only.",
          rules: [
            field("deployment", "batch", "qos", "spec.template.spec.containers[0].resources.requests.cpu", "quantity", "50m", "batch requests 50m CPU"),
            field("deployment", "batch", "qos", "spec.template.spec.containers[0].resources.limits.memory", "quantity", "256Mi", "batch memory limit is 256Mi"),
            field("deployment", "batch", "qos", "spec.template.spec.containers[0].resources.limits.cpu", "absent", null, "batch has no CPU limit"),
            deploymentReady("batch", "qos", 1),
            sh("test \"$(kubectl -n qos get pods -l app=batch --field-selector=status.phase=Running -o jsonpath='{.items[0].status.qosClass}')\" = Burstable", "batch's Pod is in the Burstable QoS class"),
          ],
        },
      ],
      skills: ["resource-management"],
    },
  ],
};

