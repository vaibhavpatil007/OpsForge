import { rule, type ModuleSpec } from "../types";
import { IMG, apply, deploymentReady, exists, field, image, single, waitFor } from "./common";

export const k8sLevel2: ModuleSpec = {
  slug: "k8s-workloads",
  title: "Workloads: Deployments and ReplicaSets",
  summary: "Let controllers run your Pods: self-healing replicas, scaling, rolling updates, rollbacks and the labels that tie it all together.",
  stage: "BEGINNER",
  levelNumber: 2,
  topics: ["Controllers", "ReplicaSets", "Deployments", "Scaling", "Self-healing", "Rolling updates", "Rollout strategy", "Rollback", "Revision history", "Labels and selectors"],
  lessons: [
    {
      slug: "k8s-controllers-replicasets",
      title: "Controllers, ReplicaSets and self-healing",
      estimatedMinutes: 7,
      contentMd: `
## Why not create Pods directly?
A bare Pod is bound to one node. If the node dies or someone deletes the Pod, nothing brings it back. Real workloads are managed by **controllers**:

| Controller | Keeps… |
|---|---|
| ReplicaSet | N identical Pods matching a selector |
| Deployment | a ReplicaSet per version, and moves traffic between them gradually |
| StatefulSet | Pods with stable names and per-Pod storage |
| DaemonSet | one Pod per (matching) node |
| Job / CronJob | Pods that must run to completion, once or on a schedule |

## How a ReplicaSet decides
It counts Pods whose **labels match its selector** and that are not terminating. Too few → create from the Pod template. Too many → delete some. That is all. Consequences:
- Delete a Pod → a new one appears (different name, maybe a different node).
- Relabel a Pod so it no longer matches → the ReplicaSet "loses" it and creates a replacement; the old Pod keeps running unmanaged. Useful for debugging a live Pod.
- Create a bare Pod with matching labels → the ReplicaSet may adopt it and delete one to get back to N.

You rarely create ReplicaSets yourself – Deployments do it for you.
`,
    },
    {
      slug: "k8s-deployments-rollouts",
      title: "Deployments: rolling updates and rollbacks",
      estimatedMinutes: 9,
      contentMd: `
## One ReplicaSet per Pod template
Changing anything in \`spec.template\` (image, env, resources…) creates a **new ReplicaSet**. The Deployment scales the new one up and the old one down according to its strategy:

~~~yaml
spec:
  replicas: 4
  strategy:
    type: RollingUpdate          # or Recreate (all old Pods die first)
    rollingUpdate:
      maxSurge: 1                # at most replicas+1 Pods during the update
      maxUnavailable: 0          # never drop below 4 ready Pods
~~~
\`maxUnavailable: 0\` + readiness probes = zero-downtime updates: a new Pod must be **Ready** before an old one is removed.

## Commands
~~~bash
kubectl set image deploy/web nginx=nginx:1.28-alpine   # or edit YAML and apply
kubectl rollout status deploy/web                      # wait for it
kubectl rollout history deploy/web                     # revisions
kubectl rollout undo deploy/web [--to-revision=2]      # roll back
kubectl rollout pause|resume deploy/web
kubectl annotate deploy/web kubernetes.io/change-cause="upgrade to 1.28"
~~~
Each revision is an old ReplicaSet scaled to 0 (\`revisionHistoryLimit\`, default 10). A rollback is just "make that old template current again" – it creates a *new* revision number.

## When a rollout gets stuck
A bad image or failing readiness probe leaves new Pods unready. With \`maxUnavailable: 0\` the old Pods keep serving – the outage is avoided, but the rollout never completes. \`progressDeadlineSeconds\` (default 600) marks it \`ProgressDeadlineExceeded\`; Kubernetes does **not** roll back automatically. You do.
`,
    },
  ],
  labs: [
    {
      slug: "k8s-first-deployment",
      title: "Deploy, scale and self-heal",
      difficulty: "EASY",
      stage: "BEGINNER",
      estimatedMinutes: 15,
      objective: "Create Deployments, scale them, and watch the ReplicaSet replace deleted Pods.",
      conceptMd: "A Deployment owns a ReplicaSet that owns Pods. Desired replicas live in the Deployment; the controllers do the rest.",
      instructionsMd: `
1. Create namespace **shop** and a Deployment **web** there running \`${IMG.nginx}\` with **3** replicas.
2. Look at the chain: \`kubectl -n shop get deploy,rs,pods --show-labels\`. Which labels connect them?
3. Delete one Pod and immediately run \`kubectl -n shop get pods -w\`. What happens?
4. Scale **web** to **5** replicas.
5. Add a second Deployment **cache** in **shop** running \`${IMG.redis}\` with 1 replica.
`,
      environment: { cluster: single },
      tasks: [
        { title: "web Deployment", description: "shop/web runs 5 ready replicas of nginx.", rules: [deploymentReady("web", "shop", 5), image("web", "shop", IMG.nginx)] },
        { title: "cache Deployment", description: "shop/cache runs redis.", rules: [deploymentReady("cache", "shop", 1), image("cache", "shop", IMG.redis)] },
      ],
      skills: ["workloads", "deployments"],
    },
    {
      slug: "k8s-rolling-update",
      title: "Zero-downtime rolling update",
      difficulty: "MEDIUM",
      stage: "BEGINNER",
      estimatedMinutes: 15,
      objective: "Configure a rollout strategy that never reduces capacity, then upgrade the image and document the change.",
      conceptMd: "maxSurge/maxUnavailable bound how many Pods are added or missing during an update.",
      instructionsMd: `
Deployment **frontend** (namespace **store**) runs 4 replicas of \`${IMG.nginx}\`.

1. Change its strategy so an update **never** has fewer than 4 ready Pods and at most **1** extra Pod: \`maxUnavailable: 0\`, \`maxSurge: 1\`.
2. Upgrade the \`nginx\` container to \`${IMG.nginxNext}\` and watch \`kubectl -n store rollout status deploy/frontend\`.
3. Record why: annotate the Deployment with \`kubernetes.io/change-cause\` (any meaningful text) and look at \`kubectl -n store rollout history deploy/frontend\`.
`,
      environment: {
        cluster: single,
        setup: `kubectl create namespace store >/dev/null
${apply(`
apiVersion: apps/v1
kind: Deployment
metadata:
  name: frontend
  namespace: store
spec:
  replicas: 4
  selector: { matchLabels: { app: frontend } }
  template:
    metadata: { labels: { app: frontend } }
    spec:
      containers:
        - name: nginx
          image: ${IMG.nginx}
          ports: [{ containerPort: 80 }]
`)}
${waitFor("frontend", "store")}`,
      },
      tasks: [
        {
          title: "Safe strategy",
          description: "maxUnavailable 0, maxSurge 1.",
          rules: [
            field("deployment", "frontend", "store", "spec.strategy.rollingUpdate.maxUnavailable", "equals", 0, "maxUnavailable is 0"),
            field("deployment", "frontend", "store", "spec.strategy.rollingUpdate.maxSurge", "equals", 1, "maxSurge is 1"),
          ],
        },
        {
          title: "Upgrade",
          description: `frontend runs ${IMG.nginxNext} on all 4 replicas.`,
          rules: [image("frontend", "store", IMG.nginxNext, "nginx"), deploymentReady("frontend", "store", 4), rule("k8s_rollout_revision_min", { name: "frontend", namespace: "store", min: 2 }, "A new revision was rolled out")],
        },
        {
          title: "Document the change",
          description: "change-cause annotation present.",
          rules: [field("deployment", "frontend", "store", 'metadata.annotations["kubernetes.io/change-cause"]', "exists", null, "kubernetes.io/change-cause is set")],
        },
      ],
      skills: ["deployments"],
    },
    {
      slug: "k8s-rollback",
      title: "Roll back a broken release",
      difficulty: "MEDIUM",
      stage: "BEGINNER",
      estimatedMinutes: 12,
      objective: "Recognise a stuck rollout and restore the last good revision.",
      conceptMd: "`kubectl rollout undo` makes a previous ReplicaSet's template current again.",
      instructionsMd: `
Someone deployed a new version of **payments** (namespace **billing**) a few minutes ago. Customers are still being served – but the rollout never finishes.

1. Check \`kubectl -n billing rollout status deploy/payments\` and \`kubectl -n billing get pods\`. What is wrong with the new Pods?
2. Inspect \`kubectl -n billing rollout history deploy/payments\`.
3. Roll back to the last working version and make sure every replica is ready again.
`,
      environment: {
        cluster: single,
        setup: `kubectl create namespace billing >/dev/null
${apply(`
apiVersion: apps/v1
kind: Deployment
metadata:
  name: payments
  namespace: billing
spec:
  replicas: 3
  strategy: { rollingUpdate: { maxUnavailable: 0, maxSurge: 1 } }
  selector: { matchLabels: { app: payments } }
  template:
    metadata: { labels: { app: payments } }
    spec:
      containers:
        - name: api
          image: ${IMG.nginx}
`)}
${waitFor("payments", "billing")}
kubectl -n billing annotate deploy/payments kubernetes.io/change-cause="v1 stable" >/dev/null
kubectl -n billing set image deploy/payments api=nginx:1.99.1-alpine >/dev/null # broken-image
kubectl -n billing annotate deploy/payments kubernetes.io/change-cause="v2 – new payment provider" --overwrite >/dev/null`,
      },
      tasks: [
        {
          title: "Restore service",
          description: "payments runs the last good image on all replicas.",
          hint: "kubectl rollout undo deploy/payments -n billing",
          rules: [image("payments", "billing", IMG.nginx, "api"), deploymentReady("payments", "billing", 3), rule("k8s_rollout_revision_min", { name: "payments", namespace: "billing", min: 3 }, "The fix was a rollout (revision 3 or later), not a recreate")],
        },
      ],
      skills: ["deployments", "troubleshooting"],
    },
    {
      slug: "k8s-labels-selectors",
      title: "Labels and selectors",
      difficulty: "EASY",
      stage: "BEGINNER",
      estimatedMinutes: 12,
      objective: "Query, change and act on groups of objects with label selectors.",
      conceptMd: "Labels are key/value pairs on objects; selectors (equality and set-based) are how Services, ReplicaSets, policies and kubectl find them.",
      instructionsMd: `
Namespace **inventory** contains eight Pods from different environments and teams.

1. Explore: \`kubectl -n inventory get pods --show-labels\`, then try selectors: \`-l env=staging\`, \`-l 'team in (search,cart)'\`, \`-l '!tier'\`.
2. Delete **all** Pods with \`env=staging\` using a single selector-based command.
3. Every remaining Pod of team **search** must get the label \`owner=search-oncall\`.
4. Annotate the namespace with \`owner-contact=platform@example.com\` (annotations hold non-identifying metadata).
`,
      environment: {
        cluster: single,
        setup: `kubectl create namespace inventory >/dev/null
for spec in "a prod search" "b prod cart" "c staging search" "d staging cart" "e prod search" "f dev cart" "g staging checkout" "h prod checkout"; do
  set -- $spec
  kubectl -n inventory run "item-$1" --image=${IMG.busybox} --labels="env=$2,team=$3" --command -- sleep 1000000 >/dev/null
done
kubectl -n inventory label pod item-a item-b tier=backend >/dev/null`,
      },
      tasks: [
        { title: "Remove staging", description: "No env=staging Pods remain.", rules: [rule("k8s_resource_count", { kind: "pods", namespace: "inventory", selector: "env=staging", max: 0 }, "No Pods with env=staging remain"), rule("k8s_resource_count", { kind: "pods", namespace: "inventory", min: 5, max: 5 }, "The other five Pods are untouched")] },
        { title: "Label the search team", description: "search Pods carry owner=search-oncall.", rules: [rule("k8s_resource_count", { kind: "pods", namespace: "inventory", selector: "team=search,owner=search-oncall", min: 2, max: 2 }, "Both remaining search Pods have owner=search-oncall"), rule("k8s_resource_count", { kind: "pods", namespace: "inventory", selector: "team!=search,owner", max: 0 }, "No other team was labelled")] },
        { title: "Annotate the namespace", description: "owner-contact annotation set.", rules: [exists("namespace", "inventory"), field("namespace", "inventory", undefined, 'metadata.annotations["owner-contact"]', "equals", "platform@example.com", "inventory has the owner-contact annotation")] },
      ],
      skills: ["kubectl", "workloads"],
    },
  ],
};
