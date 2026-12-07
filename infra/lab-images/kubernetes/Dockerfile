# OpsForge – Kubernetes lab runtime image
#
# One container from this image = one isolated Kubernetes lab for one session.
# It extends the Docker lab image (private Docker Engine, Docker-in-Docker) and
# adds kubectl, helm and k3d. The provider then creates a real k3s cluster with
# k3d *inside the session's private engine* – one server node, optionally agent
# nodes. Learners get full cluster-admin on a cluster nobody else uses.
#
# Nothing touches the host engine: the cluster's node containers live in the
# lab container's own dockerd. See docs/adr/0008 and docs/SECURITY.md.
#
# Build with:  npm run lab:image:k8s   (pre-downloads node + workload images so
# labs start quickly and keep working when Docker Hub is slow or rate-limited)

ARG BASE_IMAGE=dockerlab/lab-docker:latest
FROM ${BASE_IMAGE}

ARG TARGETARCH
ARG KUBECTL_VERSION=v1.35.11
ARG K3S_TAG=v1.35.11-k3s1
ARG K3D_VERSION=v5.8.3
ARG HELM_VERSION=v4.2.0

RUN set -eux; \
    arch="${TARGETARCH:-amd64}"; \
    curl -fsSLo /usr/local/bin/kubectl "https://dl.k8s.io/release/${KUBECTL_VERSION}/bin/linux/${arch}/kubectl"; \
    curl -fsSLo /usr/local/bin/k3d "https://github.com/k3d-io/k3d/releases/download/${K3D_VERSION}/k3d-linux-${arch}"; \
    curl -fsSL "https://get.helm.sh/helm-${HELM_VERSION}-linux-${arch}.tar.gz" | tar -xz -C /tmp; \
    mv "/tmp/linux-${arch}/helm" /usr/local/bin/helm; rm -rf "/tmp/linux-${arch}"; \
    chmod +x /usr/local/bin/kubectl /usr/local/bin/k3d /usr/local/bin/helm; \
    # k3s air-gap images (pause, coredns, local-path, metrics-server, traefik…), imported by every node at boot.
    mkdir -p /opt/opsforge/k3s-images /opt/opsforge/cache /root/.kube; \
    k3s_release="$(echo "${K3S_TAG}" | sed 's/-k3s/%2Bk3s/')"; \
    curl -fsSLo /opt/opsforge/k3s-images/k3s-airgap-images.tar.zst \
      "https://github.com/k3s-io/k3s/releases/download/${k3s_release}/k3s-airgap-images-${arch}.tar.zst"; \
    kubectl completion bash > /usr/share/bash-completion/completions/kubectl; \
    helm completion bash > /usr/share/bash-completion/completions/helm; \
    k3d completion bash > /usr/share/bash-completion/completions/k3d

# Optional preloaded images produced by build.mjs (cache/ may contain only .gitkeep).
COPY cache/ /opt/opsforge/cache/
RUN if [ -f /opt/opsforge/cache/workload-images.tar ]; then mv /opt/opsforge/cache/workload-images.tar /opt/opsforge/k3s-images/; fi; \
    rm -f /opt/opsforge/cache/.gitkeep

COPY opsforge-cluster opsforge-node-ip /usr/local/bin/
COPY bashrc /root/.bashrc
COPY motd /etc/motd
RUN sed -i 's/\r$//' /usr/local/bin/opsforge-cluster /usr/local/bin/opsforge-node-ip /root/.bashrc /etc/motd \
 && chmod +x /usr/local/bin/opsforge-cluster /usr/local/bin/opsforge-node-ip \
 && cp /root/.bashrc /root/.bash_profile

ENV K3S_IMAGE="rancher/k3s:${K3S_TAG}" \
    K3D_TOOLS_TAG="${K3D_VERSION}" \
    KUBECONFIG=/root/.kube/config \
    KUBE_EDITOR=vim

LABEL org.dockerlab.role="lab-runtime" org.dockerlab.domain="kubernetes"
