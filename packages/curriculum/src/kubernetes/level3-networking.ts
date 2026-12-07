import { rule, type ModuleSpec } from "../types";
import { IMG, apply, deploymentReady, exists, field, httpOk, sh, single, waitFor, waitTraefik, withIngress } from "./common";

/** Small nginx page served from a ConfigMap, so each backend answers with its own name. */
export const namedSite = (name: string, ns: string, text: string, replicas = 2, extraLabels: Record<string, string> = {}, extraFiles: string[] = []) => {
  const labels = { app: name, ...extraLabels };
  const files = extraFiles.map((f) => `\n  ${f}: "${text}\\n"`).join("");
  const labelYaml = Object.entries(labels).map(([k, v]) => `${k}: ${v}`).join(", ");
  return apply(`
apiVersion: v1
kind: ConfigMap
metadata: { name: ${name}-page, namespace: ${ns} }
data:
  index.html: "${text}\\n"${files}
---
apiVersion: apps/v1
kind: Deployment
metadata: { name: ${name}, namespace: ${ns} }
spec:
  replicas: ${replicas}
  selector: { matchLabels: { app: ${name} } }
  template:
    metadata: { labels: { ${labelYaml} } }
    spec:
      containers:
        - name: nginx
          image: ${IMG.nginx}
          ports: [{ containerPort: 80, name: http }]
          volumeMounts: [{ name: page, mountPath: /usr/share/nginx/html }]
      volumes: [{ name: page, configMap: { name: ${name}-page } }]
`);
};

export const k8sLevel3: ModuleSpec = {
  slug: "k8s-networking",
  title: "Services, DNS and Ingress",
  summary: "Give moving Pods stable addresses: ClusterIP, NodePort and LoadBalancer Services, cluster DNS across namespaces, and HTTP routing with Ingress.",
  stage: "INTERMEDIATE",
  levelNumber: 3,
  topics: ["Pod networking model", "Services", "ClusterIP", "NodePort", "LoadBalancer", "EndpointSlices", "targetPort", "CoreDNS", "Service FQDNs", "Ingress", "IngressClass", "Host and path routing", "port-forward"],
  lessons: [
    {
      slug: "k8s-services",
      title: "Services: stable addresses for moving Pods",
      estimatedMinutes: 9,
      contentMd: `
## The networking model
Every Pod gets its own IP; any Pod can reach any other Pod's IP without NAT (unless a NetworkPolicy says otherwise). But Pod IPs change every time a Pod is replaced – you never hard-code them.

## Service = selector + virtual IP
~~~yaml
apiVersion: v1
kind: Service
metadata: { name: api, namespace: shop }
spec:
  selector: { app: api }        # which Pods receive traffic
  ports:
    - port: 80                  # the Service's port
      targetPort: 8080          # the container's port (number or named port)
~~~
The EndpointSlice controller keeps a list of **ready** Pods matching the selector. kube-proxy programs every node so traffic to the Service's ClusterIP:port is load-balanced to those endpoints.

**Debugging rule #1:** \`kubectl get endpointslices -l kubernetes.io/service-name=api\` (or \`kubectl describe svc api\`). No endpoints ⇒ the selector matches no *ready* Pods. Wrong targetPort ⇒ endpoints exist but connections are refused.

## Types
| Type | Reachable from | Typical use |
|---|---|---|
| ClusterIP (default) | inside the cluster | service-to-service |
| NodePort | every node's IP on a port 30000–32767 | simple external access, behind your own LB |
| LoadBalancer | an external load balancer the cloud (or k3s's ServiceLB) provisions | production external entry |
| Headless (\`clusterIP: None\`) | DNS returns Pod IPs directly | StatefulSets, client-side balancing |

## Reaching services from your lab shell
- NodePort: \`curl http://$(opsforge-node-ip):30080\`
- Anything: \`kubectl port-forward svc/api 8000:80\` then \`curl localhost:8000\`
- From inside: \`kubectl run tmp --rm -it --image=busybox:1.37 --restart=Never -- wget -qO- http://api.shop\`
`,
    },
    {
      slug: "k8s-dns",
      title: "Cluster DNS",
      estimatedMinutes: 6,
      contentMd: `
CoreDNS gives every Service a name:

~~~
<service>.<namespace>.svc.cluster.local
~~~

A Pod's \`/etc/resolv.conf\` has search domains for **its own namespace**, so from a Pod in \`shop\`:
| Name | Resolves? |
|---|---|
| \`api\` | yes – api.shop.svc.cluster.local |
| \`api.shop\` | yes |
| \`catalog\` (Service in \`backend\`) | **no** – looks for catalog.shop… |
| \`catalog.backend\` | yes |

Headless services also publish per-Pod records for StatefulSets: \`redis-0.redis.data.svc.cluster.local\`.

Debug with a throwaway Pod: \`kubectl run dns --rm -it --image=busybox:1.37 --restart=Never -- nslookup api.shop\`.
`,
    },
    {
      slug: "k8s-ingress",
      title: "Ingress: HTTP routing at the edge",
      estimatedMinutes: 7,
      contentMd: `
An **Ingress** describes HTTP(S) routing – hosts and paths to Services. An **ingress controller** (Traefik in k3s, ingress-nginx, cloud controllers…) watches Ingress objects and does the actual proxying. No controller ⇒ Ingress objects do nothing.

~~~yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata: { name: shop, namespace: shop }
spec:
  ingressClassName: traefik
  rules:
    - host: shop.local
      http:
        paths:
          - path: /
            pathType: Prefix
            backend: { service: { name: web, port: { number: 80 } } }
~~~

\`pathType\`: \`Prefix\` (segment-wise prefix) or \`Exact\`. TLS: add \`spec.tls\` with a Secret of type \`kubernetes.io/tls\`.

In labs with Ingress, Traefik is published at **localhost:8080** inside your lab shell:
~~~bash
curl -H 'Host: shop.local' http://localhost:8080/
~~~
The Gateway API (\`Gateway\`, \`HTTPRoute\`) is the newer, more expressive successor; Ingress remains widely used.
`,
    },
  ],
  labs: [
    {
      slug: "k8s-clusterip-service",
      title: "Expose a Deployment inside the cluster",
      difficulty: "EASY",
      stage: "INTERMEDIATE",
      estimatedMinutes: 12,
      objective: "Create a ClusterIP Service, inspect its endpoints and call it by DNS name from another Pod.",
      conceptMd: "A Service selects ready Pods by label and gives them one virtual IP and DNS name.",
      instructionsMd: `
Deployment **catalog** (namespace **shop**) is running two nginx replicas, each serving a page that says *catalog*.

1. Expose it with a ClusterIP Service named **catalog** on port **80**.
2. Inspect: \`kubectl -n shop get svc,endpointslices\` and \`kubectl -n shop describe svc catalog\`. How many endpoints, and which IPs?
3. Call it from a throwaway Pod: \`kubectl -n shop run tmp --rm -it --image=${IMG.busybox} --restart=Never -- wget -qO- http://catalog\`.
4. Scale **catalog** to 3 and watch the endpoint count change.
`,
      environment: { cluster: single, setup: `kubectl create namespace shop >/dev/null\n${namedSite("catalog", "shop", "catalog")}\n${waitFor("catalog", "shop")}` },
      tasks: [
        {
          title: "Create the Service",
          description: "Service shop/catalog (ClusterIP, port 80) has 3 ready endpoints.",
          rules: [
            exists("service", "catalog", "shop"),
            field("service", "catalog", "shop", "spec.type", "equals", "ClusterIP", "catalog is a ClusterIP Service"),
            deploymentReady("catalog", "shop", 3),
            rule("k8s_service_endpoints", { name: "catalog", namespace: "shop", min: 3 }, "catalog has 3 ready endpoints"),
          ],
        },
        { title: "Reach it by name", description: "http://catalog.shop answers from inside the cluster.", rules: [httpOk("http://catalog.shop.svc.cluster.local", "shop", "http://catalog.shop.svc.cluster.local serves the catalog page", { contains: "catalog" })] },
      ],
      skills: ["services", "networking"],
    },
    {
      slug: "k8s-nodeport-service",
      title: "NodePort: reach the cluster from outside",
      difficulty: "EASY",
      stage: "INTERMEDIATE",
      estimatedMinutes: 10,
      objective: "Publish a Service on every node's IP and reach it from outside the cluster.",
      conceptMd: "A NodePort Service opens the same port (30000–32767) on every node and forwards it to the Service's endpoints.",
      instructionsMd: `
1. Deployment **landing** (namespace **web**) is running. Create a **NodePort** Service named **landing** that maps port 80 to the Pods' port 80 and uses the fixed nodePort **30080**.
2. From your lab shell (outside the cluster): \`curl http://$(opsforge-node-ip):30080\`.
3. Why would you put a load balancer in front of NodePorts in production?
`,
      environment: { cluster: single, setup: `kubectl create namespace web >/dev/null\n${namedSite("landing", "web", "landing page")}\n${waitFor("landing", "web")}` },
      tasks: [
        {
          title: "NodePort Service",
          description: "Service web/landing, type NodePort, nodePort 30080.",
          rules: [
            field("service", "landing", "web", "spec.type", "equals", "NodePort", "landing is a NodePort Service"),
            field("service", "landing", "web", "spec.ports[0].nodePort", "equals", 30080, "nodePort is 30080"),
          ],
        },
        { title: "Reach it from outside", description: "The node answers on 30080.", rules: [sh("curl -sf --max-time 5 http://$(opsforge-node-ip):30080/ | grep -q 'landing page'", "curl http://<node-ip>:30080 returns the landing page")] },
      ],
      skills: ["services", "networking"],
    },
    {
      slug: "k8s-fix-service-routing",
      title: "Fix a Service that routes nowhere",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 15,
      objective: "Diagnose Services with empty or wrong endpoints using selectors, labels and target ports.",
      conceptMd: "No endpoints → the selector matches no ready Pod. Endpoints but connection refused → targetPort does not match a listening container port.",
      instructionsMd: `
In namespace **orders** two Services are broken:

- **orders-api** has no endpoints at all.
- **orders-web** has endpoints, but every request fails.

Investigate with \`kubectl -n orders describe svc\`, \`get endpointslices\` and \`get pods --show-labels\`. Fix the **Services** (do not change the Deployments) so both answer on port 80.
`,
      environment: {
        cluster: single,
        setup: `kubectl create namespace orders >/dev/null
${namedSite("orders-api", "orders", "orders api", 2, { tier: "backend" })}
${namedSite("orders-web", "orders", "orders web", 2, { tier: "frontend" })}
${apply(`
apiVersion: v1
kind: Service
metadata: { name: orders-api, namespace: orders }
spec:
  selector: { app: orders, tier: backend }
  ports: [{ port: 80, targetPort: 80 }]
---
apiVersion: v1
kind: Service
metadata: { name: orders-web, namespace: orders }
spec:
  selector: { app: orders-web }
  ports: [{ port: 80, targetPort: 8080 }]
`)}
${waitFor("orders-api", "orders")}
${waitFor("orders-web", "orders")}`,
      },
      tasks: [
        { title: "orders-api", description: "Has endpoints and answers.", rules: [rule("k8s_service_endpoints", { name: "orders-api", namespace: "orders", min: 2 }, "orders-api has 2 ready endpoints", "Compare the Service selector with the Pods' labels."), httpOk("http://orders-api.orders", "orders", "orders-api answers on port 80", { contains: "orders api" })] },
        { title: "orders-web", description: "Answers on port 80.", rules: [httpOk("http://orders-web.orders", "orders", "orders-web answers on port 80", { contains: "orders web" }, "What port does nginx actually listen on?")] },
        { title: "Deployments untouched", description: "The fix lives in the Services.", rules: [deploymentReady("orders-api", "orders", 2), deploymentReady("orders-web", "orders", 2)] },
      ],
      skills: ["services", "troubleshooting"],
    },
    {
      slug: "k8s-cross-namespace-dns",
      title: "DNS across namespaces",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 12,
      objective: "Use the right DNS names between namespaces and verify name resolution from inside Pods.",
      conceptMd: "Short Service names only resolve inside the same namespace; other namespaces need <service>.<namespace>.",
      instructionsMd: `
The **storefront** (namespace **frontend**) reads the address of the inventory API from ConfigMap **storefront-config**, key \`INVENTORY_URL\`. It is currently \`http://inventory\` – but **inventory** runs in namespace **backend**.

1. Prove the problem: \`kubectl -n frontend run dns --rm -it --image=${IMG.busybox} --restart=Never -- nslookup inventory\`.
2. Fix \`INVENTORY_URL\` with a name that works from **frontend** (keep \`http://\` and port 80).
3. Restart the storefront so it picks up the new value (\`kubectl rollout restart\`) and check its env with \`kubectl exec\`.
`,
      environment: {
        cluster: single,
        setup: `kubectl create namespace backend >/dev/null
kubectl create namespace frontend >/dev/null
${namedSite("inventory", "backend", "inventory ok")}
kubectl -n backend expose deploy inventory --port 80 >/dev/null
kubectl -n frontend create configmap storefront-config --from-literal=INVENTORY_URL=http://inventory >/dev/null
${apply(`
apiVersion: apps/v1
kind: Deployment
metadata: { name: storefront, namespace: frontend }
spec:
  replicas: 1
  selector: { matchLabels: { app: storefront } }
  template:
    metadata: { labels: { app: storefront } }
    spec:
      containers:
        - name: app
          image: ${IMG.busybox}
          command: ["sh", "-c", "echo using $INVENTORY_URL; sleep 1000000"]
          envFrom: [{ configMapRef: { name: storefront-config } }]
`)}
${waitFor("inventory", "backend")}`,
      },
      tasks: [
        {
          title: "Correct the address",
          description: "INVENTORY_URL points at inventory in namespace backend.",
          rules: [
            field("configmap", "storefront-config", "frontend", "data.INVENTORY_URL", "matches", "^http://inventory\\.backend(\\.svc(\\.cluster\\.local)?)?(:80)?/?$", "INVENTORY_URL uses a cross-namespace name"),
            httpOk("http://inventory.backend", "frontend", "inventory is reachable from the frontend namespace", { contains: "inventory ok" }),
          ],
        },
        {
          title: "Roll it out",
          description: "The running storefront sees the corrected value.",
          hint: "Environment variables are read when the container starts.",
          rules: [rule("k8s_pod_exec", { namespace: "frontend", selector: "app=storefront", command: ["printenv", "INVENTORY_URL"], contains: "inventory.backend" }, "The running storefront Pod has the new INVENTORY_URL")],
        },
      ],
      skills: ["networking", "configuration"],
    },
    {
      slug: "k8s-ingress-routing",
      title: "Route HTTP traffic with Ingress",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 18,
      objective: "Route two hostnames and a path prefix to three Services through the cluster's ingress controller.",
      conceptMd: "An Ingress maps hosts and paths to Services; the ingress controller (Traefik here) enforces it.",
      instructionsMd: `
Namespace **sites** runs three Deployments – **shop**, **blog** and **shop-api** – each serving a page with its own name. Services do not exist yet.

1. Create ClusterIP Services **shop**, **blog** and **shop-api** (port 80).
2. Create one Ingress named **sites** (ingressClassName \`traefik\`) so that:
   - \`shop.local/\` → shop
   - \`shop.local/api\` → shop-api
   - \`blog.local/\` → blog
3. Test from your lab shell: \`curl -H 'Host: shop.local' localhost:8080/\`, \`…/api\`, and \`-H 'Host: blog.local'\`.
`,
      environment: {
        cluster: withIngress,
        setup: `kubectl create namespace sites >/dev/null
${namedSite("shop", "sites", "shop home")}
${namedSite("blog", "sites", "blog home")}
${namedSite("shop-api", "sites", "shop api", 2, {}, ["api"])}
${waitTraefik}
${waitFor("shop", "sites")}
${waitFor("blog", "sites")}
${waitFor("shop-api", "sites")}`,
      },
      tasks: [
        { title: "Services", description: "Three Services with endpoints.", rules: ["shop", "blog", "shop-api"].map((n) => rule("k8s_service_endpoints", { name: n, namespace: "sites", min: 1 }, `Service ${n} has endpoints`)) },
        {
          title: "Ingress rules",
          description: "Host and path routing through Traefik.",
          hint: "Use pathType: Prefix. Paths are matched longest-first, so /api wins over / for shop.local.",
          rules: [
            exists("ingress", "sites", "sites"),
            sh("curl -sf --max-time 5 -H 'Host: shop.local' http://localhost:8080/ | grep -q 'shop home'", "shop.local/ is routed to shop"),
            sh("curl -sf --max-time 5 -H 'Host: shop.local' http://localhost:8080/api | grep -q 'shop api'", "shop.local/api is routed to shop-api", "A 404 from nginx means the request did reach a backend – check which one with the response body."),
            sh("curl -sf --max-time 5 -H 'Host: blog.local' http://localhost:8080/ | grep -q 'blog home'", "blog.local/ is routed to blog"),
          ],
        },
      ],
      skills: ["ingress", "networking"],
    },
  ],
};
