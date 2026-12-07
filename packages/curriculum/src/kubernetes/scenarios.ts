import { rule, type ScenarioSpec } from "../types";
import { IMG, NODES, apply, blocked, deploymentReady, exists, field, httpOk, image, multi, sh, single, waitFor, waitTraefik, withIngress } from "./common";
import { namedSite } from "./level3-networking";

/**
 * Kubernetes troubleshooting scenarios. Each starts from a deliberately broken
 * cluster state created by `environment.setup`; validation checks the repaired
 * live state, never the commands used. Deliberately invalid image references
 * are marked `# broken-image` for the content check.
 */
export const k8sScenarios: ScenarioSpec[] = [
  {
    context: "Friday 17:40. The orders service was redeployed with a refactored configuration and its Pods keep restarting.",
    problem: "Deployment orders (namespace orders) is in CrashLoopBackOff. Find out why from the cluster itself, fix the root cause, and get both replicas running.",
    resources: ["kubectl -n orders get pods / describe pod / logs --previous", "ConfigMap orders-config"],
    solutionMd: `
1. \`kubectl -n orders get pods\` → CrashLoopBackOff, restarts climbing.
2. \`kubectl -n orders logs <pod> --previous\` → \`FATAL: DB_HOST is not set\`.
3. The Deployment loads the ConfigMap with \`envFrom\`; \`kubectl -n orders get cm orders-config -o yaml\` shows the key **DB_HOTS** – a typo, so \`DB_HOST\` never exists.
4. Fix the key (\`kubectl -n orders edit cm orders-config\` or re-create it) and \`kubectl -n orders rollout restart deploy/orders\` – env vars are resolved when a container starts.

**Takeaway:** \`logs --previous\` shows why the *last* attempt died. With \`envFrom\`, a misspelled key fails silently – reference critical variables explicitly with \`configMapKeyRef\` (missing keys then fail fast with *CreateContainerConfigError*).
`,
    timeLimitMinutes: 15,
    lab: {
      slug: "scenario-k8s-crashloop",
      title: "CrashLoopBackOff after a config change",
      kind: "SCENARIO",
      difficulty: "EASY",
      stage: "BEGINNER",
      estimatedMinutes: 15,
      objective: "Restore the orders service.",
      conceptMd: "A container that exits is restarted with exponential back-off; its previous logs explain why it exited.",
      instructionsMd: "Deployment **orders** in namespace **orders** must run **2** healthy replicas that can see their database host (`db.orders.svc.cluster.local`). Do not change the container image or command.",
      environment: {
        cluster: single,
        setup: `kubectl create namespace orders >/dev/null
kubectl -n orders create configmap orders-config --from-literal=DB_HOTS=db.orders.svc.cluster.local --from-literal=DB_PORT=5432 >/dev/null
${apply(`
apiVersion: apps/v1
kind: Deployment
metadata: { name: orders, namespace: orders }
spec:
  replicas: 2
  selector: { matchLabels: { app: orders } }
  template:
    metadata: { labels: { app: orders } }
    spec:
      containers:
        - name: orders
          image: ${IMG.busybox}
          command: ["sh", "-c", "if [ -z \\"$DB_HOST\\" ]; then echo 'FATAL: DB_HOST is not set' >&2; exit 1; fi; echo connected to $DB_HOST:$DB_PORT; exec sleep 1000000"]
          envFrom: [{ configMapRef: { name: orders-config } }]
`)}`,
      },
      tasks: [
        { title: "Diagnose", description: "Find why the container exits.", hint: "logs --previous", rules: [rule("k8s_configmap_key", { name: "orders-config", namespace: "orders", key: "DB_HOST", equals: "db.orders.svc.cluster.local" }, "orders-config provides DB_HOST")] },
        { title: "Recover", description: "Both replicas run with DB_HOST set.", rules: [deploymentReady("orders", "orders", 2), rule("k8s_pod_exec", { namespace: "orders", selector: "app=orders", command: ["printenv", "DB_HOST"], contains: "db.orders" }, "The running containers see DB_HOST")] },
      ],
      skills: ["troubleshooting", "configuration"],
    },
  },
  {
    context: "The catalog team shipped a new manifest during a hotfix. Product pages now return errors and the new Pods never started.",
    problem: "Pods of deployment catalog (namespace catalog) are stuck before they ever run. Get the catalog serving again on its Service.",
    resources: ["kubectl -n catalog describe pod", "kubectl -n catalog get events --sort-by=.lastTimestamp"],
    solutionMd: `
1. \`kubectl -n catalog get pods\` → \`ErrImagePull\` / \`ImagePullBackOff\`.
2. \`kubectl -n catalog describe pod …\` → *Failed to pull image "nginx:1.27-alpnie": not found*. A typo in the tag.
3. \`kubectl -n catalog set image deploy/catalog nginx=nginx:1.27-alpine\` (or fix the manifest and apply).
4. The rollout completes, the Service gets endpoints.

**Takeaway:** ImagePullBackOff = the node can't get the image: wrong name/tag, private registry without \`imagePullSecrets\`, or registry limits. Pin images by tag (or digest) in CI and validate them before deploying.
`,
    timeLimitMinutes: 10,
    lab: {
      slug: "scenario-k8s-imagepull",
      title: "ImagePullBackOff",
      kind: "SCENARIO",
      difficulty: "EASY",
      stage: "BEGINNER",
      estimatedMinutes: 10,
      objective: "Get the catalog serving again.",
      conceptMd: "The kubelet must pull an image before a container can start; pull failures back off exponentially.",
      instructionsMd: "The **catalog** Service in namespace **catalog** must serve the catalog page from **2** ready Pods running nginx **1.27**.",
      environment: {
        cluster: single,
        setup: `kubectl create namespace catalog >/dev/null
${namedSite("catalog", "catalog", "catalog page")}
kubectl -n catalog expose deploy catalog --port 80 >/dev/null
${waitFor("catalog", "catalog")}
kubectl -n catalog set image deploy/catalog nginx=nginx:1.27-alpnie >/dev/null # broken-image
kubectl -n catalog scale deploy/catalog --replicas=0 >/dev/null
kubectl -n catalog scale deploy/catalog --replicas=2 >/dev/null`,
      },
      tasks: [
        { title: "Fix the image", description: "A valid nginx 1.27 image.", rules: [image("catalog", "catalog", IMG.nginx, "nginx")] },
        { title: "Serving", description: "2 ready Pods behind the Service.", rules: [deploymentReady("catalog", "catalog", 2), httpOk("http://catalog.catalog", "catalog", "The catalog Service serves the page", { contains: "catalog page" })] },
      ],
      skills: ["troubleshooting", "deployments"],
    },
  },
  {
    context: "A new analytics reporter was deployed by a contractor. It has never run – its Pods have been Pending for an hour.",
    problem: "Pods of deployment reporter (namespace analytics) stay Pending. Make them schedulable with sensible settings – the reporter needs about 64 MiB of memory.",
    resources: ["kubectl -n analytics describe pod (Events)", "kubectl describe nodes / kubectl get nodes --show-labels"],
    solutionMd: `
1. \`kubectl -n analytics describe pod …\` → *0/1 nodes are available: 1 Insufficient memory, 1 node(s) didn't match Pod's node affinity/selector*.
2. Two independent problems:
   - \`resources.requests.memory: 48Gi\` – far more than any node has. Set a realistic request (e.g. 64Mi) and limit (e.g. 128Mi).
   - \`nodeSelector: {disk: nvme}\` – no node has that label. Remove it (or label a node that really has NVMe).
3. Apply; the scheduler places the Pods within seconds.

**Takeaway:** the scheduler's event lists *every* filter that failed, per node count. Fix all of them – fixing one just changes the message.
`,
    timeLimitMinutes: 15,
    lab: {
      slug: "scenario-k8s-pending-pods",
      title: "Pods stuck in Pending",
      kind: "SCENARIO",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 15,
      objective: "Get the reporter scheduled.",
      conceptMd: "Pending means no node passed the scheduler's filters; the event explains which filters failed.",
      instructionsMd: "Deployment **reporter** (namespace **analytics**) must run **2** ready replicas. Its memory request must be realistic (at most **512Mi**).",
      environment: {
        cluster: single,
        setup: `kubectl create namespace analytics >/dev/null
${apply(`
apiVersion: apps/v1
kind: Deployment
metadata: { name: reporter, namespace: analytics }
spec:
  replicas: 2
  selector: { matchLabels: { app: reporter } }
  template:
    metadata: { labels: { app: reporter } }
    spec:
      nodeSelector: { disk: nvme }
      containers:
        - name: reporter
          image: ${IMG.busybox}
          command: ["sh", "-c", "echo reporting; exec sleep 1000000"]
          resources:
            requests: { memory: 48Gi, cpu: 100m }
            limits: { memory: 48Gi }
`)}`,
      },
      tasks: [
        { title: "Realistic resources", description: "Memory request ≤ 512Mi.", rules: [field("deployment", "reporter", "analytics", "spec.template.spec.containers[0].resources.requests.memory", "lte", "512Mi", "Memory request is at most 512Mi")] },
        { title: "Scheduled", description: "2 ready replicas.", rules: [deploymentReady("reporter", "analytics", 2, "Is there a second reason in the scheduling event?")] },
      ],
      skills: ["troubleshooting", "scheduling", "resource-management"],
    },
  },
  {
    context: "Checkout errors spiked after the payments API got a new health check. The Pods are Running, yet the Service sends traffic nowhere.",
    problem: "Service payments (namespace checkout) has no ready endpoints although its Pods are Running. Restore traffic without removing health checking.",
    resources: ["kubectl -n checkout get endpointslices", "kubectl -n checkout describe pod (Readiness probe failed)"],
    solutionMd: `
1. \`kubectl -n checkout get pods\` → Running but \`0/1\` READY.
2. \`kubectl -n checkout describe pod …\` → *Readiness probe failed: HTTP probe failed with statuscode: 404*.
3. The probe asks for \`/ready\`, which nginx does not serve. Point it at a path that exists (\`/\`) – or serve \`/ready\`.
4. Pods become Ready, EndpointSlices fill, traffic flows.

**Takeaway:** Running ≠ Ready. Only Ready Pods are Service endpoints, so a wrong readiness probe is a full outage that looks healthy in \`get pods\` at a glance. Test probes against the real container before shipping.
`,
    timeLimitMinutes: 15,
    lab: {
      slug: "scenario-k8s-not-ready",
      title: "Running but not Ready",
      kind: "SCENARIO",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 15,
      objective: "Restore traffic to the payments API.",
      conceptMd: "A failing readiness probe removes a Pod from every Service's endpoints without restarting it.",
      instructionsMd: "Service **payments** (namespace **checkout**) must route to **3** ready Pods. The Deployment must keep a readiness probe.",
      environment: {
        cluster: single,
        setup: `kubectl create namespace checkout >/dev/null
${apply(`
apiVersion: v1
kind: ConfigMap
metadata: { name: payments-page, namespace: checkout }
data: { index.html: "payments ok\\n" }
---
apiVersion: apps/v1
kind: Deployment
metadata: { name: payments, namespace: checkout }
spec:
  replicas: 3
  selector: { matchLabels: { app: payments } }
  template:
    metadata: { labels: { app: payments } }
    spec:
      containers:
        - name: nginx
          image: ${IMG.nginx}
          ports: [{ containerPort: 80 }]
          readinessProbe:
            httpGet: { path: /ready, port: 80 }
            periodSeconds: 3
          volumeMounts: [{ name: page, mountPath: /usr/share/nginx/html }]
      volumes: [{ name: page, configMap: { name: payments-page } }]
---
apiVersion: v1
kind: Service
metadata: { name: payments, namespace: checkout }
spec:
  selector: { app: payments }
  ports: [{ port: 80 }]
`)}`,
      },
      tasks: [
        { title: "Keep health checking", description: "A readiness probe is still configured.", rules: [field("deployment", "payments", "checkout", "spec.template.spec.containers[0].readinessProbe", "exists", null, "payments still has a readiness probe")] },
        { title: "Traffic flows", description: "3 ready endpoints and a working Service.", rules: [deploymentReady("payments", "checkout", 3), rule("k8s_service_endpoints", { name: "payments", namespace: "checkout", min: 3 }, "payments has 3 ready endpoints"), httpOk("http://payments.checkout", "checkout", "http://payments.checkout answers", { contains: "payments ok" })] },
      ],
      skills: ["troubleshooting", "health-checks", "services"],
    },
  },
  {
    context: "The database team copied a manifest from another cluster. The database Pod has been Pending since, and so has its volume.",
    problem: "Deployment db (namespace db) cannot start because its PersistentVolumeClaim pgdata never binds. Make it bind on this cluster's storage and get the database running.",
    resources: ["kubectl -n db describe pvc pgdata", "kubectl get storageclass"],
    solutionMd: `
1. \`kubectl -n db get pvc\` → \`pgdata\` Pending. \`describe\` → *storageclass.storage.k8s.io "fast-ssd" not found*.
2. \`kubectl get storageclass\` → only \`local-path\` (default) exists here.
3. \`storageClassName\` of a PVC is **immutable** – delete the claim and recreate it with \`storageClassName: local-path\` (or omit it to use the default). Nothing is lost: it never bound.
4. The Pending Pod picks up the new claim; the volume is provisioned on its node.

**Takeaway:** storage classes are cluster-specific. Manifests moving between clusters (cloud ↔ on-prem ↔ local) should get the class from per-environment config (Helm values, Kustomize overlays).
`,
    timeLimitMinutes: 15,
    lab: {
      slug: "scenario-k8s-pvc-pending",
      title: "PersistentVolumeClaim stuck Pending",
      kind: "SCENARIO",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 15,
      objective: "Get the database's storage bound and the database running.",
      conceptMd: "A PVC binds through a StorageClass that must exist on this cluster; most PVC fields are immutable.",
      instructionsMd: "PVC **pgdata** in namespace **db** must be **Bound** using this cluster's **local-path** storage class, and Deployment **db** must be ready.",
      environment: {
        cluster: single,
        setup: `kubectl create namespace db >/dev/null
${apply(`
apiVersion: v1
kind: PersistentVolumeClaim
metadata: { name: pgdata, namespace: db }
spec:
  accessModes: [ReadWriteOnce]
  storageClassName: fast-ssd
  resources: { requests: { storage: 512Mi } }
---
apiVersion: apps/v1
kind: Deployment
metadata: { name: db, namespace: db }
spec:
  replicas: 1
  strategy: { type: Recreate }
  selector: { matchLabels: { app: db } }
  template:
    metadata: { labels: { app: db } }
    spec:
      containers:
        - name: redis
          image: ${IMG.redis}
          args: ["redis-server", "--appendonly", "yes"]
          volumeMounts: [{ name: data, mountPath: /data }]
      volumes:
        - name: data
          persistentVolumeClaim: { claimName: pgdata }
`)}`,
      },
      tasks: [
        { title: "Storage", description: "pgdata Bound on local-path.", rules: [field("pvc", "pgdata", "db", "spec.storageClassName", "equals", "local-path", "pgdata uses storage class local-path"), rule("k8s_pvc_bound", { name: "pgdata", namespace: "db" }, "pgdata is Bound")] },
        { title: "Database", description: "db is running on the claim.", rules: [deploymentReady("db", "db", 1), rule("k8s_pod_exec", { namespace: "db", selector: "app=db", command: ["redis-cli", "PING"], contains: "PONG" }, "The database answers")] },
      ],
      skills: ["troubleshooting", "storage"],
    },
  },
  {
    context: "The report renderer started restarting every few seconds after customers began generating larger PDFs.",
    problem: "Deployment renderer (namespace reports) keeps restarting with exit code 137. Identify the cause and fix it so it runs stably – the renderer needs to keep about 64 MiB of rendered data in memory.",
    resources: ["kubectl -n reports describe pod (Last State)", "kubectl -n reports get pod -o jsonpath='{..lastState}'"],
    solutionMd: `
1. \`kubectl -n reports get pods\` → restarts increasing, status flips between Running, OOMKilled and CrashLoopBackOff.
2. \`kubectl -n reports describe pod …\` → *Last State: Terminated, Reason: OOMKilled, Exit Code: 137*.
3. The container writes ~64 MiB into a memory-backed \`emptyDir\` (tmpfs), which counts against its **48Mi** memory limit.
4. Raise the memory limit (and request) to fit the workload, e.g. request 96Mi / limit 160Mi, and roll out.

**Takeaway:** 137 = 128 + SIGKILL(9). With \`OOMKilled\` it is the memory cgroup, not your code calling exit. Remember that tmpfs/\`medium: Memory\` volumes, page cache and child processes all count against the container's limit. Size limits from measurements (\`kubectl top\`, metrics), with headroom.
`,
    timeLimitMinutes: 15,
    lab: {
      slug: "scenario-k8s-oomkilled",
      title: "OOMKilled in a loop",
      kind: "SCENARIO",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 15,
      objective: "Stop the renderer from being killed.",
      conceptMd: "Exceeding a container's memory limit triggers the kernel OOM killer (exit 137); memory-backed volumes count towards the limit.",
      instructionsMd: "Deployment **renderer** (namespace **reports**) must run stably with a memory limit that fits its workload (**at least 128Mi**). Do not change its command or remove its cache volume.",
      environment: {
        cluster: single,
        setup: `kubectl create namespace reports >/dev/null
${apply(`
apiVersion: apps/v1
kind: Deployment
metadata: { name: renderer, namespace: reports }
spec:
  replicas: 1
  selector: { matchLabels: { app: renderer } }
  template:
    metadata: { labels: { app: renderer } }
    spec:
      containers:
        - name: renderer
          image: ${IMG.busybox}
          command: ["sh", "-c", "set -e; rm -f /cache/report.bin; echo rendering; dd if=/dev/zero of=/cache/report.bin bs=1M count=64 2>/dev/null; echo rendered; exec sleep 1000000"]
          resources:
            requests: { memory: 32Mi, cpu: 50m }
            limits: { memory: 48Mi }
          volumeMounts: [{ name: cache, mountPath: /cache }]
      volumes:
        - name: cache
          emptyDir: { medium: Memory }
`)}`,
      },
      tasks: [
        { title: "Right-size", description: "Memory limit ≥ 128Mi; cache volume kept.", rules: [field("deployment", "renderer", "reports", "spec.template.spec.containers[0].resources.limits.memory", "gte", "128Mi", "Memory limit is at least 128Mi"), field("deployment", "renderer", "reports", "spec.template.spec.volumes[name=cache].emptyDir.medium", "equals", "Memory", "The in-memory cache volume is kept")] },
        { title: "Stable", description: "Renderer finished its work and stays up.", rules: [deploymentReady("renderer", "reports", 1), rule("k8s_pod_exec", { namespace: "reports", selector: "app=renderer", command: ["sh", "-c", "ls -l /cache/report.bin"], contains: "67108864" }, "The renderer completed its 64 MiB render"), rule("k8s_restarts_max", { namespace: "reports", selector: "app=renderer", max: 0 }, "The current Pod has not restarted")] },
      ],
      skills: ["troubleshooting", "resource-management"],
    },
  },
  {
    context: "Security rolled out a 'deny everything' NetworkPolicy in the shopfront namespace this morning. Since then the storefront cannot reach its API.",
    problem: "Restore frontend → api traffic in namespace shopfront while keeping the deny-all policy in place. Nothing else may reach the API.",
    resources: ["kubectl -n shopfront get networkpolicy -o yaml", "Probe with: kubectl -n shopfront run t --rm -it --image=busybox:1.37 --restart=Never --labels=app=frontend -- wget -qO- -T 3 http://api"],
    solutionMd: `
1. \`kubectl -n shopfront get netpol deny-all -o yaml\` → \`podSelector: {}\`, \`policyTypes: [Ingress, Egress]\` and no rules. Every Pod's ingress **and egress** is blocked.
2. Egress deny also blocks **DNS**: \`wget http://api\` fails with *bad address* before any connection is attempted.
3. Add allow policies (don't touch deny-all):
   - egress from all Pods to kube-dns (UDP/TCP 53, namespace \`kube-system\`, Pods \`k8s-app=kube-dns\`),
   - egress from \`app=frontend\` to \`app=api\` on 80,
   - ingress to \`app=api\` from \`app=frontend\` on 80.
4. Probe as frontend (works) and as another label (blocked).

**Takeaway:** with egress policies, think in pairs – the client's egress **and** the server's ingress must both allow the flow – and never forget DNS.
`,
    timeLimitMinutes: 25,
    lab: {
      slug: "scenario-k8s-netpol-outage",
      title: "NetworkPolicy outage",
      kind: "SCENARIO",
      difficulty: "HARD",
      stage: "ADVANCED",
      estimatedMinutes: 25,
      objective: "Restore exactly the traffic the shop needs.",
      conceptMd: "Policies are additive allow-lists; egress rules apply to the client, ingress rules to the server – and DNS is traffic too.",
      instructionsMd: "Keep NetworkPolicy **deny-all** unchanged. Pods labelled `app=frontend` in **shopfront** must reach **http://api** (by name). Other Pods must not reach api.",
      environment: {
        cluster: single,
        setup: `kubectl create namespace shopfront >/dev/null
${namedSite("frontend", "shopfront", "frontend", 1)}
${namedSite("api", "shopfront", "api ok", 1)}
kubectl -n shopfront expose deploy api --port 80 >/dev/null
kubectl -n shopfront expose deploy frontend --port 80 >/dev/null
${waitFor("api", "shopfront")}
${apply(`
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata: { name: deny-all, namespace: shopfront }
spec:
  podSelector: {}
  policyTypes: [Ingress, Egress]
`)}`,
      },
      tasks: [
        { title: "Keep the guardrail", description: "deny-all is unchanged.", rules: [field("networkpolicy", "deny-all", "shopfront", "spec.policyTypes", "json", ["Ingress", "Egress"], "deny-all still denies Ingress and Egress"), field("networkpolicy", "deny-all", "shopfront", "spec.podSelector", "json", {}, "deny-all still selects every Pod")] },
        { title: "frontend → api", description: "Works by DNS name.", rules: [httpOk("http://api", "shopfront", "A frontend Pod reaches http://api", { labels: { app: "frontend" }, contains: "api ok" }, "Can the frontend even resolve the name? Try nslookup.")] },
        { title: "Nobody else", description: "Other Pods stay blocked.", rules: [blocked("http://api.shopfront.svc.cluster.local", "shopfront", { app: "intruder" }, "Pods without app=frontend cannot reach api")] },
      ],
      skills: ["troubleshooting", "network-policy", "networking"],
    },
  },
  {
    context: "The website upgrade to nginx 1.28 was started an hour ago. Customers are fine, but the deployment pipeline is still waiting for the rollout and blocks every other release.",
    problem: "The rollout of deployment site (namespace web) never completes. Finish the upgrade to nginx 1.28 – rolling back is not an option, the new version contains a security fix.",
    resources: ["kubectl -n web rollout status deploy/site", "kubectl -n web get rs", "kubectl -n web describe pod <new pod>"],
    solutionMd: `
1. \`kubectl -n web rollout status deploy/site\` hangs; \`get rs\` shows the new ReplicaSet with 1 Pod, 0 ready; the old one still has 3 (\`maxUnavailable: 0\` protects customers).
2. \`describe\` on the new Pod → *Readiness probe failed: … 404*. The upgrade changed the probe to \`/health\`, which this site doesn't serve.
3. Fix the probe path (\`/\`), keep image \`nginx:1.28-alpine\`, apply. New Pods become ready; old ones are scaled down; the rollout completes.

**Takeaway:** a "stuck" rollout with \`maxUnavailable: 0\` is the safety net working. Fix forward when rollback isn't acceptable – and set \`progressDeadlineSeconds\` so pipelines fail fast instead of hanging.
`,
    timeLimitMinutes: 20,
    lab: {
      slug: "scenario-k8s-stuck-rollout",
      title: "Rollout stuck at 1 of 3",
      kind: "SCENARIO",
      difficulty: "HARD",
      stage: "ADVANCED",
      estimatedMinutes: 20,
      objective: "Complete the upgrade without rolling back.",
      conceptMd: "With maxUnavailable 0, a new ReplicaSet whose Pods never become Ready blocks the rollout while old Pods keep serving.",
      instructionsMd: "Deployment **site** (namespace **web**) must finish rolling out **nginx 1.28** on all **3** replicas, with a working readiness probe.",
      environment: {
        cluster: single,
        setup: `kubectl create namespace web >/dev/null
${apply(`
apiVersion: apps/v1
kind: Deployment
metadata: { name: site, namespace: web }
spec:
  replicas: 3
  strategy: { rollingUpdate: { maxUnavailable: 0, maxSurge: 1 } }
  selector: { matchLabels: { app: site } }
  template:
    metadata: { labels: { app: site } }
    spec:
      containers:
        - name: nginx
          image: ${IMG.nginx}
          readinessProbe: { httpGet: { path: /, port: 80 }, periodSeconds: 3 }
`)}
${waitFor("site", "web")}
kubectl -n web patch deploy site --type=json -p='[{"op":"replace","path":"/spec/template/spec/containers/0/image","value":"${IMG.nginxNext}"},{"op":"replace","path":"/spec/template/spec/containers/0/readinessProbe/httpGet/path","value":"/health"}]' >/dev/null`,
      },
      tasks: [
        { title: "Fix forward", description: "nginx 1.28 everywhere, probe still present.", rules: [image("site", "web", IMG.nginxNext, "nginx"), field("deployment", "site", "web", "spec.template.spec.containers[0].readinessProbe.httpGet", "exists", null, "A readiness probe is configured")] },
        { title: "Rollout complete", description: "3/3 updated and ready.", rules: [deploymentReady("site", "web", 3), rule("k8s_resource_count", { kind: "replicasets", namespace: "web", selector: "app=site", min: 1 }, "ReplicaSets exist"), sh("test \"$(kubectl -n web get rs -l app=site -o jsonpath='{range .items[?(@.status.replicas>0)]}{.metadata.name}{\"\\n\"}{end}' | wc -l)\" = 1", "Only one ReplicaSet still has Pods (the rollout finished)")] },
      ],
      skills: ["troubleshooting", "deployments", "health-checks"],
    },
  },
  {
    context: "The CI pipeline's deploy step started failing after the platform team tightened permissions: “deployments.apps \"api\" is forbidden: User \"system:serviceaccount:apps:deployer\" cannot patch resource \"deployments\"”.",
    problem: "Fix the deployer ServiceAccount's permissions in namespace apps so CI can update Deployments – with least privilege.",
    resources: ["kubectl -n apps get role deployer -o yaml", "kubectl auth can-i patch deployments -n apps --as system:serviceaccount:apps:deployer"],
    solutionMd: `
1. \`kubectl -n apps get role deployer -o yaml\`:
   ~~~yaml
   rules:
     - apiGroups: [""]
       resources: ["deployment"]
       verbs: ["get", "list", "update"]
   ~~~
2. Three mistakes: Deployments are in API group **apps** (not core \`""\`), resource names are **plural** (\`deployments\`), and \`kubectl apply\`/\`set image\` need **patch**.
3. Fix: \`apiGroups: ["apps"]\`, \`resources: ["deployments"]\`, \`verbs: ["get", "list", "watch", "update", "patch"]\`. Don't reach for \`cluster-admin\`.
4. Verify with \`kubectl auth can-i\` for what must and must not work.

**Takeaway:** \`kubectl api-resources -o wide\` shows each resource's API group, plural name and verbs – the three things RBAC rules must match exactly.
`,
    timeLimitMinutes: 15,
    lab: {
      slug: "scenario-k8s-rbac-forbidden",
      title: "Forbidden: the CI deployer",
      kind: "SCENARIO",
      difficulty: "MEDIUM",
      stage: "ADVANCED",
      estimatedMinutes: 15,
      objective: "Give CI exactly the access it needs.",
      conceptMd: "RBAC rules must match the API group, the plural resource name and every verb a client uses.",
      instructionsMd: "ServiceAccount **deployer** (namespace **apps**) must be able to **get, list, update and patch Deployments in apps** – and nothing beyond what that requires.",
      environment: {
        cluster: single,
        setup: `kubectl create namespace apps >/dev/null
kubectl -n apps create serviceaccount deployer >/dev/null
kubectl -n apps create deployment api --image=${IMG.nginx} >/dev/null
${apply(`
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata: { name: deployer, namespace: apps }
rules:
  - apiGroups: [""]
    resources: ["deployment"]
    verbs: ["get", "list", "update"]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata: { name: deployer, namespace: apps }
subjects: [{ kind: ServiceAccount, name: deployer, namespace: apps }]
roleRef: { apiGroup: rbac.authorization.k8s.io, kind: Role, name: deployer }
`)}`,
      },
      tasks: [
        {
          title: "CI can deploy",
          description: "get, list, update, patch deployments in apps.",
          rules: ["get", "list", "update", "patch"].map((v) => rule("k8s_rbac_can_i", { as: "system:serviceaccount:apps:deployer", verb: v, resource: "deployments.apps", namespace: "apps" }, `deployer can ${v} deployments in apps`)),
        },
        {
          title: "Least privilege",
          description: "No secrets, no other namespaces, no cluster-wide power.",
          rules: [
            rule("k8s_rbac_can_i", { as: "system:serviceaccount:apps:deployer", verb: "get", resource: "secrets", namespace: "apps", expect: false }, "deployer cannot read secrets"),
            rule("k8s_rbac_can_i", { as: "system:serviceaccount:apps:deployer", verb: "patch", resource: "deployments.apps", namespace: "default", expect: false }, "deployer cannot touch other namespaces"),
            rule("k8s_rbac_can_i", { as: "system:serviceaccount:apps:deployer", verb: "create", resource: "rolebindings.rbac.authorization.k8s.io", namespace: "apps", expect: false }, "deployer cannot grant itself more rights"),
            rule("k8s_rbac_can_i", { as: "system:serviceaccount:apps:deployer", verb: "delete", resource: "deployments.apps", namespace: "apps", expect: false }, "deployer cannot delete deployments"),
          ],
        },
      ],
      skills: ["troubleshooting", "rbac", "security"],
    },
  },
  {
    context: "Monitoring paged: one of three worker nodes stopped reporting. Some API Pods were running there.",
    problem: "A node of the cluster is NotReady. Find out what happened to it from your lab shell, bring it back, and make sure the api Deployment is fully available again.",
    resources: ["kubectl get nodes / describe node", "docker ps -a (the cluster's nodes are containers in your lab's engine)"],
    solutionMd: `
1. \`kubectl get nodes\` → \`${NODES.agent1}\` **NotReady**. \`kubectl describe node\` → conditions *Unknown*, *Kubelet stopped posting node status*.
2. The control plane can't tell *why* – only that the kubelet went silent. Go to the machine: here the nodes are containers, so \`docker ps -a\` shows \`${NODES.agent1}\` **Exited**.
3. Start it again: \`docker start ${NODES.agent1}\`. The kubelet re-registers, the node turns Ready within ~30 s.
4. Pods that were on the node are replaced (after the default 300 s \`not-ready\` toleration) or recover in place; \`kubectl -n api get pods -o wide\` until all 3 are ready.

**Takeaway:** NotReady = "no heartbeat", not a root cause. Check the machine (power, kubelet, container runtime, disk, network). Workloads with replicas spread across nodes (and PDBs) keep serving meanwhile.
`,
    timeLimitMinutes: 20,
    lab: {
      slug: "scenario-k8s-node-notready",
      title: "Node NotReady",
      kind: "SCENARIO",
      difficulty: "HARD",
      stage: "EXPERT",
      estimatedMinutes: 20,
      objective: "Bring the lost node back and restore full capacity.",
      conceptMd: "Nodes heartbeat through the kubelet; when heartbeats stop the node becomes NotReady and its Pods are eventually evicted.",
      instructionsMd: `All three nodes must be **Ready** and Deployment **api** (namespace **api**) must have **3** ready replicas. The node containers run in your lab's Docker Engine (\`docker ps -a\`).`,
      environment: {
        cluster: multi,
        setup: `kubectl create namespace api >/dev/null
${apply(`
apiVersion: apps/v1
kind: Deployment
metadata: { name: api, namespace: api }
spec:
  replicas: 3
  selector: { matchLabels: { app: api } }
  template:
    metadata: { labels: { app: api } }
    spec:
      topologySpreadConstraints:
        - { maxSkew: 1, topologyKey: kubernetes.io/hostname, whenUnsatisfiable: DoNotSchedule, labelSelector: { matchLabels: { app: api } } }
      containers:
        - name: nginx
          image: ${IMG.nginx}
`)}
${waitFor("api", "api")}
docker stop ${NODES.agent1} >/dev/null
for i in $(seq 1 60); do kubectl get node ${NODES.agent1} -o jsonpath='{.status.conditions[?(@.type=="Ready")].status}' 2>/dev/null | grep -qv True && break; sleep 2; done`,
      },
      tasks: [
        { title: "Node back", description: `${NODES.agent1} is Ready.`, rules: [field("node", NODES.agent1, undefined, "status.conditions[type=Ready].status", "equals", "True", `${NODES.agent1} is Ready`, "What does docker ps -a show?")] },
        { title: "Full capacity", description: "api has 3 ready replicas.", rules: [deploymentReady("api", "api", 3), rule("k8s_pods_spread", { namespace: "api", selector: "app=api", minNodes: 3 }, "api runs on all 3 nodes again")] },
      ],
      skills: ["troubleshooting", "cluster-admin", "operations"],
    },
  },
  {
    context:
      "Launch day. The marketing site goes live in 30 minutes and the namespace was assembled by three teams overnight. Nothing works: the site isn't reachable, the API isn't running, and the on-call channel is on fire.",
    problem: "Get the launch namespace fully working: https traffic for launch.local through the ingress controller to the web tier, and both tiers at full capacity. Several independent problems are hiding here.",
    resources: [
      "kubectl -n launch get all,ingress,quota,events",
      "curl -H 'Host: launch.local' http://localhost:8080/ (Traefik)",
      "/root/lab/handover/notes.md – the night shift's notes",
      "/root/lab/handover/api-token.txt – the API token the api tier expects",
    ],
    solutionMd: `
Work through it layer by layer:
1. **Ingress** – \`kubectl -n launch describe ingress launch\` shows \`ingressClassName: nginx\`, but this cluster's controller is **traefik** (\`kubectl get ingressclass\`). Fix the class.
2. **Service** – \`kubectl -n launch get endpointslices\` → the web Service selects \`app: website\`, Pods are \`app: web\`. Fix the selector.
3. **web Pods** – \`ImagePullBackOff\`: tag \`1.27-alpnie\`. Fix the image.
4. **api Pods** – \`CreateContainerConfigError\`: Secret **api-keys** (key \`API_TOKEN\`) doesn't exist. Create it from the handover file.
5. **Capacity** – only 3 Pods may exist: ResourceQuota \`pods: "3"\` while web(2) + api(2) need 4 (look for FailedCreate on the api ReplicaSet). Raise the quota (the notes allow up to 8).

**Takeaway:** in multi-fault incidents, fix in dependency order and re-check from the outside after each step; a green \`kubectl get pods\` doesn't prove users are served.
`,
    timeLimitMinutes: 45,
    lab: {
      slug: "scenario-k8s-launch-day",
      title: "The launch-day gauntlet",
      kind: "SCENARIO",
      difficulty: "EXPERT",
      stage: "EXPERT",
      estimatedMinutes: 45,
      objective: "Ship the launch.",
      conceptMd: "Real incidents stack failures: routing, selection, images, configuration and capacity at once.",
      instructionsMd: "Namespace **launch** must serve `launch.local` through the cluster's ingress controller from **2** web Pods, with **2** api Pods running using the provided token. You may raise the namespace quota to at most **8** Pods.",
      environment: {
        cluster: withIngress,
        files: {
          "handover/notes.md": "# Night shift notes\n\n- web: switched image to the new alpine tag, should be fine\n- ingress copied from the old cluster (that one ran ingress-nginx)\n- api needs Secret api-keys with API_TOKEN (token in api-token.txt) – didn't get to it\n- quota: finance says pods may go up to 8 in this namespace\n",
          "handover/api-token.txt": "lnch-7f3a9c2e-prod\n",
        },
        setup: `kubectl create namespace launch >/dev/null
${apply(`
apiVersion: v1
kind: ResourceQuota
metadata: { name: launch-quota, namespace: launch }
spec:
  hard: { pods: "3" }
---
apiVersion: v1
kind: ConfigMap
metadata: { name: web-page, namespace: launch }
data: { index.html: "launch ready\\n" }
---
apiVersion: apps/v1
kind: Deployment
metadata: { name: web, namespace: launch }
spec:
  replicas: 2
  selector: { matchLabels: { app: web } }
  template:
    metadata: { labels: { app: web } }
    spec:
      containers:
        - name: nginx
          image: nginx:1.27-alpnie # broken-image
          volumeMounts: [{ name: page, mountPath: /usr/share/nginx/html }]
      volumes: [{ name: page, configMap: { name: web-page } }]
---
apiVersion: v1
kind: Service
metadata: { name: web, namespace: launch }
spec:
  selector: { app: website }
  ports: [{ port: 80 }]
---
apiVersion: apps/v1
kind: Deployment
metadata: { name: api, namespace: launch }
spec:
  replicas: 2
  selector: { matchLabels: { app: api } }
  template:
    metadata: { labels: { app: api } }
    spec:
      containers:
        - name: api
          image: ${IMG.busybox}
          command: ["sh", "-c", "echo api up with token length \${#API_TOKEN}; exec sleep 1000000"]
          env:
            - name: API_TOKEN
              valueFrom: { secretKeyRef: { name: api-keys, key: API_TOKEN } }
---
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata: { name: launch, namespace: launch }
spec:
  ingressClassName: nginx
  rules:
    - host: launch.local
      http:
        paths:
          - path: /
            pathType: Prefix
            backend: { service: { name: web, port: { number: 80 } } }
`)}
${waitTraefik}`,
      },
      tasks: [
        { title: "Web tier", description: "2 web Pods on a valid image.", rules: [image("web", "launch", IMG.nginx, "nginx"), deploymentReady("web", "launch", 2)] },
        { title: "Service", description: "web selects the web Pods.", rules: [rule("k8s_service_endpoints", { name: "web", namespace: "launch", min: 2 }, "Service web has 2 ready endpoints")] },
        { title: "API tier", description: "api runs with its token.", rules: [rule("k8s_secret_key", { name: "api-keys", namespace: "launch", key: "API_TOKEN", equals: "lnch-7f3a9c2e-prod" }, "Secret api-keys holds the provided token"), deploymentReady("api", "launch", 2)] },
        {
          title: "Capacity within budget",
          description: "Quota raised, but not beyond 8 Pods.",
          rules: [field("resourcequota", "launch-quota", "launch", "spec.hard.pods", "gte", "4", "The quota allows at least 4 Pods"), field("resourcequota", "launch-quota", "launch", "spec.hard.pods", "lte", "8", "The quota allows at most 8 Pods")],
        },
        { title: "Live", description: "launch.local is served through Traefik.", rules: [exists("ingress", "launch", "launch"), sh("curl -sf --max-time 5 -H 'Host: launch.local' http://localhost:8080/ | grep -q 'launch ready'", "curl -H 'Host: launch.local' localhost:8080 returns the launch page")] },
      ],
      skills: ["troubleshooting", "ingress", "services", "configuration", "resource-management"],
    },
  },
];
