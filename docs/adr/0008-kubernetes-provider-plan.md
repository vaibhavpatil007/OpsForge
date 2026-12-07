# 0008 – Kubernetes labs via a separate cluster provider (accepted, implemented)

**Context.** Kubernetes is the next domain. Running clusters inside the Docker lab container would couple two very different environments and limit administration exercises.

**Proposal.**
- New provider `kubernetes` implementing `ExecutionProvider`, selected by the Kubernetes domain's `providerKey`.
- Cluster profiles per lab: `single` (k3s / kind single node – pods, deployments, services), `multi` (kind/k3d with 1 control plane + 2 workers – scheduling, network policies with a policy-capable CNI), `kubeadm` (VM-tier – upgrades, certificates, etcd backup/restore, node failures), `ha` (VM-tier, 3 control planes).
- Local development adapter: a "workstation" container (kubectl, helm, k9s, kind/k3d) that creates the cluster inside the session's private engine – same isolation model as Docker labs; production: disposable VMs.
- Validators run `kubectl get … -o json` inside the environment: rule types such as `k8s_deployment_ready`, `k8s_pod_phase`, `k8s_service_endpoints`, `k8s_ingress_routes`, `k8s_networkpolicy_blocks` (active probe), `k8s_pvc_bound`, `k8s_rbac_can_i`, `k8s_helm_release`.
- Playground: cluster topology (nodes → pods → services) from live API data.

**Status.** Accepted and implemented for the local adapter:
- `KubernetesClusterProvider` (apps/api/src/providers/kubernetes) extends the Docker lab provider's isolation (one disposable lab container per session, private engine, isolated network, no host socket) and runs `opsforge-cluster create` from the `dockerlab/lab-k8s` image. Profiles implemented: `single`, `multi` (1 server + 2 agents), plus `ingress` (Traefik on localhost:8080 in the lab) and `etcd` (embedded etcd) options. k3s ships flannel with the kube-router NetworkPolicy controller, local-path storage and metrics-server, so policies, PVCs and HPAs behave like production clusters.
- k3s node and workload images are preloaded into the lab image (air-gap images, `docker load` of the node image), so clusters start without registry pulls.
- 27 validators (`K8S_RULE_TYPES`), including probes that run a short-lived, restricted-profile busybox Pod to test HTTP reachability and NetworkPolicies from inside the cluster.
- `kubeadm`/`ha` profiles remain future work: they need VM-tier workers, not nested containers. Until then, upgrade and etcd-restore topics are taught in lessons without pretending to be hands-on.
