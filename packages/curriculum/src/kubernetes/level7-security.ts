import { rule, type ModuleSpec } from "../types";
import { IMG, blocked, deploymentReady, exists, field, httpOk, sh, single, waitFor } from "./common";
import { namedSite } from "./level3-networking";

const can = (as: string, verb: string, resource: string, namespace: string, expect = true) =>
  rule("k8s_rbac_can_i", { as, verb, resource, namespace, expect }, `${as.replace("system:serviceaccount:", "sa ")} ${expect ? "can" : "cannot"} ${verb} ${resource} in ${namespace}`);

const insecureWeb = `apiVersion: apps/v1
kind: Deployment
metadata:
  name: secure-web
  namespace: hardened
spec:
  replicas: 1
  selector:
    matchLabels: { app: secure-web }
  template:
    metadata:
      labels: { app: secure-web }
    spec:
      containers:
        - name: web
          image: ${IMG.busybox}
          command: ["httpd", "-f", "-v", "-p", "80", "-h", "/www"]
          ports:
            - containerPort: 80
          securityContext:
            privileged: true
          volumeMounts:
            - { name: www, mountPath: /www }
      volumes:
        - name: www
          configMap: { name: secure-web-page }
`;

const nonCompliantApi = `apiVersion: apps/v1
kind: Deployment
metadata:
  name: api
  namespace: restricted-apps
spec:
  replicas: 2
  selector:
    matchLabels: { app: api }
  template:
    metadata:
      labels: { app: api }
    spec:
      containers:
        - name: api
          image: ${IMG.busybox}
          command: ["sh", "-c", "mkdir -p /tmp/www && echo api-ok > /tmp/www/index.html && exec httpd -f -p 8080 -h /tmp/www"]
          ports:
            - containerPort: 8080
`;

export const k8sLevel7: ModuleSpec = {
  slug: "k8s-security",
  title: "Kubernetes Security",
  summary: "Least-privilege access with RBAC and ServiceAccounts, hardened Pods with securityContext and Pod Security Admission, and network segmentation with NetworkPolicies.",
  stage: "ADVANCED",
  levelNumber: 7,
  topics: ["Authentication vs authorization", "RBAC", "Roles and ClusterRoles", "RoleBindings", "ServiceAccounts", "kubectl auth can-i", "securityContext", "Capabilities", "Read-only root filesystem", "Pod Security Standards", "Pod Security Admission", "NetworkPolicies", "Default deny"],
  lessons: [
    {
      slug: "k8s-rbac",
      title: "RBAC: who can do what",
      estimatedMinutes: 10,
      contentMd: `
Every API request is **authenticated** (who are you: client certificate, OIDC token, ServiceAccount token…) and then **authorized** – almost always by RBAC.

| Object | Scope | Says |
|---|---|---|
| Role | namespace | *verbs* on *resources* in this namespace |
| ClusterRole | cluster | same, for cluster-scoped resources or reusable across namespaces |
| RoleBinding | namespace | grants a Role **or ClusterRole** to subjects *in this namespace* |
| ClusterRoleBinding | cluster | grants a ClusterRole everywhere |

~~~yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata: { name: pod-reader, namespace: team-a }
rules:
  - apiGroups: [""]               # "" = core API group (pods, services, secrets…)
    resources: ["pods", "pods/log"]
    verbs: ["get", "list", "watch"]
~~~
Resources are **plural and lowercase**; Deployments live in apiGroup \`apps\`. Subresources (\`pods/log\`, \`pods/exec\`, \`deployments/scale\`) are separate permissions.

Subjects: \`User\`, \`Group\`, \`ServiceAccount\`. Pods authenticate as their namespace's ServiceAccount (\`default\` unless set); set \`automountServiceAccountToken: false\` when a Pod doesn't need the API.

**Test, don't guess:**
~~~bash
kubectl auth can-i list pods -n team-a --as system:serviceaccount:team-a:reader
kubectl auth can-i --list --as alice -n dev
~~~
Built-in ClusterRoles worth knowing: \`view\`, \`edit\`, \`admin\`, \`cluster-admin\`. RBAC is additive only – there are no deny rules.
`,
    },
    {
      slug: "k8s-pod-security",
      title: "Pod hardening: securityContext and Pod Security Admission",
      estimatedMinutes: 10,
      contentMd: `
## securityContext
~~~yaml
spec:
  securityContext:                    # Pod level
    runAsNonRoot: true
    runAsUser: 10001
    seccompProfile: { type: RuntimeDefault }
  containers:
    - name: app
      securityContext:                # container level
        allowPrivilegeEscalation: false
        readOnlyRootFilesystem: true
        capabilities: { drop: ["ALL"] }
~~~
Read-only root filesystems need writable \`emptyDir\` mounts for paths the app writes to (\`/tmp\`, caches). Non-root processes can't bind ports below 1024 – listen on 8080 and map the Service port.

## Pod Security Standards and Admission
Three profiles: **privileged** (no restrictions), **baseline** (blocks known escalations: privileged, hostPath, host namespaces…), **restricted** (hardened: non-root, drop ALL, seccomp, no privilege escalation).

The built-in **Pod Security Admission** controller enforces them per namespace with labels:
~~~bash
kubectl label ns payments \\
  pod-security.kubernetes.io/enforce=restricted \\
  pod-security.kubernetes.io/warn=restricted
~~~
Modes: \`enforce\` (reject), \`warn\` (client warning), \`audit\` (audit log). Admission checks **Pods** – a non-compliant Deployment is accepted, but its ReplicaSet can't create Pods (look for \`FailedCreate\` events on the ReplicaSet). Dry-run a label change to see which running Pods would violate it: \`kubectl label --dry-run=server --overwrite ns …\`.
`,
    },
    {
      slug: "k8s-network-policies",
      title: "NetworkPolicies",
      estimatedMinutes: 9,
      contentMd: `
By default every Pod can talk to every other Pod. A **NetworkPolicy** selects Pods and, once a Pod is selected for a direction (Ingress/Egress), **only explicitly allowed traffic** is permitted in that direction. Policies are additive.

~~~yaml
# 1. default deny all ingress in the namespace
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata: { name: default-deny-ingress }
spec:
  podSelector: {}            # all Pods in the namespace
  policyTypes: [Ingress]
---
# 2. allow frontend → api on 80
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata: { name: api-from-frontend }
spec:
  podSelector: { matchLabels: { app: api } }
  policyTypes: [Ingress]
  ingress:
    - from:
        - podSelector: { matchLabels: { app: frontend } }
      ports: [{ port: 80 }]
~~~
\`from\` entries: \`podSelector\` (same namespace), \`namespaceSelector\` (other namespaces by label – every namespace has \`kubernetes.io/metadata.name\`), both in **one** entry (AND), or separate entries (OR), and \`ipBlock\`.

**Egress gotcha:** a default-deny *egress* policy also blocks DNS – allow UDP/TCP 53 to kube-dns.

Enforcement needs a CNI that implements policies (Calico, Cilium, the kube-router controller built into k3s). On a CNI without support, policies are silently ignored – always test with real traffic.
`,
    },
  ],
  labs: [
    {
      slug: "k8s-rbac-serviceaccount",
      title: "Least-privilege ServiceAccount",
      difficulty: "MEDIUM",
      stage: "ADVANCED",
      estimatedMinutes: 15,
      objective: "Give an application identity exactly the permissions it needs, and prove it can't do more.",
      conceptMd: "A Role grants verbs on resources in one namespace; a RoleBinding attaches it to a ServiceAccount.",
      instructionsMd: `
A dashboard in namespace **team-a** must read Pods and their logs – nothing else.

1. Create ServiceAccount **dashboard** in **team-a**.
2. Create Role **pod-reader** allowing \`get\`, \`list\`, \`watch\` on \`pods\` and \`get\` on \`pods/log\`.
3. Bind it to the ServiceAccount with RoleBinding **dashboard-pod-reader**.
4. Verify with \`kubectl auth can-i … --as system:serviceaccount:team-a:dashboard\` – including the things it must **not** do.
`,
      environment: { cluster: single, setup: "kubectl create namespace team-a >/dev/null\nkubectl create namespace team-b >/dev/null" },
      tasks: [
        { title: "Identity", description: "ServiceAccount, Role and RoleBinding exist.", rules: [exists("serviceaccount", "dashboard", "team-a"), exists("role", "pod-reader", "team-a"), exists("rolebinding", "dashboard-pod-reader", "team-a")] },
        {
          title: "Allowed",
          description: "Reads pods and logs in team-a.",
          rules: [can("system:serviceaccount:team-a:dashboard", "list", "pods", "team-a"), can("system:serviceaccount:team-a:dashboard", "get", "pods/log", "team-a")],
        },
        {
          title: "Denied",
          description: "Nothing more.",
          rules: [
            can("system:serviceaccount:team-a:dashboard", "delete", "pods", "team-a", false),
            can("system:serviceaccount:team-a:dashboard", "get", "secrets", "team-a", false),
            can("system:serviceaccount:team-a:dashboard", "list", "pods", "team-b", false),
          ],
        },
      ],
      skills: ["rbac", "security"],
    },
    {
      slug: "k8s-rbac-users-clusterroles",
      title: "ClusterRoles and user access",
      difficulty: "HARD",
      stage: "ADVANCED",
      estimatedMinutes: 18,
      objective: "Combine cluster-wide read access with namespace-scoped write access for a human user.",
      conceptMd: "A ClusterRole bound with a RoleBinding grants its rules only inside that namespace.",
      instructionsMd: `
Developer **alice** (a user, authenticated by your company's identity provider) needs:

- to **see nodes** (cluster-scoped): create ClusterRole **node-viewer** (\`get\`, \`list\`, \`watch\` on \`nodes\`) and ClusterRoleBinding **alice-node-viewer**;
- full day-to-day access to namespace **dev** only: bind the built-in ClusterRole **edit** to alice with a **RoleBinding** **alice-edit** in **dev**;
- nothing in **prod**.

Test everything with \`--as alice\`. Then run \`kubectl auth can-i --list --as alice -n dev\`.
`,
      environment: { cluster: single, setup: "kubectl create namespace dev >/dev/null\nkubectl create namespace prod >/dev/null" },
      tasks: [
        { title: "Nodes, read-only", description: "alice can list nodes but not change them.", rules: [exists("clusterrole", "node-viewer"), can("alice", "list", "nodes", "default"), can("alice", "delete", "nodes", "default", false)] },
        { title: "Edit in dev", description: "alice can manage deployments in dev.", rules: [field("rolebinding", "alice-edit", "dev", "roleRef.name", "equals", "edit", "RoleBinding alice-edit refers to ClusterRole edit"), can("alice", "create", "deployments", "dev"), can("alice", "delete", "pods", "dev")] },
        { title: "Nothing in prod", description: "No access outside dev.", rules: [can("alice", "list", "pods", "prod", false), can("alice", "create", "deployments", "prod", false)] },
      ],
      skills: ["rbac", "security"],
    },
    {
      slug: "k8s-security-context",
      title: "Harden a container with securityContext",
      difficulty: "HARD",
      stage: "ADVANCED",
      estimatedMinutes: 20,
      objective: "Turn a privileged root container into a non-root, read-only, capability-free one – and keep it serving.",
      conceptMd: "Non-root processes cannot bind ports below 1024; read-only root filesystems need explicit writable mounts.",
      instructionsMd: `
\`/root/lab/secure-web.yaml\` is the current Deployment for **secure-web** (namespace **hardened**). It runs privileged, as root, on port 80. Service **secure-web** (port 80) sends traffic to it.

Harden it and re-apply:
- Pod: \`runAsNonRoot: true\`, \`runAsUser: 10001\`, \`seccompProfile: RuntimeDefault\`
- Container: not privileged, \`allowPrivilegeEscalation: false\`, \`readOnlyRootFilesystem: true\`, drop **ALL** capabilities
- httpd must then listen on **8080** – update the container port and the **Service's targetPort** so \`http://secure-web.hardened\` still works.

Prove it: \`kubectl -n hardened exec deploy/secure-web -- id\`.
`,
      environment: {
        cluster: single,
        files: { "secure-web.yaml": insecureWeb },
        setup: `kubectl create namespace hardened >/dev/null
kubectl -n hardened create configmap secure-web-page --from-literal=index.html='hardened and serving' >/dev/null
kubectl apply -f /root/lab/secure-web.yaml >/dev/null
kubectl -n hardened expose deployment secure-web --port=80 --target-port=80 >/dev/null
${waitFor("secure-web", "hardened")}`,
      },
      tasks: [
        {
          title: "Non-root and seccomp",
          description: "Pod-level securityContext.",
          rules: [
            field("deployment", "secure-web", "hardened", "spec.template.spec.securityContext.runAsNonRoot", "equals", true, "runAsNonRoot is true"),
            field("deployment", "secure-web", "hardened", "spec.template.spec.securityContext.runAsUser", "equals", 10001, "runs as UID 10001"),
            field("deployment", "secure-web", "hardened", "spec.template.spec.securityContext.seccompProfile.type", "equals", "RuntimeDefault", "seccomp RuntimeDefault"),
          ],
        },
        {
          title: "Locked-down container",
          description: "No privileges, read-only root, no capabilities.",
          rules: [
            sh("test \"$(kubectl -n hardened get deploy secure-web -o jsonpath='{.spec.template.spec.containers[0].securityContext.privileged}')\" != true", "The container is not privileged"),
            field("deployment", "secure-web", "hardened", "spec.template.spec.containers[0].securityContext.allowPrivilegeEscalation", "equals", false, "allowPrivilegeEscalation is false"),
            field("deployment", "secure-web", "hardened", "spec.template.spec.containers[0].securityContext.readOnlyRootFilesystem", "equals", true, "readOnlyRootFilesystem is true"),
            field("deployment", "secure-web", "hardened", "spec.template.spec.containers[0].securityContext.capabilities.drop", "contains", "ALL", "All capabilities are dropped"),
          ],
        },
        {
          title: "Still serving",
          description: "The Service works on the new port.",
          rules: [deploymentReady("secure-web", "hardened", 1), rule("k8s_pod_exec", { namespace: "hardened", selector: "app=secure-web", command: ["id", "-u"], contains: "10001" }, "The process runs as UID 10001"), httpOk("http://secure-web.hardened", "hardened", "http://secure-web.hardened serves the page", { contains: "hardened and serving" })],
        },
      ],
      skills: ["security"],
    },
    {
      slug: "k8s-pod-security-admission",
      title: "Enforce the restricted Pod Security Standard",
      difficulty: "HARD",
      stage: "ADVANCED",
      estimatedMinutes: 18,
      objective: "Turn on Pod Security Admission for a namespace and make a workload compliant with the restricted profile.",
      conceptMd: "Namespace labels make the API server reject Pods that violate a Pod Security Standard.",
      instructionsMd: `
1. Label namespace **restricted-apps** to **enforce** and **warn** the \`restricted\` profile.
2. Apply \`/root/lab/api.yaml\`. The Deployment is accepted – but are there Pods? Find the reason in \`kubectl -n restricted-apps describe rs\` or \`get events\`.
3. Fix the manifest until both replicas run: non-root user, no privilege escalation, drop ALL capabilities, RuntimeDefault seccomp.
`,
      environment: { cluster: single, files: { "api.yaml": nonCompliantApi }, setup: "kubectl create namespace restricted-apps >/dev/null" },
      tasks: [
        {
          title: "Enforce restricted",
          description: "Namespace labels set.",
          rules: [
            field("namespace", "restricted-apps", undefined, 'metadata.labels["pod-security.kubernetes.io/enforce"]', "equals", "restricted", "enforce=restricted"),
            field("namespace", "restricted-apps", undefined, 'metadata.labels["pod-security.kubernetes.io/warn"]', "equals", "restricted", "warn=restricted"),
          ],
        },
        {
          title: "Compliant workload",
          description: "api runs under the restricted profile.",
          rules: [
            deploymentReady("api", "restricted-apps", 2),
            sh("! kubectl label --dry-run=server --overwrite ns restricted-apps pod-security.kubernetes.io/enforce=restricted 2>&1 | grep -qi warning", "No running Pod in the namespace violates the restricted profile"),
          ],
        },
      ],
      skills: ["security"],
    },
    {
      slug: "k8s-network-policy",
      title: "Segment traffic with NetworkPolicies",
      difficulty: "HARD",
      stage: "ADVANCED",
      estimatedMinutes: 25,
      objective: "Implement default-deny and explicit allow rules, then verify them with real traffic.",
      conceptMd: "Once a Pod is selected by an Ingress policy, only allowed sources can reach it.",
      instructionsMd: `
Namespace **netshop** runs **frontend**, **api** and **admin** (each a Deployment + Service on port 80). Namespace **ops** is labelled \`team=ops\`.

Required:
1. **default-deny-ingress** for every Pod in netshop.
2. **api** accepts traffic only from **frontend** Pods, on port 80.
3. **admin** accepts traffic only from Pods in namespaces labelled \`team=ops\`.

Test with throwaway Pods carrying different labels, e.g.
\`kubectl -n netshop run t --rm -it --image=${IMG.busybox} --restart=Never --labels=app=frontend -- wget -qO- -T 3 http://api\`.
`,
      environment: {
        cluster: single,
        setup: `kubectl create namespace netshop >/dev/null
kubectl create namespace ops >/dev/null
kubectl label namespace ops team=ops >/dev/null
${namedSite("frontend", "netshop", "frontend", 1)}
${namedSite("api", "netshop", "api", 1)}
${namedSite("admin", "netshop", "admin", 1)}
for s in frontend api admin; do kubectl -n netshop expose deploy $s --port 80 >/dev/null; done
${waitFor("api", "netshop")}
${waitFor("admin", "netshop")}`,
      },
      tasks: [
        { title: "Default deny", description: "A policy selects every Pod for Ingress.", rules: [field("networkpolicy", "default-deny-ingress", "netshop", "spec.podSelector", "json", {}, "default-deny-ingress selects all Pods (empty podSelector)"), field("networkpolicy", "default-deny-ingress", "netshop", "spec.policyTypes", "contains", "Ingress", "default-deny-ingress applies to Ingress"), blocked("http://frontend.netshop", "netshop", { app: "intruder" }, "frontend is no longer reachable from arbitrary Pods")] },
        {
          title: "frontend → api",
          description: "Only frontend reaches api.",
          rules: [
            httpOk("http://api.netshop", "netshop", "A frontend Pod can reach api", { labels: { app: "frontend" }, contains: "api" }),
            blocked("http://api.netshop", "netshop", { app: "intruder" }, "Other Pods in netshop cannot reach api"),
          ],
        },
        {
          title: "ops → admin",
          description: "Only the ops namespace reaches admin.",
          rules: [
            httpOk("http://admin.netshop", "ops", "Pods in the ops namespace can reach admin", { contains: "admin" }),
            blocked("http://admin.netshop", "netshop", { app: "frontend" }, "frontend cannot reach admin"),
          ],
        },
      ],
      skills: ["network-policy", "security", "networking"],
    },
  ],
};

