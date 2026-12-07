import { rule, type ModuleSpec } from "../types";
import { IMG, NODES, apply, deploymentReady, exists, field, multi, sh, single, waitFor } from "./common";

export const k8sLevel9: ModuleSpec = {
  slug: "k8s-production",
  title: "Production Cluster Operations",
  summary: "Operate clusters like an SRE: drain nodes safely behind disruption budgets, share clusters with quotas and limit ranges, back up etcd, issue user credentials, and troubleshoot methodically.",
  stage: "EXPERT",
  levelNumber: 9,
  topics: ["Node maintenance", "cordon and drain", "PodDisruptionBudgets", "ResourceQuotas", "LimitRanges", "Multi-tenancy", "etcd backup and restore", "Certificates and CSRs", "kubeconfig", "Cluster upgrades", "Troubleshooting methodology"],
  lessons: [
    {
      slug: "k8s-maintenance-pdb",
      title: "Node maintenance and disruption budgets",
      estimatedMinutes: 8,
      contentMd: `
## Taking a node out of service
~~~bash
kubectl cordon node-2        # no new Pods (SchedulingDisabled)
kubectl drain node-2 --ignore-daemonsets --delete-emptydir-data
#   evicts every Pod (respecting PodDisruptionBudgets); controllers recreate them elsewhere
# … patch, reboot, upgrade kubelet …
kubectl uncordon node-2
~~~
Bare Pods (no controller) block a drain unless you add \`--force\` – they would be lost.

## PodDisruptionBudget
Limits *voluntary* disruptions (drains, cluster-autoscaler scale-down, \`kubectl delete\` via the eviction API) – not node crashes.
~~~yaml
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata: { name: web }
spec:
  minAvailable: 3            # or maxUnavailable: 1
  selector: { matchLabels: { app: web } }
~~~
An eviction that would break the budget is refused (HTTP 429) and \`kubectl drain\` retries until the replacement is ready elsewhere. A PDB that can never be satisfied (e.g. \`minAvailable\` = replicas) blocks drains forever – a common upgrade blocker.

## Upgrades (kubeadm-style clusters)
Control plane first, one minor version at a time (1.34 → 1.35), then nodes one by one: drain → upgrade kubelet → uncordon. Check API deprecations before each hop. Managed services (EKS/GKE/AKS) automate the mechanics but not the deprecation work.
`,
    },
    {
      slug: "k8s-multi-tenancy",
      title: "Sharing a cluster: quotas and limit ranges",
      estimatedMinutes: 7,
      contentMd: `
**ResourceQuota** caps the total a namespace can consume or create:
~~~yaml
apiVersion: v1
kind: ResourceQuota
metadata: { name: team-quota, namespace: team-b }
spec:
  hard:
    pods: "6"
    requests.cpu: "1"
    requests.memory: 1Gi
    limits.memory: 2Gi
~~~
Once a quota covers \`requests.cpu\`/\`limits.memory\`, **every new Pod must declare them** or it is rejected – which is why quotas are paired with a **LimitRange** that fills in defaults:
~~~yaml
apiVersion: v1
kind: LimitRange
metadata: { name: defaults, namespace: team-b }
spec:
  limits:
    - type: Container
      defaultRequest: { cpu: 100m, memory: 128Mi }
      default:        { cpu: 200m, memory: 256Mi }   # default *limits*
      max:            { memory: 1Gi }
~~~
Quota rejections show up as **FailedCreate events on the ReplicaSet**, not on a Pod (there is no Pod). \`kubectl describe quota\` shows used vs hard.

Multi-tenancy is layered: namespaces + RBAC + quotas/limits + NetworkPolicies + Pod Security Admission. Strong isolation between untrusted tenants usually means separate clusters or sandboxed runtimes.
`,
    },
    {
      slug: "k8s-etcd-certs",
      title: "etcd backups and cluster credentials",
      estimatedMinutes: 9,
      contentMd: `
## etcd
etcd holds every object. Back it up regularly and **test restores**.
- kubeadm clusters: \`ETCDCTL_API=3 etcdctl snapshot save snap.db --endpoints=https://127.0.0.1:2379 --cacert=… --cert=… --key=…\`; restore with \`etcdutl snapshot restore\` into a new data dir and point etcd at it.
- k3s with embedded etcd: \`k3s etcd-snapshot save --name pre-upgrade\` (scheduled snapshots are on by default); restore with \`k3s server --cluster-reset --cluster-reset-restore-path=<file>\`.
- A snapshot contains Secrets – encrypt and protect backups like production credentials.
- Restoring etcd rolls back *the API state*, not the data in your PersistentVolumes – back those up separately (Velero, storage snapshots).

## Certificates and kubeconfig
Kubernetes authenticates users with client certificates, OIDC tokens or cloud IAM – it has **no user objects**. A client certificate's **CN** is the username and each **O** is a group.

Issuing a certificate through the API:
1. \`openssl genrsa\` + \`openssl req -subj "/CN=bob/O=dev-team"\` → private key and CSR
2. Create a \`CertificateSigningRequest\` with \`signerName: kubernetes.io/kube-apiserver-client\` and \`usages: [client auth]\`
3. \`kubectl certificate approve bob\` → the signed certificate appears in \`status.certificate\`
4. Build a kubeconfig: cluster (server + CA), user (cert + key), context

Grant permissions with RBAC to the user **or the group**. Prefer short-lived certificates (\`expirationSeconds\`) or OIDC – client certificates cannot be revoked individually.
`,
    },
    {
      slug: "k8s-troubleshooting-method",
      title: "A troubleshooting method that scales",
      estimatedMinutes: 8,
      contentMd: `
Work **outside in** and let the cluster tell you:

| Symptom | First commands | Usual causes |
|---|---|---|
| \`Pending\` | \`describe pod\` → Events | requests too big, taints, nodeSelector/affinity, PVC unbound, quota |
| \`ImagePullBackOff\` / \`ErrImagePull\` | \`describe pod\` | tag typo, private registry without imagePullSecret, rate limits |
| \`CrashLoopBackOff\` | \`logs --previous\`, \`describe\` (exit code) | app error, missing config/secret, bad command, failing liveness probe |
| \`OOMKilled\` (137) | \`describe\` → Last State | memory limit too low, leak |
| \`CreateContainerConfigError\` | \`describe\` | referenced ConfigMap/Secret/key missing |
| Running but no traffic | \`get endpointslices\`, \`describe svc\` | selector mismatch, wrong targetPort, readiness failing, NetworkPolicy |
| Rollout stuck | \`rollout status\`, \`get rs\`, \`describe rs\` | readiness, image, quota (FailedCreate), PDB during drains |
| Node \`NotReady\` | \`describe node\`, kubelet logs | kubelet/runtime down, disk/memory pressure, network |

Rules of thumb: read **events** before guessing; compare **desired vs observed** (\`spec\` vs \`status\`); change one thing at a time; and after the fix, remove the cause (a probe, a quota, a runbook), not just the symptom.
`,
    },
  ],
  labs: [
    {
      slug: "k8s-drain-node",
      title: "Drain a node behind a disruption budget",
      difficulty: "HARD",
      stage: "EXPERT",
      estimatedMinutes: 20,
      objective: "Take a node out of service for maintenance without ever dropping below the application's minimum capacity.",
      conceptMd: "PodDisruptionBudgets make drains wait for replacements; cordon prevents new scheduling.",
      instructionsMd: `
Deployment **web** (namespace **prod-apps**, 4 replicas) is spread across all three nodes. **${NODES.agent1}** needs a kernel patch.

1. Create PodDisruptionBudget **web** requiring **at least 3** \`app=web\` Pods available.
2. In a second terminal tab, watch: \`kubectl -n prod-apps get pods -o wide -w\`.
3. Drain **${NODES.agent1}** (it also has a DaemonSet Pod – which flag is needed?).
4. Leave the node cordoned – the "patch" is still running. Describe what you would do once it is done.
`,
      environment: {
        cluster: multi,
        setup: `kubectl create namespace prod-apps >/dev/null
${apply(`
apiVersion: apps/v1
kind: Deployment
metadata: { name: web, namespace: prod-apps }
spec:
  replicas: 4
  selector: { matchLabels: { app: web } }
  template:
    metadata: { labels: { app: web } }
    spec:
      topologySpreadConstraints:
        - maxSkew: 1
          topologyKey: kubernetes.io/hostname
          whenUnsatisfiable: ScheduleAnyway
          labelSelector: { matchLabels: { app: web } }
      containers:
        - name: nginx
          image: ${IMG.nginx}
          readinessProbe: { httpGet: { path: /, port: 80 }, periodSeconds: 2 }
---
apiVersion: apps/v1
kind: DaemonSet
metadata: { name: log-agent, namespace: prod-apps }
spec:
  selector: { matchLabels: { app: log-agent } }
  template:
    metadata: { labels: { app: log-agent } }
    spec:
      containers:
        - name: agent
          image: ${IMG.busybox}
          command: ["sleep", "1000000"]
`)}
${waitFor("web", "prod-apps")}`,
      },
      tasks: [
        { title: "Disruption budget", description: "PDB web with minAvailable 3.", rules: [exists("poddisruptionbudget", "web", "prod-apps"), field("poddisruptionbudget", "web", "prod-apps", "spec.minAvailable", "equals", 3, "minAvailable is 3")] },
        {
          title: "Drain",
          description: `${NODES.agent1} is cordoned and holds no web Pods.`,
          rules: [
            rule("k8s_node_schedulable", { node: NODES.agent1, expect: false }, `${NODES.agent1} is cordoned`),
            rule("k8s_pods_on_node", { namespace: "prod-apps", selector: "app=web", node: NODES.agent1, expect: false }, `No web Pod remains on ${NODES.agent1}`),
            deploymentReady("web", "prod-apps", 4),
          ],
        },
      ],
      skills: ["operations", "cluster-admin", "reliability"],
    },
    {
      slug: "k8s-quota-limitrange",
      title: "Quotas and default limits for a team",
      difficulty: "HARD",
      stage: "EXPERT",
      estimatedMinutes: 18,
      objective: "Cap a namespace's consumption and give every container sensible defaults.",
      conceptMd: "ResourceQuota limits the namespace total; LimitRange supplies per-container defaults so Pods remain admissible.",
      instructionsMd: `
Team B gets namespace **team-b**.

1. ResourceQuota **team-b-quota**: \`pods: 6\`, \`requests.cpu: 1\`, \`requests.memory: 1Gi\`, \`limits.memory: 2Gi\`.
2. LimitRange **defaults** for containers: default request \`cpu 100m / memory 128Mi\`, default limit \`cpu 200m / memory 256Mi\`.
3. Create Deployment **worker** (Pod label \`app=worker\`, \`${IMG.busybox}\`, \`sleep 1000000\`, **no resources in the manifest**) with 3 replicas and check the Pods' resources.
4. Scale worker to 10. How many Pods exist, and where do you find out why? Scale back to 3.
`,
      environment: { cluster: single, setup: "kubectl create namespace team-b >/dev/null" },
      tasks: [
        {
          title: "Quota",
          description: "team-b-quota caps the namespace.",
          rules: [
            field("resourcequota", "team-b-quota", "team-b", "spec.hard.pods", "equals", "6", "pods: 6"),
            field("resourcequota", "team-b-quota", "team-b", 'spec.hard["requests.cpu"]', "quantity", "1", "requests.cpu: 1"),
            field("resourcequota", "team-b-quota", "team-b", 'spec.hard["requests.memory"]', "quantity", "1Gi", "requests.memory: 1Gi"),
            field("resourcequota", "team-b-quota", "team-b", 'spec.hard["limits.memory"]', "quantity", "2Gi", "limits.memory: 2Gi"),
          ],
        },
        {
          title: "Defaults",
          description: "LimitRange defaults applied to worker's Pods.",
          rules: [
            field("limitrange", "defaults", "team-b", "spec.limits[type=Container].default.memory", "quantity", "256Mi", "Default memory limit is 256Mi"),
            field("limitrange", "defaults", "team-b", "spec.limits[type=Container].defaultRequest.cpu", "quantity", "100m", "Default CPU request is 100m"),
            deploymentReady("worker", "team-b", 3),
            sh("kubectl -n team-b get pods -l app=worker -o jsonpath='{range .items[*]}{.spec.containers[0].resources.limits.memory}{\"\\n\"}{end}' | grep -qx 256Mi", "worker's Pods received the default 256Mi memory limit", "Defaults are applied at Pod creation – Pods created before the LimitRange keep their (empty) resources."),
          ],
        },
      ],
      skills: ["resource-management", "operations", "cluster-admin"],
    },
    {
      slug: "k8s-etcd-snapshot",
      title: "Back up the cluster's etcd",
      difficulty: "HARD",
      stage: "EXPERT",
      estimatedMinutes: 15,
      objective: "Take an on-demand etcd snapshot before a risky change and store a copy outside the node.",
      conceptMd: "This cluster runs k3s with embedded etcd; `k3s etcd-snapshot` wraps etcd's snapshot API.",
      instructionsMd: `
Your cluster's control plane runs in the node container **${NODES.server}** with embedded etcd.

1. Record a marker: ConfigMap **release-marker** in **default** with \`version=2026.12\`.
2. Take a snapshot named **pre-upgrade**:
   \`docker exec ${NODES.server} k3s etcd-snapshot save --name pre-upgrade\`
3. List snapshots: \`docker exec ${NODES.server} k3s etcd-snapshot ls\`.
4. A backup on the same machine isn't a backup. Copy the snapshot file out of the node into \`/root/lab/backups/\` (\`docker cp\`; snapshots live in \`/var/lib/rancher/k3s/server/db/snapshots/\`).

Restoring (\`k3s server --cluster-reset --cluster-reset-restore-path=…\`) stops the control plane, so it is explained in the lesson rather than run here.
`,
      environment: { cluster: { profile: "single", etcd: true }, setup: "mkdir -p /root/lab/backups" },
      tasks: [
        { title: "Marker", description: "release-marker exists.", rules: [rule("k8s_configmap_key", { name: "release-marker", namespace: "default", key: "version", equals: "2026.12" }, "release-marker has version=2026.12")] },
        { title: "Snapshot", description: "pre-upgrade snapshot exists on the node.", rules: [sh(`docker exec ${NODES.server} sh -c 'ls /var/lib/rancher/k3s/server/db/snapshots/' | grep -q '^pre-upgrade'`, "A snapshot named pre-upgrade… exists on the server node")] },
        { title: "Off-node copy", description: "A copy is in /root/lab/backups.", rules: [sh("test -n \"$(find /root/lab/backups -name 'pre-upgrade*' -size +100k 2>/dev/null)\"", "/root/lab/backups contains the pre-upgrade snapshot")] },
      ],
      skills: ["cluster-admin", "operations"],
    },
    {
      slug: "k8s-user-certificates",
      title: "Issue a user certificate and kubeconfig",
      difficulty: "EXPERT",
      stage: "EXPERT",
      estimatedMinutes: 25,
      objective: "Create credentials for a new engineer through the CertificateSigningRequest API and grant access by group.",
      conceptMd: "A client certificate's CN is the user name and O the groups; RBAC grants permissions to either.",
      instructionsMd: `
New engineer **bob** joins the **dev-team** group. Work in \`/root/lab\`.

1. Key + CSR: \`openssl genrsa -out bob.key 2048\` and \`openssl req -new -key bob.key -subj "/CN=bob/O=dev-team" -out bob.csr\`.
2. Create CertificateSigningRequest **bob** (\`signerName: kubernetes.io/kube-apiserver-client\`, \`usages: [client auth]\`, \`expirationSeconds: 86400\`, \`request: $(base64 -w0 bob.csr)\`), approve it, and save the certificate as \`bob.crt\`.
3. Build \`/root/lab/bob.kubeconfig\` with the same cluster server and CA as your admin config (\`kubectl config view --raw\`), user **bob** with the embedded cert and key, and a current context.
4. Grant the **group** \`dev-team\` the built-in ClusterRole **view** in namespace **dev** only (RoleBinding **dev-team-view**).
5. Test: \`kubectl --kubeconfig bob.kubeconfig auth whoami\`, \`… get pods -n dev\`, \`… get pods -n default\`.
`,
      environment: { cluster: single, setup: `kubectl create namespace dev >/dev/null\nkubectl -n dev create deployment sample --image=${IMG.nginx} >/dev/null` },
      tasks: [
        {
          title: "Signed certificate",
          description: "CSR bob is approved and issued.",
          rules: [
            field("certificatesigningrequest", "bob", undefined, "spec.signerName", "equals", "kubernetes.io/kube-apiserver-client", "CSR bob uses the kube-apiserver-client signer"),
            field("certificatesigningrequest", "bob", undefined, "status.conditions[type=Approved].status", "equals", "True", "CSR bob is approved"),
            field("certificatesigningrequest", "bob", undefined, "status.certificate", "exists", null, "A certificate was issued"),
          ],
        },
        {
          title: "Working kubeconfig",
          description: "bob.kubeconfig authenticates as bob in group dev-team.",
          rules: [
            sh("test \"$(kubectl --kubeconfig /root/lab/bob.kubeconfig auth whoami -o jsonpath='{.status.userInfo.username}')\" = bob", "bob.kubeconfig authenticates as user bob"),
            sh("kubectl --kubeconfig /root/lab/bob.kubeconfig auth whoami -o jsonpath='{.status.userInfo.groups}' | grep -q dev-team", "bob is in group dev-team"),
          ],
        },
        {
          title: "Group-based access",
          description: "View in dev, nothing in default.",
          rules: [
            field("rolebinding", "dev-team-view", "dev", "subjects[0].kind", "equals", "Group", "dev-team-view binds a Group"),
            sh("kubectl --kubeconfig /root/lab/bob.kubeconfig get pods -n dev >/dev/null", "bob can list Pods in dev"),
            sh("! kubectl --kubeconfig /root/lab/bob.kubeconfig get pods -n default >/dev/null 2>&1", "bob cannot list Pods in default"),
            sh("! kubectl --kubeconfig /root/lab/bob.kubeconfig -n dev delete deploy sample --dry-run=server >/dev/null 2>&1", "bob cannot delete workloads in dev"),
          ],
        },
      ],
      skills: ["cluster-admin", "rbac", "security"],
    },
  ],
};
