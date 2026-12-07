import { rule, type LabSpec } from "../types";
import { IMG, NODES, apply, deploymentReady, exists, field, sh, single } from "./common";

/**
 * Additional Kubernetes labs, keyed by module slug. Merged into the modules in
 * src/index.ts so levels get deeper practice without touching the level files.
 */
export const k8sExtraLabs: Record<string, LabSpec[]> = {
  // ───────────────────────── Level 2 ─────────────────────────
  "k8s-workloads": [
    {
      slug: "k8s-init-containers",
      title: "Prepare Pods with init containers",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 15,
      objective: "Gate a workload on its dependency and prepare its content before it starts.",
      conceptMd: "Init containers run **in order, to completion**, before the app containers start. They share the Pod's volumes and network, so they can wait for dependencies or render files – without adding tools to the app image.",
      instructionsMd: `
Namespace **shop** has a Redis **db** Deployment (scaled to **0**) behind Service **db**. \`/root/lab/web.yaml\` is a Deployment for the web tier with two TODOs.

1. Add init container **wait-for-db** (\`${IMG.busybox}\`) that loops until \`db:6379\` answers, e.g.
   \`until echo PING | nc -w 2 db 6379 | grep -q PONG; do echo waiting for db; sleep 2; done\`
2. Add init container **render** (\`${IMG.busybox}\`), **after** wait-for-db, that writes \`<h1>shop ready on $(hostname)</h1>\` to \`index.html\` in the shared **html** volume.
3. \`kubectl apply -f web.yaml\` and watch the Pods sit in \`Init:0/2\` (\`kubectl -n shop logs <pod> -c wait-for-db\`).
4. Scale **db** to 1 and watch web start.
`,
      environment: {
        cluster: single,
        files: {
          "web.yaml": `apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
  namespace: shop
spec:
  replicas: 2
  selector:
    matchLabels: { app: web }
  template:
    metadata:
      labels: { app: web }
    spec:
      # TODO 1: init container "wait-for-db" – wait until db:6379 answers PING
      # TODO 2: init container "render" – write index.html into the html volume
      containers:
        - name: web
          image: ${IMG.nginx}
          volumeMounts:
            - { name: html, mountPath: /usr/share/nginx/html }
      volumes:
        - { name: html, emptyDir: {} }
`,
        },
        setup: `kubectl create namespace shop >/dev/null
${apply(`
apiVersion: apps/v1
kind: Deployment
metadata: { name: db, namespace: shop }
spec:
  replicas: 0
  selector: { matchLabels: { app: db } }
  template:
    metadata: { labels: { app: db } }
    spec:
      containers:
        - name: redis
          image: ${IMG.redis}
---
apiVersion: v1
kind: Service
metadata: { name: db, namespace: shop }
spec:
  selector: { app: db }
  ports: [{ port: 6379 }]
`)}`,
      },
      tasks: [
        {
          title: "Init containers",
          description: "wait-for-db first, then render.",
          rules: [
            field("deployment", "web", "shop", "spec.template.spec.initContainers[0].name", "equals", "wait-for-db", "The first init container is wait-for-db", "Init containers run in the order they are listed."),
            field("deployment", "web", "shop", "spec.template.spec.initContainers[1].name", "equals", "render", "The second init container is render"),
            field("deployment", "web", "shop", "spec.template.spec.initContainers[name=render].volumeMounts[name=html]", "exists", null, "render mounts the html volume"),
          ],
        },
        {
          title: "Dependency up",
          description: "db runs; web starts after it.",
          rules: [
            deploymentReady("db", "shop", 1),
            deploymentReady("web", "shop", 2, "Are the web Pods still in Init? Check the wait-for-db logs."),
            rule("k8s_pod_exec", { namespace: "shop", selector: "app=web", container: "web", command: ["wget", "-qO-", "http://localhost/"], contains: "shop ready on web-" }, "web serves the page rendered by the init container"),
          ],
        },
      ],
      skills: ["workloads", "pods"],
    },
  ],

  // ───────────────────────── Level 4 ─────────────────────────
  "k8s-configuration": [
    {
      slug: "k8s-downward-api",
      title: "Expose Pod metadata with the Downward API",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 12,
      objective: "Give an app its own identity and limits without hard-coding them.",
      conceptMd: "The Downward API exposes a Pod's own fields – name, namespace, node, IP, labels, resource limits – as environment variables (`fieldRef`, `resourceFieldRef`) or as files in a `downwardAPI` volume, which also follows label changes.",
      instructionsMd: `
\`/root/lab/reporter.yaml\` deploys **reporter** in namespace **obs** with a 64Mi memory limit. Extend it so the container gets:

| Variable | Source |
|---|---|
| \`POD_NAME\` | \`metadata.name\` |
| \`POD_NAMESPACE\` | \`metadata.namespace\` |
| \`NODE_NAME\` | \`spec.nodeName\` |
| \`MEM_LIMIT_MI\` | \`limits.memory\` of container reporter, divisor \`1Mi\` |

…and a \`downwardAPI\` volume mounted at **/etc/podinfo** with the Pod's labels in a file named **labels**.

Apply it and check: \`kubectl -n obs exec deploy/reporter -- sh -c 'env | sort; cat /etc/podinfo/labels'\`.
`,
      environment: {
        cluster: single,
        files: {
          "reporter.yaml": `apiVersion: apps/v1
kind: Deployment
metadata:
  name: reporter
  namespace: obs
spec:
  replicas: 1
  selector:
    matchLabels: { app: reporter }
  template:
    metadata:
      labels: { app: reporter, tier: observability }
    spec:
      containers:
        - name: reporter
          image: ${IMG.busybox}
          command: ["sh", "-c", "sleep 1000000"]
          resources:
            requests: { cpu: 50m, memory: 32Mi }
            limits: { cpu: 250m, memory: 64Mi }
`,
        },
        setup: "kubectl create namespace obs >/dev/null\nkubectl apply -f /root/lab/reporter.yaml >/dev/null",
      },
      tasks: [
        {
          title: "Identity",
          description: "Name, namespace and node from the API.",
          rules: [
            field("deployment", "reporter", "obs", "spec.template.spec.containers[0].env[name=POD_NAME].valueFrom.fieldRef.fieldPath", "equals", "metadata.name", "POD_NAME comes from metadata.name"),
            rule("k8s_pod_exec", { namespace: "obs", selector: "app=reporter", command: ["sh", "-c", "echo $POD_NAMESPACE/$NODE_NAME"], contains: `obs/${NODES.server}` }, "The container sees its namespace and node"),
          ],
        },
        {
          title: "Limits",
          description: "MEM_LIMIT_MI is 64.",
          rules: [rule("k8s_pod_exec", { namespace: "obs", selector: "app=reporter", command: ["sh", "-c", "echo limit=$MEM_LIMIT_MI"], contains: "limit=64" }, "MEM_LIMIT_MI is 64", "resourceFieldRef needs containerName, resource and divisor.")],
        },
        {
          title: "Labels as a file",
          description: "/etc/podinfo/labels lists the Pod's labels.",
          rules: [
            field("deployment", "reporter", "obs", "spec.template.spec.volumes[0].downwardAPI", "exists", null, "reporter has a downwardAPI volume"),
            rule("k8s_pod_exec", { namespace: "obs", selector: "app=reporter", command: ["cat", "/etc/podinfo/labels"], contains: 'tier="observability"' }, "/etc/podinfo/labels contains the Pod's labels"),
          ],
        },
      ],
      skills: ["configuration", "pods"],
    },
  ],

  // ───────────────────────── Level 9 ─────────────────────────
  "k8s-production": [
    {
      slug: "k8s-ephemeral-debug",
      title: "Debug Pods with kubectl debug",
      difficulty: "MEDIUM",
      stage: "ADVANCED",
      estimatedMinutes: 15,
      objective: "Investigate running and crashing Pods without changing them.",
      conceptMd: "`kubectl debug` adds an **ephemeral container** to a running Pod (with `--target`, it shares the target's process namespace, so `/proc/<pid>/root` shows the target's filesystem), or creates a **copy** of a Pod with a changed command – ideal for minimal images and crash loops.",
      instructionsMd: `
Namespace **vault** has two Pods:
- **api** generated a one-time token in \`/tmp/token\` at start-up.
- **worker** crashes immediately.

1. Attach an ephemeral \`${IMG.busybox}\` container to **api** that targets container **api**:
   \`kubectl -n vault debug -it api --image=${IMG.busybox} --target=api -- sh\`
   Read the token through the shared process namespace (\`cat /proc/1/root/tmp/token\`) and save it to **/root/lab/token.txt** in the lab terminal.
2. Create a debug copy **worker-debug** of **worker** whose container runs \`sleep 1d\` instead of crashing, so you can look around:
   \`kubectl -n vault debug worker --copy-to=worker-debug --container=worker -- sleep 1d\`
   Find the missing file the worker complains about.
3. Leave the original Pods in place.
`,
      environment: {
        cluster: single,
        setup: `kubectl create namespace vault >/dev/null
${apply(`
apiVersion: v1
kind: Pod
metadata: { name: api, namespace: vault, labels: { app: api } }
spec:
  containers:
    - name: api
      image: ${IMG.nginx}
      command: ["sh", "-c", "head -c 12 /dev/urandom | od -An -tx1 | tr -d ' \\\\n' > /tmp/token; exec nginx -g 'daemon off;'"]
---
apiVersion: v1
kind: Pod
metadata: { name: worker, namespace: vault, labels: { app: worker } }
spec:
  containers:
    - name: worker
      image: ${IMG.busybox}
      command: ["sh", "-c", "echo 'loading plugin /plugins/geo.so'; test -f /plugins/geo.so || { echo 'fatal: plugin /plugins/geo.so missing' >&2; exit 3; }"]
`)}
kubectl -n vault wait --for=condition=Ready pod/api --timeout=120s >/dev/null`,
      },
      tasks: [
        {
          title: "Ephemeral container",
          description: "api has a debug container; the token is recovered.",
          rules: [
            field("pod", "api", "vault", "spec.ephemeralContainers[0]", "exists", null, "api has an ephemeral debug container", "kubectl debug -it api --image=… --target=api"),
            sh("[ -n \"$(tr -d '[:space:]' < /root/lab/token.txt)\" ] && [ \"$(tr -d '[:space:]' < /root/lab/token.txt)\" = \"$(kubectl -n vault exec api -c api -- cat /tmp/token)\" ]", "/root/lab/token.txt holds api's token"),
          ],
        },
        {
          title: "Debug copy",
          description: "worker-debug runs; worker is untouched.",
          rules: [
            field("pod", "worker-debug", "vault", "status.phase", "equals", "Running", "worker-debug is running", "--copy-to with a new command for container worker"),
            exists("pod", "worker", "vault", "Keep the original Pod – the copy is for investigation."),
            field("pod", "worker", "vault", "spec.containers[0].command[2]", "contains", "geo.so", "worker's command is unchanged"),
          ],
        },
      ],
      skills: ["troubleshooting", "pods", "kubectl"],
    },
  ],
};
