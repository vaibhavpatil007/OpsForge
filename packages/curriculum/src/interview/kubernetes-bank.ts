import { K8S_DOCS as D, kp, type InterviewQuestionSpec } from "./types";

/**
 * Original Kubernetes interview questions written for OpsForge and checked
 * against the official documentation listed in `sources`. Two per format;
 * weekOffset spreads them over the weekly challenge calendar alongside Docker.
 */
export const kubernetesInterviewBank: InterviewQuestionSpec[] = [
  // ───────────── MULTIPLE_CHOICE ─────────────
  {
    slug: "k8s-iq-mcq-readiness-vs-liveness",
    format: "MULTIPLE_CHOICE",
    difficulty: "EASY",
    level: "BEGINNER",
    category: "kubernetes",
    topics: ["probes", "services"],
    title: "What a failing readiness probe does",
    promptMd: "A Pod's **readiness** probe starts failing while its liveness probe keeps passing. What does Kubernetes do?",
    options: [
      { id: "a", text: "Restarts the container after failureThreshold failures." },
      { id: "b", text: "Removes the Pod from the endpoints of every Service that selects it, without restarting it." },
      { id: "c", text: "Deletes the Pod so its ReplicaSet creates a new one on another node." },
      { id: "d", text: "Nothing until the liveness probe fails too." },
    ],
    correctOptionId: "b",
    referenceAnswerMd: "**b.** Readiness controls traffic: an unready Pod is marked not-ready in EndpointSlices and stops receiving Service traffic, but keeps running. Restarts are the liveness probe's job; Pods are never deleted because of probes.",
    explanationMd: "The distinction between 'stop sending traffic' and 'restart' is the core of probe design – and why liveness probes must not check dependencies.",
    keyPoints: [kp("Readiness removes from endpoints, no restart", "endpoint", "traffic")],
    hints: ["Which probe is about traffic, which about process health?"],
    relatedLabSlugs: ["k8s-health-probes", "scenario-k8s-not-ready"],
    timeMinutes: 2,
    sources: [D.probes, D.podLifecycle],
    weekOffset: -3,
  },
  {
    slug: "k8s-iq-mcq-pvc-storageclass",
    format: "MULTIPLE_CHOICE",
    difficulty: "MEDIUM",
    level: "INTERMEDIATE",
    category: "kubernetes",
    topics: ["storage"],
    title: "A PVC that stays Pending",
    promptMd: "You create a PVC on a cluster whose default StorageClass uses `volumeBindingMode: WaitForFirstConsumer`. No Pod uses the claim yet. `kubectl get pvc` shows **Pending**. What is true?",
    options: [
      { id: "a", text: "The provisioner is broken; check its logs." },
      { id: "b", text: "This is expected: the volume is provisioned only when a Pod using the claim is scheduled, so it can be created in the right topology." },
      { id: "c", text: "The claim requests more storage than the node has." },
      { id: "d", text: "PVCs are always Pending until an administrator creates a matching PersistentVolume." },
    ],
    correctOptionId: "b",
    referenceAnswerMd: "**b.** With `WaitForFirstConsumer` the binding (and dynamic provisioning) is delayed until a Pod using the PVC is scheduled, so the volume lands in a zone/node the Pod can use. Pending *with* a scheduled consumer would be a real problem.",
    explanationMd: "Knowing binding modes avoids chasing a non-problem – and explains why local and zonal storage use this mode.",
    keyPoints: [kp("WaitForFirstConsumer delays binding until a Pod is scheduled", "waitforfirstconsumer", "consumer", "scheduled")],
    hints: ["Read the binding mode's name literally."],
    relatedLabSlugs: ["k8s-pvc-persistence", "scenario-k8s-pvc-pending"],
    timeMinutes: 2,
    sources: [D.pv],
    weekOffset: 0,
  },

  // ───────────── EXPLAIN_OUTPUT ─────────────
  {
    slug: "k8s-iq-explain-pending-events",
    format: "EXPLAIN_OUTPUT",
    difficulty: "MEDIUM",
    level: "INTERMEDIATE",
    category: "kubernetes-troubleshooting",
    topics: ["scheduling", "troubleshooting"],
    title: "Read the scheduler's verdict",
    promptMd: "Explain this event in plain language and list what you would check or change:\n\n```\nWarning  FailedScheduling  default-scheduler  0/3 nodes are available:\n  1 node(s) had untolerated taint {dedicated: ml},\n  2 Insufficient memory.\n  preemption: 0/3 nodes are available: 1 Preemption is not helpful for scheduling,\n  2 No preemption victims found for incoming pod.\n```",
    referenceAnswerMd: `
No node passed the scheduler's **filters**:
- 1 node is tainted \`dedicated=ml\` and the Pod has no matching **toleration** – it's reserved for other workloads.
- On the other 2 nodes the sum of existing **memory requests** plus this Pod's request exceeds allocatable memory ("Insufficient memory" is about *requests*, not actual usage).
- Preemption couldn't help: no lower-priority Pods to evict would make room.

Actions: check the Pod's memory request (\`kubectl describe pod\`, is it realistic?), check nodes' allocated resources (\`kubectl describe node\` → *Allocated resources*), consider lowering requests, adding capacity (or cluster autoscaling), or – only if this workload *belongs* on the ml node – adding a toleration plus a nodeSelector.
`,
    explanationMd: "Strong answers separate the two independent causes and know that scheduling uses requests, not live usage.",
    keyPoints: [
      kp("Taint without a toleration blocks one node", "taint", "toleration"),
      kp("Insufficient memory refers to requests vs allocatable", "request", "allocatable"),
      kp("Preemption found no victims", "preemption", "priority", "evict"),
      kp("Concrete actions: lower requests, add capacity, toleration only if appropriate", "lower", "capacity", "autoscal", "node", "describe"),
    ],
    hints: ["Count the nodes: 1 + 2 = 3.", "Does the scheduler look at actual memory usage?"],
    relatedLabSlugs: ["k8s-taints-tolerations", "scenario-k8s-pending-pods"],
    timeMinutes: 6,
    sources: [D.taints, D.resources],
    weekOffset: -2,
  },
  {
    slug: "k8s-iq-explain-get-pods",
    format: "EXPLAIN_OUTPUT",
    difficulty: "EASY",
    level: "BEGINNER",
    category: "kubernetes-troubleshooting",
    topics: ["troubleshooting", "pods"],
    title: "Three Pods, three different problems",
    promptMd: "What is going on with each Pod, and which command would you run next for each?\n\n```\nNAME                      READY   STATUS                       RESTARTS      AGE\napi-6c9d7f7b9-2xkqp       0/1     CrashLoopBackOff             6 (2m ago)    9m\nweb-5f8d9c6b4-lq7wz       0/1     ImagePullBackOff             0             4m\nworker-7b6c5d4f8-9hj2k    0/1     CreateContainerConfigError   0             4m\n```",
    referenceAnswerMd: `
- **api – CrashLoopBackOff**: the container starts and exits repeatedly; restarts back off exponentially. Next: \`kubectl logs api-… --previous\` (why the last run died) and \`kubectl describe pod\` (exit code, OOMKilled, probe failures).
- **web – ImagePullBackOff**: the image can't be pulled – wrong name/tag, missing \`imagePullSecrets\` for a private registry, or registry limits. Next: \`kubectl describe pod web-…\` → Events show the exact pull error.
- **worker – CreateContainerConfigError**: the container can't even be configured – usually a referenced ConfigMap/Secret or key doesn't exist. Next: \`kubectl describe pod worker-…\`, then \`kubectl get secret/configmap\`.
`,
    explanationMd: "Each status points at a different layer: the app, the image distribution, the configuration.",
    keyPoints: [
      kp("CrashLoopBackOff: app exits; logs --previous", "previous", "exit", "logs"),
      kp("ImagePullBackOff: image name/tag/registry auth", "tag", "registry", "pull secret", "imagepullsecret", "image name"),
      kp("CreateContainerConfigError: missing ConfigMap/Secret or key", "secret", "configmap"),
      kp("Use describe/events", "describe", "event"),
    ],
    hints: ["Which of them ever ran?"],
    relatedLabSlugs: ["scenario-k8s-crashloop", "scenario-k8s-imagepull", "scenario-k8s-launch-day"],
    timeMinutes: 5,
    sources: [D.debugPods, D.podLifecycle],
    weekOffset: -1,
  },

  // ───────────── TROUBLESHOOTING ─────────────
  {
    slug: "k8s-iq-troubleshoot-service-no-traffic",
    format: "TROUBLESHOOTING",
    difficulty: "MEDIUM",
    level: "INTERMEDIATE",
    category: "kubernetes-troubleshooting",
    topics: ["services", "networking", "troubleshooting"],
    title: "The Service that answers nothing",
    scenarioMd: "A team reports that `curl http://orders.shop` from another Pod times out or is refused. The orders Pods are Running and their logs look normal.",
    promptMd: "Walk through how you would find the cause, in order, with the commands you'd use.",
    referenceAnswerMd: `
1. **Endpoints** – \`kubectl -n shop get endpointslices -l kubernetes.io/service-name=orders\` (or \`describe svc orders\`).
   - *None*: the Service **selector** matches no **ready** Pods → compare \`spec.selector\` with \`kubectl get pods --show-labels\`; check READY column / readiness probes.
2. **Ports** – endpoints exist but connections are refused → \`targetPort\` doesn't match the port the container actually listens on (\`kubectl exec … -- netstat -lnt\`, container \`ports\`, named ports).
3. **DNS** – from a debug Pod in the *client's* namespace: \`nslookup orders.shop\`. Short names only work within the same namespace.
4. **Policy** – \`kubectl get networkpolicy -A\`: a policy selecting the server (ingress) or client (egress, including DNS) may drop traffic → timeouts rather than refusals.
5. **Bypass** – curl a Pod IP directly from a debug Pod to split "app problem" from "Service/network problem".
`,
    explanationMd: "Interviewers want a systematic order (selector → readiness → port → DNS → policy), not random restarts.",
    keyPoints: [
      kp("Check endpoints/EndpointSlices", "endpoint"),
      kp("Selector vs Pod labels; readiness", "selector", "label", "ready"),
      kp("targetPort vs container port", "targetport", "target port", "port"),
      kp("DNS / namespace naming", "dns", "nslookup", "namespace"),
      kp("NetworkPolicies", "networkpolic", "network polic"),
    ],
    hints: ["What does a Service need in order to forward anything?"],
    relatedLabSlugs: ["k8s-fix-service-routing", "scenario-k8s-not-ready", "k8s-cross-namespace-dns"],
    practicalLabSlug: "k8s-fix-service-routing",
    timeMinutes: 8,
    sources: [D.service, D.dns, D.networkPolicies],
    weekOffset: -3,
  },
  {
    slug: "k8s-iq-troubleshoot-oomkilled",
    format: "TROUBLESHOOTING",
    difficulty: "MEDIUM",
    level: "INTERMEDIATE",
    category: "kubernetes-troubleshooting",
    topics: ["resources", "troubleshooting"],
    title: "Restarts with exit code 137",
    scenarioMd: "A Java service restarts a few times a day. `kubectl describe pod` shows `Last State: Terminated, Reason: OOMKilled, Exit Code: 137`. The JVM is started with `-Xmx` equal to the container's memory limit.",
    promptMd: "Explain what is happening and how you would fix it properly.",
    referenceAnswerMd: `
**137 = 128 + 9 (SIGKILL).** With reason **OOMKilled** the container's memory cgroup hit its **limit** and the kernel killed it; the kubelet restarted it.

Why here: \`-Xmx\` caps only the **heap**. The JVM also uses metaspace, thread stacks, code cache, direct buffers and GC structures – so total RSS exceeds a limit set equal to Xmx.

Fix:
- Size the heap **below** the limit (e.g. \`-XX:MaxRAMPercentage=75\` so it follows the container limit), and/or raise the limit based on measured usage (\`kubectl top\`, metrics over time).
- Set memory **request = limit** for predictable scheduling (Guaranteed-ish), and add alerting on restarts/OOM.
- Not a fix: removing the limit (moves the problem to node-level OOM and evictions of neighbours).
`,
    explanationMd: "Good answers decode 137, distinguish cgroup OOM from node pressure eviction, and know JVM non-heap memory.",
    keyPoints: [
      kp("137 = SIGKILL from the OOM killer at the memory limit", "137", "sigkill", "oom", "limit"),
      kp("Heap (Xmx) is not total JVM memory", "heap", "metaspace", "non-heap", "off-heap", "thread"),
      kp("Fix: heap below limit / MaxRAMPercentage / raise limit from measurements", "maxrampercentage", "raise", "increase", "measure", "top"),
      kp("Don't just remove limits", "remove", "without limit", "noisy", "evict"),
    ],
    hints: ["What does -Xmx actually limit?"],
    relatedLabSlugs: ["scenario-k8s-oomkilled", "k8s-requests-limits-qos"],
    practicalLabSlug: "scenario-k8s-oomkilled",
    timeMinutes: 6,
    sources: [D.resources, D.qos],
    weekOffset: 1,
  },

  // ───────────── SCENARIO ─────────────
  {
    slug: "k8s-iq-scenario-zero-downtime",
    format: "SCENARIO",
    difficulty: "MEDIUM",
    level: "INTERMEDIATE",
    category: "kubernetes",
    topics: ["deployments", "probes", "reliability"],
    title: "Make deploys invisible to users",
    scenarioMd: "Every deploy of the checkout service causes a burst of 502s for about 20 seconds. It runs 4 replicas behind an Ingress, uses the default Deployment strategy and has no probes.",
    promptMd: "What causes the errors, and what would you change so deployments are zero-downtime?",
    referenceAnswerMd: `
Causes:
- **No readiness probe** – new Pods get traffic as soon as the container starts, before the app listens/warms up.
- **Default strategy** (maxUnavailable 25%) removes old Pods before replacements are proven ready.
- **Termination race** – a terminating Pod may still receive requests until endpoints/proxies update, while the app already stops accepting connections on SIGTERM.

Changes:
1. Add a **readinessProbe** on a cheap endpoint that reflects "can serve".
2. \`strategy.rollingUpdate: {maxUnavailable: 0, maxSurge: 1}\` (or 25%).
3. Graceful shutdown: handle SIGTERM (finish in-flight requests), add a short \`preStop\` sleep (e.g. 5–10 s) so endpoint removal propagates before the process stops, and keep \`terminationGracePeriodSeconds\` above that.
4. Optionally \`minReadySeconds\` and a **PodDisruptionBudget** for node maintenance.
`,
    explanationMd: "The termination race (preStop + graceful SIGTERM) separates experienced answers from textbook ones.",
    keyPoints: [
      kp("Readiness probe so only ready Pods get traffic", "readiness"),
      kp("maxUnavailable 0 / maxSurge", "maxunavailable", "maxsurge"),
      kp("Graceful shutdown: SIGTERM handling, preStop delay, grace period", "sigterm", "prestop", "graceful", "terminationgraceperiod"),
      kp("PDB or minReadySeconds", "pdb", "disruption", "minreadyseconds"),
    ],
    hints: ["When does a new Pod start receiving traffic?", "What happens to requests in flight when an old Pod is told to stop?"],
    relatedLabSlugs: ["k8s-rolling-update", "k8s-health-probes"],
    practicalLabSlug: "k8s-rolling-update",
    timeMinutes: 8,
    sources: [D.deployment, D.probes, D.podLifecycle],
    weekOffset: -2,
  },
  {
    slug: "k8s-iq-scenario-stateful-choice",
    format: "SCENARIO",
    difficulty: "HARD",
    level: "ADVANCED",
    category: "kubernetes",
    topics: ["storage", "stateful"],
    title: "Deployment or StatefulSet for the database?",
    scenarioMd: "A team wants to run a 3-node replicated PostgreSQL cluster on Kubernetes and proposes a Deployment with 3 replicas sharing one ReadWriteMany PVC.",
    promptMd: "What is wrong with the proposal, and what would you recommend instead?",
    referenceAnswerMd: `
Problems:
- Replicas of a database need **their own** data directories; three Postgres instances on one shared volume will corrupt data (and RWX filesystems are usually a poor fit for database I/O).
- Deployment Pods are interchangeable with random names – replication needs **stable identities** (who is primary, who replicates from whom) and stable DNS names.

Recommend:
- A **StatefulSet** (\`postgres-0/1/2\`) with a **headless Service** for per-Pod DNS and **volumeClaimTemplates** (RWO) so each member has its own volume that follows it.
- Replication/failover isn't provided by the StatefulSet – use a proven **operator** (CloudNativePG, Zalando, Crunchy) or the cloud's managed database, with backups (WAL archiving) tested by restores.
- Plus: anti-affinity across nodes/zones, a PDB, resource requests = limits, and a StorageClass with suitable performance and \`Retain\` if appropriate.
`,
    explanationMd: "The key insight is identity + per-member storage, and that StatefulSets don't make software clustered by themselves.",
    keyPoints: [
      kp("Shared volume across DB replicas corrupts data", "corrupt", "shared", "own volume", "each replica"),
      kp("StatefulSet: stable identity, ordered, headless Service", "statefulset", "stable", "headless"),
      kp("volumeClaimTemplates per Pod", "volumeclaimtemplate", "per pod", "per-pod"),
      kp("Replication/failover via operator or managed DB; backups", "operator", "managed", "backup", "replication"),
    ],
    hints: ["Where does each replica write its data files?"],
    relatedLabSlugs: ["k8s-statefulset", "k8s-pvc-persistence"],
    practicalLabSlug: "k8s-statefulset",
    timeMinutes: 8,
    sources: [D.statefulset, D.pv],
    weekOffset: 0,
  },

  // ───────────── COMMAND_LINE ─────────────
  {
    slug: "k8s-iq-cli-find-crashing",
    format: "COMMAND_LINE",
    difficulty: "EASY",
    level: "BEGINNER",
    category: "kubernetes",
    topics: ["kubectl", "troubleshooting"],
    title: "Find every unhealthy Pod",
    promptMd: "Write kubectl commands to (1) list Pods in **all namespaces** that are not in phase Running or Succeeded, (2) show the logs of the **previous** container instance of Pod `api-7d9` (namespace `shop`, container `app`), and (3) list Warning events in `shop` sorted by time.",
    referenceAnswerMd: `
~~~bash
# 1
kubectl get pods -A --field-selector=status.phase!=Running,status.phase!=Succeeded
# 2
kubectl -n shop logs api-7d9 -c app --previous
# 3
kubectl -n shop get events --field-selector type=Warning --sort-by=.lastTimestamp
~~~
Note: a CrashLoopBackOff Pod is often in phase **Running** between restarts – for those, sort by restarts: \`kubectl get pods -A --sort-by='.status.containerStatuses[0].restartCount'\`.
`,
    explanationMd: "Field selectors, --previous and event filtering are daily on-call tools.",
    keyPoints: [
      kp("Field selector on status.phase across namespaces", "field-selector", "status.phase", "-a"),
      kp("logs --previous with -c", "--previous", "-c"),
      kp("events filtered by type=Warning and sorted", "type=warning", "sort-by", "lasttimestamp"),
    ],
    hints: ["kubectl get supports --field-selector for some fields."],
    relatedLabSlugs: ["k8s-inspect-debug-pods"],
    practicalLabSlug: "k8s-inspect-debug-pods",
    timeMinutes: 4,
    sources: [D.debugPods],
    weekOffset: -1,
  },
  {
    slug: "k8s-iq-cli-rbac-check",
    format: "COMMAND_LINE",
    difficulty: "MEDIUM",
    level: "INTERMEDIATE",
    category: "kubernetes-security",
    topics: ["rbac", "kubectl"],
    title: "Grant and verify read-only access",
    promptMd: "Using only imperative kubectl commands: create ServiceAccount `reporter` in namespace `metrics`, give it read-only access to Pods there (get, list, watch), and prove it can list Pods but cannot delete them.",
    referenceAnswerMd: `
~~~bash
kubectl -n metrics create serviceaccount reporter
kubectl -n metrics create role pod-reader --verb=get,list,watch --resource=pods
kubectl -n metrics create rolebinding reporter-pod-reader --role=pod-reader --serviceaccount=metrics:reporter
kubectl -n metrics auth can-i list pods   --as system:serviceaccount:metrics:reporter   # yes
kubectl -n metrics auth can-i delete pods --as system:serviceaccount:metrics:reporter   # no
~~~
`,
    explanationMd: "Imperative RBAC creation plus impersonation-based verification is a common practical interview task.",
    keyPoints: [
      kp("create serviceaccount", "create serviceaccount", "create sa"),
      kp("create role with verbs and resource", "create role", "--verb", "--resource"),
      kp("create rolebinding --serviceaccount=ns:name", "rolebinding", "--serviceaccount"),
      kp("auth can-i --as system:serviceaccount:…", "can-i", "--as", "system:serviceaccount"),
    ],
    hints: ["kubectl create has generators for role and rolebinding."],
    relatedLabSlugs: ["k8s-rbac-serviceaccount"],
    practicalLabSlug: "k8s-rbac-serviceaccount",
    timeMinutes: 5,
    sources: [D.rbac],
    weekOffset: 1,
  },

  // ───────────── CONFIG_DEBUG ─────────────
  {
    slug: "k8s-iq-config-deployment-selector",
    format: "CONFIG_DEBUG",
    difficulty: "EASY",
    level: "BEGINNER",
    category: "kubernetes",
    topics: ["deployments", "yaml"],
    title: "Why is this Deployment rejected?",
    promptMd: "`kubectl apply` rejects this manifest. Find the problems and fix them.\n\n```yaml\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: api\nspec:\n  replicas: 2\n  selector:\n    matchLabels:\n      app: api\n  template:\n    metadata:\n      labels:\n        app: backend\n    spec:\n      containers:\n        - name: api\n          image: nginx:1.27-alpine\n          ports:\n            - containerPort: \"80\"\n```",
    referenceAnswerMd: `
1. **Selector doesn't match the template labels** – \`selector.matchLabels.app: api\` vs template label \`app: backend\`. The API rejects it (*selector does not match template labels*). Make them equal (e.g. both \`app: api\`). Remember: the selector of a Deployment is **immutable** after creation.
2. **containerPort must be an integer** – \`"80"\` is a string → \`containerPort: 80\`.
`,
    explanationMd: "Selector/label mismatches are the most common Deployment authoring error.",
    keyPoints: [
      kp("Selector must match template labels", "selector", "match", "label"),
      kp("containerPort is an integer, not a string", "integer", "string", "quote", "number"),
      kp("Selector is immutable", "immutable"),
    ],
    hints: ["How does a ReplicaSet know which Pods are its own?"],
    relatedLabSlugs: ["k8s-first-deployment", "k8s-labels-selectors"],
    timeMinutes: 4,
    sources: [D.deployment],
    weekOffset: -3,
  },
  {
    slug: "k8s-iq-config-networkpolicy",
    format: "CONFIG_DEBUG",
    difficulty: "HARD",
    level: "ADVANCED",
    category: "kubernetes-security",
    topics: ["network-policy", "networking"],
    title: "The policy that allows too much",
    scenarioMd: "The intent: **only** Pods labelled `app=frontend` **in namespace `web`** may reach the `api` Pods in namespace `shop`.",
    promptMd: "Review this policy (applied in `shop`). Does it implement the intent? Fix it.\n\n```yaml\napiVersion: networking.k8s.io/v1\nkind: NetworkPolicy\nmetadata:\n  name: api-from-frontend\n  namespace: shop\nspec:\n  podSelector:\n    matchLabels: { app: api }\n  policyTypes: [Ingress]\n  ingress:\n    - from:\n        - namespaceSelector:\n            matchLabels: { kubernetes.io/metadata.name: web }\n        - podSelector:\n            matchLabels: { app: frontend }\n```",
    referenceAnswerMd: `
No. The two \`from\` items are **separate list entries**, so they are **OR**ed: it allows *every* Pod in namespace \`web\` **or** Pods labelled \`app=frontend\` in namespace **shop** (a podSelector alone means "same namespace").

Fix – one entry with both selectors (**AND**):
~~~yaml
  ingress:
    - from:
        - namespaceSelector:
            matchLabels: { kubernetes.io/metadata.name: web }
          podSelector:
            matchLabels: { app: frontend }
      ports:
        - port: 80
~~~
Also: add the port, and make sure the CNI enforces policies; test with real traffic from allowed and disallowed Pods.
`,
    explanationMd: "The YAML dash (separate peer vs combined peer) is a classic, security-relevant mistake.",
    keyPoints: [
      kp("Separate list items are OR", "or", "separate"),
      kp("Combine namespaceSelector and podSelector in one item for AND", "and", "same item", "single", "combine", "one entry"),
      kp("A podSelector alone selects the policy's own namespace", "same namespace", "own namespace"),
      kp("Restrict ports / test enforcement", "port", "test", "cni"),
    ],
    hints: ["Count the dashes under from:."],
    relatedLabSlugs: ["k8s-network-policy", "scenario-k8s-netpol-outage"],
    practicalLabSlug: "k8s-network-policy",
    timeMinutes: 6,
    sources: [D.networkPolicies],
    weekOffset: 0,
  },

  // ───────────── ARCHITECTURE ─────────────
  {
    slug: "k8s-iq-arch-control-plane",
    format: "ARCHITECTURE",
    difficulty: "MEDIUM",
    level: "INTERMEDIATE",
    category: "kubernetes",
    topics: ["architecture", "fundamentals"],
    title: "From kubectl apply to a running container",
    promptMd: "Describe, component by component, what happens between `kubectl apply -f deployment.yaml` (3 replicas) and three containers running on nodes.",
    referenceAnswerMd: `
1. **kubectl** sends the Deployment to the **kube-apiserver** (authn → authz/RBAC → admission → validation).
2. The API server persists it in **etcd**.
3. The **Deployment controller** (kube-controller-manager) sees it and creates a **ReplicaSet**.
4. The **ReplicaSet controller** creates **3 Pods** (no node assigned).
5. The **kube-scheduler** filters/scores nodes and **binds** each Pod to a node.
6. Each node's **kubelet** sees its new Pod, asks the **container runtime** (containerd via CRI) to pull the image and start containers; the **CNI** plugin sets up the Pod network.
7. kubelet runs probes and reports **status** back to the API server; EndpointSlices are updated for matching Services; **kube-proxy** programs routing.

Everything communicates through the API server (watches); nothing talks to etcd directly except the API server.
`,
    explanationMd: "Interviewers check that you know each component's single responsibility and that the API server is the hub.",
    keyPoints: [
      kp("API server: authn/authz/admission, persists to etcd", "api server", "apiserver", "etcd", "admission"),
      kp("Controllers: Deployment → ReplicaSet → Pods", "controller", "replicaset"),
      kp("Scheduler binds Pods to nodes", "scheduler", "bind"),
      kp("Kubelet + container runtime start containers", "kubelet", "containerd", "runtime", "cri"),
      kp("Status reporting / networking (CNI, kube-proxy, endpoints)", "cni", "kube-proxy", "endpoint", "status"),
    ],
    hints: ["Who creates the ReplicaSet? Who picks the node?"],
    relatedLabSlugs: ["k8s-explore-cluster", "k8s-first-deployment"],
    timeMinutes: 8,
    sources: [D.components, D.deployment],
    weekOffset: -1,
  },
  {
    slug: "k8s-iq-arch-multi-tenant",
    format: "ARCHITECTURE",
    difficulty: "HARD",
    level: "SENIOR",
    category: "kubernetes",
    topics: ["security", "multi-tenancy", "operations"],
    title: "One cluster, many teams",
    promptMd: "Ten product teams will share one production cluster. Design the guardrails so teams can't hurt each other or the platform. What do you put in place per namespace and cluster-wide?",
    referenceAnswerMd: `
**Per team namespace (templated, e.g. via GitOps):**
- **RBAC**: team groups (from OIDC) bound to \`edit\`/custom roles in their namespaces only; no cluster-wide write; CI ServiceAccounts with least privilege.
- **ResourceQuota + LimitRange**: caps on CPU/memory/pods/PVCs/LoadBalancers, sane defaults so every Pod has requests/limits.
- **NetworkPolicies**: default-deny ingress (and egress where feasible), explicit allows incl. DNS and the ingress controller.
- **Pod Security Admission**: \`restricted\` (or \`baseline\` with exceptions).

**Cluster-wide:**
- Admission policies (ValidatingAdmissionPolicy/Kyverno/Gatekeeper): allowed registries, required labels, no \`latest\`, no hostPath.
- PriorityClasses so platform components win under pressure; dedicated, tainted node pools for system/special workloads.
- Observability and cost attribution per namespace; audit logging.
- Clear limits of soft multi-tenancy: hostile tenants need **separate clusters** or sandboxed runtimes (gVisor, Kata) – namespaces share the kernel and control plane.
`,
    explanationMd: "Senior answers layer identity, resources, network, workload security and policy – and state where namespaces stop being enough.",
    keyPoints: [
      kp("RBAC per namespace via groups", "rbac", "role", "group"),
      kp("ResourceQuota and LimitRange", "quota", "limitrange", "limit range"),
      kp("NetworkPolicies default deny", "networkpolic", "network polic", "default deny"),
      kp("Pod Security Admission / admission policies", "pod security", "admission", "kyverno", "gatekeeper"),
      kp("Hard isolation needs separate clusters or sandboxes", "separate cluster", "sandbox", "gvisor", "kata", "hostile"),
    ],
    hints: ["Think: who can do what, how much, talk to whom, run what."],
    relatedLabSlugs: ["k8s-quota-limitrange", "k8s-rbac-users-clusterroles", "k8s-network-policy", "k8s-pod-security-admission"],
    timeMinutes: 10,
    sources: [D.rbac, D.quotas, D.networkPolicies, D.psa],
    weekOffset: 1,
  },

  // ───────────── PERFORMANCE ─────────────
  {
    slug: "k8s-iq-perf-cpu-throttling",
    format: "PERFORMANCE",
    difficulty: "HARD",
    level: "ADVANCED",
    category: "kubernetes",
    topics: ["resources", "performance"],
    title: "Slow at 30% CPU",
    scenarioMd: "An API's p99 latency is bad during traffic peaks, yet dashboards show its Pods averaging only 30% of their CPU **limit** (limit 500m). Nodes have plenty of idle CPU.",
    promptMd: "What is a likely cause and how would you confirm and fix it?",
    referenceAnswerMd: `
**CPU throttling** by the CFS quota: a 500m limit = 50 ms of CPU per 100 ms period. Bursty, multi-threaded work can exhaust the quota early in a period and then wait for the rest of it – latency spikes even though the *average* is low.

Confirm: container metrics \`container_cpu_cfs_throttled_periods_total\` / \`…_throttled_seconds_total\` (cAdvisor/kubelet), throttled ratio per Pod during peaks; correlate with p99.

Fix:
- Raise or **remove the CPU limit** for latency-sensitive services, keeping a realistic **CPU request** (scheduling and fair share come from requests).
- Right-size thread pools/runtimes to the CPU available (e.g. GOMAXPROCS, JVM active processor count).
- Scale out (HPA) rather than relying on bursts.
Memory limits stay – they protect the node.
`,
    explanationMd: "Knowing that averages hide CFS throttling, and the request-vs-limit trade-off, is the signal.",
    keyPoints: [
      kp("CPU limit → CFS quota throttling", "throttl", "cfs", "quota"),
      kp("Averages hide bursty throttling", "burst", "average", "period"),
      kp("Confirm with throttled metrics", "throttled", "metric", "cadvisor"),
      kp("Remove/raise CPU limit, keep requests; tune threads", "remove", "raise", "request", "thread", "gomaxprocs"),
    ],
    hints: ["What exactly does a CPU limit enforce, and over what time window?"],
    relatedLabSlugs: ["k8s-requests-limits-qos", "k8s-hpa"],
    timeMinutes: 7,
    sources: [D.resources],
    weekOffset: -2,
  },
  {
    slug: "k8s-iq-perf-hpa-not-scaling",
    format: "PERFORMANCE",
    difficulty: "MEDIUM",
    level: "INTERMEDIATE",
    category: "kubernetes",
    topics: ["autoscaling", "performance"],
    title: "The HPA that never scales",
    scenarioMd: "An HPA targets 70% CPU for a Deployment. Under heavy load `kubectl get hpa` shows `TARGETS: <unknown>/70%` and replicas stay at the minimum.",
    promptMd: "List the likely causes and how you'd check each.",
    referenceAnswerMd: `
\`<unknown>\` means the HPA can't compute utilisation:
1. **No CPU requests** on the target's containers – utilisation is relative to requests. Check \`kubectl get deploy -o yaml\` (every container needs a request, sidecars included).
2. **metrics-server missing/unhealthy** – \`kubectl top pods\` fails; check \`kubectl -n kube-system get deploy metrics-server\` and the \`v1beta1.metrics.k8s.io\` APIService.
3. **Wrong scaleTargetRef** (name/kind/apiVersion) – \`kubectl describe hpa\` shows conditions such as *FailedGetScale* / *FailedGetResourceMetric*.
4. Pods not Ready yet / very new – metrics are ignored during start-up.

\`kubectl describe hpa\` → Conditions and Events usually name the cause directly.
`,
    explanationMd: "Missing requests is the most frequent real-world cause.",
    keyPoints: [
      kp("CPU requests required for utilisation", "request"),
      kp("metrics-server / metrics API availability", "metrics-server", "metrics api", "kubectl top"),
      kp("scaleTargetRef wrong", "scaletargetref", "target ref", "wrong target"),
      kp("describe hpa conditions/events", "describe", "condition", "event"),
    ],
    hints: ["Utilisation of what, relative to what?"],
    relatedLabSlugs: ["k8s-hpa"],
    practicalLabSlug: "k8s-hpa",
    timeMinutes: 5,
    sources: [D.hpa],
    weekOffset: 0,
  },

  // ───────────── SECURITY ─────────────
  {
    slug: "k8s-iq-security-secrets",
    format: "SECURITY",
    difficulty: "MEDIUM",
    level: "INTERMEDIATE",
    category: "kubernetes-security",
    topics: ["secrets", "security"],
    title: "Are Kubernetes Secrets secret?",
    promptMd: "A developer says: \"It's fine to store the database password in a Secret – Kubernetes encrypts Secrets.\" Is that right? What would you do to protect secrets in a cluster?",
    referenceAnswerMd: `
Not by default. Secret values are **base64-encoded**, which is encoding, not encryption. In etcd they are plaintext unless **encryption at rest** is configured (EncryptionConfiguration, ideally with a KMS provider). Anyone with \`get\`/\`list\` on secrets in the namespace – or who can create Pods there and mount them – can read them.

Protect them:
- **RBAC**: restrict \`get/list/watch\` on secrets; remember that \`create pods\` implies reading any mountable Secret in the namespace.
- **Encryption at rest** with KMS; restrict and encrypt etcd **backups**.
- Prefer **volume mounts** over env vars; set \`automountServiceAccountToken: false\` where not needed.
- External secret stores (Vault, cloud secret managers via External Secrets Operator / CSI driver); **never commit plain Secrets** to Git (use Sealed Secrets/SOPS for GitOps).
- Rotate credentials and audit access.
`,
    explanationMd: "The base64 misconception and the 'create pods ⇒ read secrets' escalation are what interviewers look for.",
    keyPoints: [
      kp("Base64 is encoding, not encryption", "base64", "encod"),
      kp("Enable encryption at rest / KMS; protect etcd backups", "encryption at rest", "kms", "etcd"),
      kp("RBAC on secrets; pod creation implies access", "rbac", "create pod", "list"),
      kp("External secret managers / no plain secrets in git", "vault", "external secret", "sealed", "sops", "git"),
    ],
    hints: ["Decode one: kubectl get secret … -o jsonpath='{.data.password}' | base64 -d"],
    relatedLabSlugs: ["k8s-secrets"],
    practicalLabSlug: "k8s-secrets",
    timeMinutes: 6,
    sources: [D.secret],
    weekOffset: -2,
  },
  {
    slug: "k8s-iq-security-privileged-pod",
    format: "SECURITY",
    difficulty: "HARD",
    level: "ADVANCED",
    category: "kubernetes-security",
    topics: ["security", "pod-security"],
    title: "Why a privileged Pod is a cluster problem",
    promptMd: "A vendor's Helm chart runs its agent with `privileged: true`, `hostPID: true` and a `hostPath` mount of `/`. Explain the risk and how you'd prevent such workloads by default.",
    referenceAnswerMd: `
Risk: that container is effectively **root on the node** – all capabilities, host devices, host process namespace, and the node's whole filesystem (including kubelet credentials and other Pods' volumes and secrets). Compromising it (vulnerability, malicious image) means compromising the node, and often the cluster via node credentials.

Prevent by default:
- **Pod Security Admission**: \`baseline\` blocks privileged, host namespaces and hostPath; \`restricted\` adds non-root, drop ALL, seccomp. Enforce on all app namespaces.
- Only allow exceptions in dedicated, tightly-RBAC'd namespaces, ideally on **dedicated tainted nodes**.
- Admission policies (ValidatingAdmissionPolicy/Kyverno/Gatekeeper) for finer rules; image provenance/signing.
- Ask the vendor for the minimal set (specific capabilities, read-only hostPath of a specific directory).
`,
    explanationMd: "Strong answers connect container privileges to node and cluster compromise and name Pod Security Admission levels.",
    keyPoints: [
      kp("Privileged + hostPID + hostPath / = node root", "root", "node", "escape", "host"),
      kp("Node compromise exposes credentials/other pods", "credential", "kubelet", "other pod", "secret"),
      kp("Pod Security Admission baseline/restricted", "pod security", "baseline", "restricted"),
      kp("Exceptions isolated: namespace, RBAC, dedicated nodes, admission policies", "dedicated", "taint", "exception", "kyverno", "gatekeeper", "admission"),
    ],
    hints: ["What can a process do with / of the host mounted and all capabilities?"],
    relatedLabSlugs: ["k8s-pod-security-admission", "k8s-security-context"],
    practicalLabSlug: "k8s-pod-security-admission",
    timeMinutes: 7,
    sources: [D.pss, D.psa],
    weekOffset: 1,
  },

  // ───────────── INCIDENT ─────────────
  {
    slug: "k8s-iq-incident-drain-blocked",
    format: "INCIDENT",
    difficulty: "HARD",
    level: "ADVANCED",
    category: "incident-management",
    topics: ["operations", "reliability"],
    title: "The node upgrade that never finishes",
    scenarioMd: "During a scheduled node upgrade, `kubectl drain node-7` has been retrying for 40 minutes: *Cannot evict pod as it would violate the pod's disruption budget.* The maintenance window ends in 20 minutes.",
    promptMd: "How do you handle the incident now, and what do you change so it doesn't happen again?",
    referenceAnswerMd: `
**Now:**
1. Identify the PDB and workload: \`kubectl get pdb -A\` → look for \`ALLOWED DISRUPTIONS 0\`; \`kubectl describe pdb\`.
2. Typical causes: \`minAvailable\` equal to replicas (e.g. 1 replica with minAvailable 1), Pods not Ready elsewhere, or no room to schedule replacements (requests, affinity, taints).
3. Safe options: **scale up** the workload so the budget allows one eviction; fix why replacements aren't Ready; or with owner approval temporarily relax the PDB. Avoid \`--disable-eviction\`/force deletion unless you accept the outage consciously.
4. If the window closes: uncordon (or leave cordoned) and reschedule – communicate.

**Afterwards:** PDB policy (\`maxUnavailable: 1\` instead of minAvailable = replicas; ≥2 replicas for anything with a PDB), pre-upgrade checks for \`ALLOWED DISRUPTIONS = 0\`, capacity headroom for surge, and a runbook.
`,
    explanationMd: "Good incident answers stabilise first, choose the least risky lever, and fix the policy that made the budget unsatisfiable.",
    keyPoints: [
      kp("Find the PDB with 0 allowed disruptions", "pdb", "allowed disruption", "disruption budget"),
      kp("Root causes: minAvailable = replicas, unready Pods, no capacity", "minavailable", "replica", "ready", "capacity"),
      kp("Safe levers: scale up, fix readiness, relax PDB with approval", "scale", "relax", "approval", "owner"),
      kp("Prevention: maxUnavailable policy, pre-checks, runbook", "maxunavailable", "check", "runbook", "policy"),
    ],
    hints: ["What does the budget need in order to allow one eviction?"],
    relatedLabSlugs: ["k8s-drain-node"],
    practicalLabSlug: "k8s-drain-node",
    timeMinutes: 8,
    sources: [D.disruptions, D.drain],
    weekOffset: -1,
  },
  {
    slug: "k8s-iq-incident-etcd-loss",
    format: "INCIDENT",
    difficulty: "EXPERT",
    level: "SENIOR",
    category: "incident-management",
    topics: ["cluster-admin", "backup"],
    title: "The control plane lost its data",
    scenarioMd: "A storage failure destroyed the disk of the only etcd member of a self-managed cluster. The API server is down; workloads on nodes are still running.",
    promptMd: "What still works, what doesn't, and how do you recover? What should have been in place?",
    referenceAnswerMd: `
**State:** running containers keep running (kubelets keep their Pods), but nothing can change: no scheduling, no self-healing, no Service endpoint updates, no deploys, no kubectl. Node failures now cause unrecoverable loss.

**Recover:**
1. Freeze changes and communicate.
2. Provision a new etcd member (new disk), **restore the latest snapshot** (\`etcdutl snapshot restore\`, new data dir / cluster token), start etcd, then the API server.
3. Reconcile: everything created after the snapshot is missing (or appears differently) – re-apply from **GitOps/IaC**, verify Deployments vs running Pods, check controllers converge; rotate credentials if needed.
4. If no usable snapshot exists: rebuild the control plane and re-apply all manifests from Git – which only works if Git is truly the source of truth.

**Should have had:** HA etcd (3 or 5 members across failure domains), scheduled and **tested** snapshot restores stored off-cluster and encrypted, monitoring of etcd health/fsync latency, and GitOps so cluster state is reproducible.
`,
    explanationMd: "Seniors know the data plane survives briefly, restore from snapshot, and treat Git + tested backups as the real recovery plan.",
    keyPoints: [
      kp("Running workloads continue; control plane changes impossible", "keep running", "continue", "no scheduling", "self-heal"),
      kp("Restore etcd from snapshot", "snapshot", "restore", "etcdutl", "etcdctl"),
      kp("Reconcile drift after snapshot; re-apply from Git/IaC", "gitops", "git", "re-apply", "reconcile", "drift"),
      kp("HA etcd, tested off-cluster backups, monitoring", "ha", "3", "5", "tested", "off-cluster", "monitor"),
    ],
    hints: ["Does a running container need the API server?"],
    relatedLabSlugs: ["k8s-etcd-snapshot"],
    practicalLabSlug: "k8s-etcd-snapshot",
    timeMinutes: 10,
    sources: [D.etcd, D.components],
    weekOffset: 0,
  },
];
