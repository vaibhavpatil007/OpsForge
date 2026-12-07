import { rule, type ModuleSpec } from "../types";
import { IMG, apply, exists, field, sh, single } from "./common";

export const k8sLevel1: ModuleSpec = {
  slug: "k8s-fundamentals",
  title: "Kubernetes Fundamentals",
  summary: "What Kubernetes does, how a cluster is put together, and your first Pods – created imperatively and from YAML.",
  stage: "BEGINNER",
  levelNumber: 1,
  topics: [
    "Why orchestration?", "Kubernetes architecture", "Control plane components", "Nodes, kubelet and container runtime",
    "kubectl", "Namespaces", "Pods", "Imperative vs declarative", "YAML manifests", "logs, describe, exec",
  ],
  lessons: [
    {
      slug: "k8s-why-kubernetes",
      title: "Why Kubernetes exists",
      estimatedMinutes: 7,
      contentMd: `
## From one host to a fleet
Docker solves *packaging*: an image runs the same everywhere. It does not decide **where** containers run, **restart them on another machine** when a server dies, **spread load**, roll out new versions without downtime, or give services **stable addresses** while containers come and go.

Kubernetes is a **control system** for that. You declare the state you want – "three replicas of this image, reachable at this name, with these limits" – and controllers work continuously to make reality match.

## Desired state and reconciliation
~~~
 you ──kubectl apply──▶ API server ──stores──▶ etcd (desired state)
                              ▲
     controllers & scheduler ─┘  watch, compare with reality, act
                              │
                         kubelets on nodes start/stop containers
~~~
Nothing in Kubernetes is "run once". If a Pod of a Deployment disappears, the ReplicaSet controller notices the gap and creates another. That loop – **observe, compare, act** – is the core idea; every later topic is a variation of it.

## What Kubernetes is not
- Not a build system: it runs images you built elsewhere (Docker, BuildKit, CI).
- Not a PaaS: it gives you building blocks (Pods, Services, volumes), not opinions about your app.
- Not free: it adds operational complexity. For one small service on one VM, Compose may be the better tool.

## Your lab cluster
Each Kubernetes lab gives you a **real k3s cluster** – a certified, lightweight Kubernetes distribution – running only for you. You are cluster-admin. Everything you create, break and fix is real API state, and validation reads that state.
`,
    },
    {
      slug: "k8s-architecture",
      title: "Cluster architecture: control plane and nodes",
      estimatedMinutes: 9,
      contentMd: `
## Control plane
| Component | Job |
|---|---|
| **kube-apiserver** | The only entry point. Authenticates, authorizes and validates every request, then reads/writes etcd. kubectl, controllers and kubelets all talk to it. |
| **etcd** | Consistent key-value store holding all cluster state. Lose it without a backup and you lose the cluster's memory. |
| **kube-scheduler** | Picks a node for each new Pod, based on requests, affinity, taints and more. It only *assigns*; it does not start anything. |
| **kube-controller-manager** | Runs the reconciliation loops: Deployments, ReplicaSets, Jobs, Nodes, EndpointSlices… |

## Nodes
| Component | Job |
|---|---|
| **kubelet** | Agent on every node. Watches the API for Pods assigned to its node and makes the container runtime run them; reports status back. |
| **container runtime** | containerd (or CRI-O) pulls images and runs containers through the CRI. |
| **kube-proxy** (or eBPF replacement) | Programs Service routing (iptables/IPVS) on the node. |

## Add-ons you will meet
CoreDNS (service discovery), a CNI plugin (pod networking – flannel in k3s), an ingress controller (Traefik in k3s), metrics-server (kubectl top, autoscaling), a storage provisioner (local-path in k3s).

## k3s specifics
k3s packages the control plane into one binary and, by default, stores state in SQLite through *kine* (embedded etcd is available with \`--cluster-init\`, used in the backup lab). The API, objects and behaviour are standard Kubernetes – everything you learn here applies to EKS, GKE, AKS and kubeadm clusters.

## Following a request
\`kubectl create deployment web --image=nginx\` → API server stores a Deployment → Deployment controller creates a ReplicaSet → ReplicaSet controller creates Pods (unscheduled) → scheduler binds each Pod to a node → that node's kubelet asks containerd to pull and start the container → kubelet reports \`Running\`.
`,
    },
    {
      slug: "k8s-kubectl-declarative",
      title: "kubectl, namespaces and the declarative model",
      estimatedMinutes: 8,
      contentMd: `
## kubectl shape
~~~
kubectl <verb> <resource> [name] [-n namespace] [flags]
kubectl get pods -A                 # all namespaces
kubectl get deploy web -o yaml      # full object
kubectl describe pod web-7c9f…      # human summary + recent events
kubectl explain deployment.spec.strategy   # built-in API docs
~~~
\`k\` is aliased to \`kubectl\` in your lab, with tab completion.

## Namespaces
A namespace is a name scope and a policy boundary (RBAC, quotas, network policies). Names must be unique per kind *within* a namespace. Nodes, PersistentVolumes and Namespaces themselves are cluster-scoped.

## Imperative vs declarative
| Imperative | Declarative |
|---|---|
| \`kubectl run\`, \`create\`, \`scale\`, \`set image\` | \`kubectl apply -f file.yaml\` |
| Quick experiments, generating YAML | Version-controlled, reviewable, repeatable |

A good habit: generate YAML imperatively, then manage it declaratively.
~~~bash
kubectl create deployment web --image=nginx:1.27-alpine --dry-run=client -o yaml > web.yaml
kubectl apply -f web.yaml
~~~

## Anatomy of a manifest
~~~yaml
apiVersion: v1          # API group/version
kind: Pod               # object type
metadata:
  name: api
  namespace: dev
  labels: { app: api }  # labels are how everything finds everything
spec:                   # desired state – written by you
  containers:
    - name: api
      image: nginx:1.27-alpine
      ports: [{ containerPort: 80 }]
# status: …              # observed state – written by the cluster
~~~
`,
    },
  ],
  labs: [
    {
      slug: "k8s-explore-cluster",
      title: "Explore your cluster",
      difficulty: "EASY",
      stage: "BEGINNER",
      estimatedMinutes: 12,
      objective: "Find your way around a real cluster with kubectl: nodes, versions, system components and namespaces.",
      conceptMd: "kubectl is a client of the API server. `get`, `describe` and `-o yaml` let you read any object; namespaces scope names.",
      instructionsMd: `
1. Look at the cluster: \`kubectl cluster-info\`, \`kubectl get nodes -o wide\`, \`kubectl version\`.
2. List what the platform runs for you: \`kubectl get pods -n kube-system\`. Which add-ons can you identify?
3. Write the **server** version (e.g. \`v1.35.11+k3s1\`) into \`/root/lab/answers/version.txt\`.
4. Write the name of your node into \`/root/lab/answers/node.txt\`.
5. Create a namespace called **explore** and give it the label \`owner=me\`.
`,
      environment: { cluster: single, setup: "mkdir -p /root/lab/answers" },
      tasks: [
        {
          title: "Record the server version",
          description: "Save the API server's version to answers/version.txt.",
          hint: "kubectl version prints both client and server versions; -o json makes the server one easy to pick.",
          rules: [
            sh(`test "$(tr -d ' \\n' < /root/lab/answers/version.txt)" = "$(kubectl version -o json | jq -r .serverVersion.gitVersion)"`, "answers/version.txt contains the server version", "Use the Server Version, not the client version."),
          ],
        },
        {
          title: "Record the node name",
          description: "Save your node's name to answers/node.txt.",
          rules: [sh(`kubectl get node "$(tr -d ' \\n' < /root/lab/answers/node.txt)" >/dev/null 2>&1`, "answers/node.txt names a node of this cluster", "kubectl get nodes lists node names in the first column.")],
        },
        {
          title: "Create a labelled namespace",
          description: "Namespace `explore` with label `owner=me`.",
          hint: "kubectl create namespace … then kubectl label namespace …",
          rules: [exists("namespace", "explore"), field("namespace", "explore", undefined, "metadata.labels.owner", "equals", "me", "Namespace explore has label owner=me")],
        },
      ],
      skills: ["kubectl"],
    },
    {
      slug: "k8s-first-pod",
      title: "Run your first Pods",
      difficulty: "EASY",
      stage: "BEGINNER",
      estimatedMinutes: 12,
      objective: "Create Pods imperatively, watch their lifecycle, and see that a Pod's phase follows its containers.",
      conceptMd: "A Pod is the smallest deployable unit: one or more containers sharing a network namespace and volumes. Its `status.phase` is Pending → Running → Succeeded/Failed.",
      instructionsMd: `
1. Run a long-lived Pod: \`kubectl run web --image=${IMG.nginx}\`. Watch it with \`kubectl get pods -w\` (Ctrl+C to stop).
2. Run a Pod named **hello** from \`${IMG.busybox}\` that prints \`hello from kubernetes\` and exits. Use \`--restart=Never\` – why does it matter?
3. Read its output with \`kubectl logs hello\`. What is its phase now?
4. Add the label \`tier=frontend\` to **web** (\`kubectl label pod …\`) and list pods with \`-L tier\` and \`-l tier=frontend\`.
`,
      environment: { cluster: single },
      tasks: [
        {
          title: "A running web Pod",
          description: `Pod \`web\` runs ${IMG.nginx} in the default namespace.`,
          rules: [
            rule("k8s_pods_running", { namespace: "default", selector: "run=web", min: 1 }, "Pod web is Running and Ready", "kubectl run labels the Pod run=web automatically."),
            rule("k8s_container_image", { kind: "pod", name: "web", namespace: "default", image: IMG.nginx }, `Pod web runs ${IMG.nginx}`),
          ],
        },
        {
          title: "A Pod that completes",
          description: "Pod `hello` prints a message and finishes successfully.",
          hint: "kubectl run hello --image=busybox:1.37 --restart=Never -- echo …",
          rules: [
            field("pod", "hello", "default", "status.phase", "equals", "Succeeded", "Pod hello finished with phase Succeeded", "Without --restart=Never the container restarts forever after exiting."),
            sh("kubectl logs hello | grep -q 'hello from kubernetes'", "hello printed 'hello from kubernetes'"),
          ],
        },
        {
          title: "Label it",
          description: "Pod `web` carries `tier=frontend`.",
          rules: [field("pod", "web", "default", "metadata.labels.tier", "equals", "frontend", "Pod web has label tier=frontend")],
        },
      ],
      skills: ["kubectl", "pods"],
    },
    {
      slug: "k8s-declarative-yaml",
      title: "Declare a Pod in YAML",
      difficulty: "EASY",
      stage: "BEGINNER",
      estimatedMinutes: 15,
      objective: "Write a manifest from scratch, apply it, change it, and apply again.",
      conceptMd: "`kubectl apply` sends your desired state; the cluster stores it and records what you applied, so later applies can compute changes.",
      instructionsMd: `
Write \`/root/lab/api-pod.yaml\` (use the **Editor** tab or vim) describing:

- a Pod named **api** in namespace **dev** (create the namespace first)
- labels \`app=api\` and \`env=dev\`
- one container \`api\` running \`${IMG.nginx}\`, exposing containerPort **80**
- an environment variable \`MODE=development\`

Apply it with \`kubectl apply -f api-pod.yaml\`. Then check what Kubernetes added: \`kubectl get pod api -n dev -o yaml\`.

> Tip: \`kubectl run api --image=${IMG.nginx} --dry-run=client -o yaml\` prints a starting point.
`,
      environment: { cluster: single },
      tasks: [
        {
          title: "Write the manifest",
          description: "api-pod.yaml exists and describes a Pod.",
          rules: [rule("file_contains", { path: "/root/lab/api-pod.yaml", pattern: "kind:\\s*Pod" }, "/root/lab/api-pod.yaml describes a Pod")],
        },
        {
          title: "Apply it declaratively",
          description: "Pod dev/api runs with the requested labels, port and env var, created with kubectl apply.",
          hint: "kubectl apply stores a last-applied-configuration annotation; kubectl create and run do not.",
          rules: [
            rule("k8s_pods_running", { namespace: "dev", selector: "app=api,env=dev", min: 1 }, "Pod dev/api is running with labels app=api, env=dev"),
            field("pod", "api", "dev", "spec.containers[0].ports[0].containerPort", "equals", 80, "Container port 80 is declared"),
            field("pod", "api", "dev", "spec.containers[0].env[name=MODE].value", "equals", "development", "MODE=development is set"),
            field("pod", "api", "dev", 'metadata.annotations["kubectl.kubernetes.io/last-applied-configuration"]', "exists", null, "The Pod was created with kubectl apply"),
          ],
        },
      ],
      skills: ["kubectl", "pods"],
    },
    {
      slug: "k8s-inspect-debug-pods",
      title: "Inspect and debug Pods",
      difficulty: "EASY",
      stage: "BEGINNER",
      estimatedMinutes: 15,
      objective: "Use logs, describe, exec and events – the four tools behind almost every Kubernetes investigation.",
      conceptMd: "`describe` shows events (scheduling, pulls, restarts). `logs` shows stdout/stderr (add `--previous` after a crash). `exec` runs a command inside a running container.",
      instructionsMd: `
A Pod called **vault-courier** in namespace **tools** was started for you. It prints a one-time code to its log.

1. Find the code in the Pod's logs and write it into \`/root/lab/answers/code.txt\`.
2. The Pod has two containers. Use \`kubectl exec\` into the **courier** container and create the file \`/tmp/visited\` containing \`yes\`.
3. Use \`kubectl describe pod\` and \`kubectl get events -n tools\` – which image does the **sidecar** container run? Write it into \`/root/lab/answers/sidecar-image.txt\`.
`,
      environment: {
        cluster: single,
        setup: `mkdir -p /root/lab/answers
kubectl create namespace tools >/dev/null
kubectl -n tools create configmap courier --from-literal=CODE="$(head -c 6 /dev/urandom | od -An -tx1 | tr -d ' \\n')" >/dev/null
${apply(`
apiVersion: v1
kind: Pod
metadata:
  name: vault-courier
  namespace: tools
  labels:
    app: vault-courier
spec:
  containers:
    - name: courier
      image: ${IMG.busybox}
      command: ["sh", "-c", "echo booting; echo one-time code: $(CODE); sleep 1000000"]
      env:
        - name: CODE
          valueFrom:
            configMapKeyRef: { name: courier, key: CODE }
    - name: sidecar
      image: ${IMG.redis}
`)}
kubectl -n tools wait --for=condition=Ready pod/vault-courier --timeout=120s >/dev/null`,
      },
      tasks: [
        {
          title: "Read the logs",
          description: "answers/code.txt holds the code printed by the courier container.",
          hint: "kubectl logs needs -c <container> when a Pod has more than one container.",
          rules: [sh(`test "$(tr -d ' \\n' < /root/lab/answers/code.txt)" = "$(kubectl -n tools get configmap courier -o jsonpath='{.data.CODE}')"`, "answers/code.txt contains the correct code")],
        },
        {
          title: "Exec into a container",
          description: "/tmp/visited exists in the courier container with content `yes`.",
          rules: [rule("k8s_pod_exec", { namespace: "tools", selector: "app=vault-courier", command: ["cat", "/tmp/visited"], container: "courier", contains: "yes" }, "courier:/tmp/visited contains yes")],
        },
        {
          title: "Describe it",
          description: "answers/sidecar-image.txt names the sidecar's image.",
          rules: [sh(`test "$(tr -d ' \\n' < /root/lab/answers/sidecar-image.txt)" = "${IMG.redis}"`, "The sidecar image is recorded correctly")],
        },
      ],
      skills: ["kubectl", "pods", "troubleshooting"],
    },
  ],
};
