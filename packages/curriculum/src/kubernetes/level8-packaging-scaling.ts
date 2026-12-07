import { rule, type ModuleSpec } from "../types";
import { IMG, apply, deploymentReady, exists, field, httpOk, image, single, waitFor } from "./common";

/** A small, readable Helm chart used by the Helm labs. */
export const webappChart: Record<string, string> = {
  "charts/webapp/Chart.yaml": `apiVersion: v2
name: webapp
description: A small web application packaged for OpsForge labs
type: application
version: 0.1.0
appVersion: "1.27"
`,
  "charts/webapp/values.yaml": `replicaCount: 1

image:
  repository: nginx
  tag: 1.27-alpine
  pullPolicy: IfNotPresent

# Text served on /
message: "hello from helm"

service:
  type: ClusterIP
  port: 80
`,
  "charts/webapp/templates/configmap.yaml": `apiVersion: v1
kind: ConfigMap
metadata:
  name: {{ .Release.Name }}-page
  labels:
    app.kubernetes.io/name: webapp
    app.kubernetes.io/instance: {{ .Release.Name }}
data:
  index.html: {{ .Values.message | quote }}
`,
  "charts/webapp/templates/deployment.yaml": `apiVersion: apps/v1
kind: Deployment
metadata:
  name: {{ .Release.Name }}
  labels:
    app.kubernetes.io/name: webapp
    app.kubernetes.io/instance: {{ .Release.Name }}
spec:
  replicas: {{ .Values.replicaCount }}
  selector:
    matchLabels:
      app.kubernetes.io/instance: {{ .Release.Name }}
  template:
    metadata:
      labels:
        app.kubernetes.io/name: webapp
        app.kubernetes.io/instance: {{ .Release.Name }}
      annotations:
        # Roll the Pods when the page changes.
        checksum/page: {{ .Values.message | sha256sum }}
    spec:
      containers:
        - name: web
          image: "{{ .Values.image.repository }}:{{ .Values.image.tag }}"
          imagePullPolicy: {{ .Values.image.pullPolicy }}
          ports:
            - containerPort: 80
          volumeMounts:
            - name: page
              mountPath: /usr/share/nginx/html
      volumes:
        - name: page
          configMap:
            name: {{ .Release.Name }}-page
`,
  "charts/webapp/templates/service.yaml": `apiVersion: v1
kind: Service
metadata:
  name: {{ .Release.Name }}
spec:
  type: {{ .Values.service.type }}
  selector:
    app.kubernetes.io/instance: {{ .Release.Name }}
  ports:
    - port: {{ .Values.service.port }}
      targetPort: 80
`,
  "charts/webapp/templates/NOTES.txt": `{{ .Release.Name }} is installed in namespace {{ .Release.Namespace }}.
Test it: kubectl -n {{ .Release.Namespace }} port-forward svc/{{ .Release.Name }} 8000:{{ .Values.service.port }}
`,
};

const kustomizeFiles: Record<string, string> = {
  "kustomize/base/deployment.yaml": `apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  replicas: 1
  selector:
    matchLabels: { app: web }
  template:
    metadata:
      labels: { app: web }
    spec:
      containers:
        - name: web
          image: nginx:1.27-alpine
          ports:
            - containerPort: 80
`,
  "kustomize/base/service.yaml": `apiVersion: v1
kind: Service
metadata:
  name: web
spec:
  selector: { app: web }
  ports:
    - port: 80
`,
  "kustomize/base/kustomization.yaml": `apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources:
  - deployment.yaml
  - service.yaml
`,
  "kustomize/overlays/staging/kustomization.yaml": `apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
namespace: staging
resources:
  - ../../base
labels:
  - pairs: { env: staging }
`,
  "kustomize/overlays/prod/kustomization.yaml": `apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources:
  - ../../base
# TODO for production:
#  - deploy into namespace "prod"
#  - 3 replicas of web
#  - image nginx:1.28-alpine
#  - label every resource env=prod
`,
};

export const k8sLevel8: ModuleSpec = {
  slug: "k8s-packaging-scaling",
  title: "Packaging, Configuration Management and Autoscaling",
  summary: "Package and version applications with Helm, manage environment differences with Kustomize, and scale on real CPU metrics with the HorizontalPodAutoscaler.",
  stage: "ADVANCED",
  levelNumber: 8,
  topics: ["Helm charts", "Releases and revisions", "Values and --set", "helm upgrade / rollback", "helm template and lint", "Kustomize bases and overlays", "kubectl apply -k", "metrics-server", "kubectl top", "HorizontalPodAutoscaler", "Scaling behaviour"],
  lessons: [
    {
      slug: "k8s-helm",
      title: "Helm: packaging applications",
      estimatedMinutes: 10,
      contentMd: `
A **chart** is a versioned package of templated manifests. Installing it creates a **release**; each install/upgrade/rollback is a numbered **revision** stored in the cluster (as Secrets in the release's namespace).

~~~
webapp/
  Chart.yaml          # name, chart version, appVersion
  values.yaml         # defaults – the chart's public API
  templates/          # Go templates rendered with .Values, .Release, .Chart
~~~

~~~bash
helm install shop ./webapp -n shop --create-namespace --set replicaCount=2
helm upgrade shop ./webapp -n shop -f values-prod.yaml      # new revision
helm history shop -n shop
helm rollback shop 1 -n shop                                 # creates a NEW revision
helm list -A
helm template ./webapp --set replicaCount=3   # render locally, no cluster changes
helm lint ./webapp
helm get values shop -n shop                  # what was supplied
~~~
Precedence: chart defaults < \`-f\` files (in order) < \`--set\`. \`helm upgrade\` without the values you used before **resets them to defaults** unless you pass \`--reuse-values\` – a classic outage.

Helm 4 (current) keeps chart API v2 compatibility; commands above are the same in Helm 3.
`,
    },
    {
      slug: "k8s-kustomize",
      title: "Kustomize: overlays without templates",
      estimatedMinutes: 7,
      contentMd: `
Kustomize (built into kubectl) composes **plain YAML**: a **base** plus **overlays** that patch it per environment.

~~~yaml
# overlays/prod/kustomization.yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
namespace: prod
resources: [../../base]
replicas:
  - name: web
    count: 3
images:
  - name: nginx
    newTag: 1.28-alpine
labels:
  - pairs: { env: prod }
patches:
  - path: resources-patch.yaml
~~~
~~~bash
kubectl kustomize overlays/prod     # render
kubectl apply -k overlays/prod      # apply
~~~
Helm vs Kustomize: Helm packages and versions apps for *others* to install (with parameters); Kustomize keeps *your own* manifests DRY across environments. Many teams use both – and GitOps tools (Argo CD, Flux) render either.
`,
    },
    {
      slug: "k8s-autoscaling",
      title: "Metrics and autoscaling",
      estimatedMinutes: 8,
      contentMd: `
**metrics-server** collects CPU/memory from kubelets → \`kubectl top nodes|pods\` and the resource metrics API.

The **HorizontalPodAutoscaler** adjusts \`replicas\` of a Deployment/StatefulSet:
~~~
desired = ceil(current × currentUtilisation / targetUtilisation)
~~~
Utilisation is relative to the containers' **requests** – no CPU request, no CPU-based autoscaling.

~~~bash
kubectl autoscale deployment web --min=2 --max=6 --cpu-percent=50
~~~
~~~yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
spec:
  scaleTargetRef: { apiVersion: apps/v1, kind: Deployment, name: web }
  minReplicas: 2
  maxReplicas: 6
  metrics:
    - type: Resource
      resource: { name: cpu, target: { type: Utilization, averageUtilization: 50 } }
  behavior:
    scaleDown: { stabilizationWindowSeconds: 300 }
~~~
Once an HPA manages a Deployment, remove \`replicas\` from your manifests (or GitOps) – otherwise every apply fights the autoscaler. Vertical scaling (VPA) and node autoscaling (Cluster Autoscaler, Karpenter) solve different problems.
`,
    },
  ],
  labs: [
    {
      slug: "k8s-helm-install-upgrade",
      title: "Install and upgrade a Helm release",
      difficulty: "MEDIUM",
      stage: "ADVANCED",
      estimatedMinutes: 18,
      objective: "Install a chart with overrides, upgrade it with a values file, and inspect release history.",
      conceptMd: "A Helm release is an installed chart with values; every change is a revision.",
      instructionsMd: `
The chart \`/root/lab/charts/webapp\` serves a configurable message with nginx. Read its \`values.yaml\` and templates first.

1. Render without installing: \`helm template demo ./charts/webapp --set replicaCount=2\`.
2. Install release **shop** into namespace **shop** (create it with Helm) with **2** replicas and the message \`welcome to the shop\`.
3. Write \`/root/lab/values-v2.yaml\` that keeps 2 replicas and message, and switches the image tag to \`1.28-alpine\`. Upgrade the release with it.
4. Inspect \`helm history shop -n shop\` and \`helm get values shop -n shop\`.
`,
      environment: { cluster: single, files: webappChart },
      tasks: [
        { title: "Install", description: "Release shop is deployed.", rules: [rule("k8s_helm_release", { name: "shop", namespace: "shop", chart: "webapp" }, "Release shop (chart webapp) is deployed")] },
        {
          title: "Upgrade",
          description: "Revision 2+ with the new image, 2 replicas and the custom message.",
          rules: [
            rule("k8s_helm_release", { name: "shop", namespace: "shop", minRevision: 2 }, "shop has been upgraded at least once"),
            rule("file_contains", { path: "/root/lab/values-v2.yaml", pattern: "1\\.28-alpine" }, "values-v2.yaml sets the new tag"),
            image("shop", "shop", IMG.nginxNext),
            deploymentReady("shop", "shop", 2),
            httpOk("http://shop.shop", "shop", "The release serves 'welcome to the shop'", { contains: "welcome to the shop" }, "Did the upgrade keep your message? helm upgrade resets values you don't pass again."),
          ],
        },
      ],
      skills: ["helm"],
    },
    {
      slug: "k8s-helm-rollback",
      title: "Roll back a Helm release",
      difficulty: "MEDIUM",
      stage: "ADVANCED",
      estimatedMinutes: 12,
      objective: "Find the last good revision of a release and roll back to it.",
      conceptMd: "helm rollback re-applies an old revision as a new one.",
      instructionsMd: `
Release **blog** in namespace **blog** was just upgraded and its Pods are failing. Helm still reports it as *deployed* – Helm only knows the manifests were accepted, not that the app works.

1. Find the failure (\`kubectl -n blog get pods\`, \`describe\`).
2. Compare revisions: \`helm history blog -n blog\`, \`helm get values blog -n blog --revision 1\`.
3. Roll back to the last good revision and confirm the Pods are healthy.

> \`helm upgrade --wait\` (or \`--rollback-on-failure\`/\`--atomic\`) would have caught this during the upgrade.
`,
      environment: {
        cluster: single,
        files: webappChart,
        setup: `helm install blog ./charts/webapp -n blog --create-namespace --set message="blog is up" >/dev/null
${waitFor("blog", "blog")}
helm upgrade blog ./charts/webapp -n blog --set message="blog is up" --set image.tag=1.99.9-alpine >/dev/null # broken-image`,
      },
      tasks: [
        {
          title: "Roll back",
          description: "Revision 3 runs the good image again.",
          rules: [rule("k8s_helm_release", { name: "blog", namespace: "blog", minRevision: 3 }, "blog was rolled back (revision 3+)"), image("blog", "blog", IMG.nginx), deploymentReady("blog", "blog"), httpOk("http://blog.blog", "blog", "blog serves its page", { contains: "blog is up" })],
        },
      ],
      skills: ["helm", "troubleshooting"],
    },
    {
      slug: "k8s-kustomize-overlays",
      title: "Environment overlays with Kustomize",
      difficulty: "MEDIUM",
      stage: "ADVANCED",
      estimatedMinutes: 15,
      objective: "Complete a production overlay and apply both environments from one base.",
      conceptMd: "Overlays reuse a base and change namespace, replicas, images and labels declaratively.",
      instructionsMd: `
\`/root/lab/kustomize\` contains a base (Deployment + Service **web**) and two overlays.

1. Render staging: \`kubectl kustomize kustomize/overlays/staging\`, then create namespace **staging** and apply it with \`kubectl apply -k\`.
2. Complete \`overlays/prod/kustomization.yaml\` (see TODO): namespace **prod**, **3** replicas, image \`nginx:1.28-alpine\`, label \`env=prod\` on every resource.
3. Create namespace **prod** and apply the overlay. Compare \`kubectl get deploy -A -l env\`.
`,
      environment: { cluster: single, files: kustomizeFiles },
      tasks: [
        { title: "Staging", description: "staging/web runs the base config.", rules: [deploymentReady("web", "staging", 1), field("deployment", "web", "staging", "metadata.labels.env", "equals", "staging", "staging/web is labelled env=staging")] },
        {
          title: "Production",
          description: "prod/web: 3 replicas, nginx 1.28, env=prod.",
          rules: [deploymentReady("web", "prod", 3), image("web", "prod", IMG.nginxNext), field("deployment", "web", "prod", "metadata.labels.env", "equals", "prod", "prod/web is labelled env=prod"), field("service", "web", "prod", "metadata.labels.env", "equals", "prod", "prod Service is labelled env=prod too")],
        },
      ],
      skills: ["kustomize"],
    },
    {
      slug: "k8s-hpa",
      title: "Autoscale on CPU",
      difficulty: "MEDIUM",
      stage: "ADVANCED",
      estimatedMinutes: 18,
      objective: "Configure a HorizontalPodAutoscaler and watch it react to real load.",
      conceptMd: "The HPA compares CPU usage with CPU requests and adjusts replicas between min and max.",
      instructionsMd: `
Deployment **api** (namespace **scale**) requests \`50m\` CPU per Pod.

1. Check metrics work: \`kubectl top nodes\`, \`kubectl -n scale top pods\`.
2. Create an HPA **api** for the Deployment: min **2**, max **6**, target **50%** average CPU utilisation (\`autoscaling/v2\`).
3. Generate load from another terminal tab and watch \`kubectl -n scale get hpa api -w\`:
   \`kubectl -n scale run load --image=${IMG.busybox} --restart=Never -- sh -c 'while true; do wget -q -O- http://api >/dev/null; done'\`
4. Delete the load Pod and observe the (deliberately slow) scale-down.
`,
      environment: {
        cluster: single,
        setup: `kubectl create namespace scale >/dev/null
${apply(`
apiVersion: apps/v1
kind: Deployment
metadata: { name: api, namespace: scale }
spec:
  replicas: 1
  selector: { matchLabels: { app: api } }
  template:
    metadata: { labels: { app: api } }
    spec:
      containers:
        - name: nginx
          image: ${IMG.nginx}
          ports: [{ containerPort: 80 }]
          resources:
            requests: { cpu: 50m, memory: 32Mi }
            limits: { cpu: 200m, memory: 64Mi }
---
apiVersion: v1
kind: Service
metadata: { name: api, namespace: scale }
spec:
  selector: { app: api }
  ports: [{ port: 80 }]
`)}
${waitFor("api", "scale")}`,
      },
      tasks: [
        {
          title: "HPA configured",
          description: "min 2, max 6, 50% CPU.",
          rules: [
            exists("horizontalpodautoscaler", "api", "scale"),
            field("horizontalpodautoscaler", "api", "scale", "spec.minReplicas", "equals", 2, "minReplicas is 2"),
            field("horizontalpodautoscaler", "api", "scale", "spec.maxReplicas", "equals", 6, "maxReplicas is 6"),
            field("horizontalpodautoscaler", "api", "scale", "spec.metrics[0].resource.target.averageUtilization", "equals", 50, "Target is 50% CPU"),
          ],
        },
        {
          title: "HPA in control",
          description: "Metrics flow and the HPA enforces its minimum.",
          hint: "It can take a minute before the first metrics arrive.",
          rules: [
            field("horizontalpodautoscaler", "api", "scale", "status.currentMetrics[0].resource.current.averageUtilization", "exists", null, "The HPA is receiving CPU metrics"),
            field("deployment", "api", "scale", "status.readyReplicas", "gte", 2, "api runs at least 2 ready replicas"),
          ],
        },
      ],
      skills: ["autoscaling", "resource-management"],
    },
  ],
};

