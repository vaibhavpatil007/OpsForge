# OpsForge – Docker lab runtime image
#
# One container from this image = one isolated lab environment for one user session.
# It runs its OWN Docker Engine (Docker-in-Docker). Everything the learner does
# (docker run, build, network create, compose up, swarm init...) happens against
# that private engine, never against the host engine.
#
# Isolation notes (see docs/SECURITY.md):
#   * Local dev: started with --privileged (required by DinD on plain runc).
#   * Production: run with the sysbox runtime (LAB_RUNTIME=sysbox-runc) or inside a
#     dedicated disposable VM per session. Never mount the host docker.sock.

FROM docker:27-dind

# Tools a learner needs for real troubleshooting work.
RUN apk add --no-cache \
      bash bash-completion curl wget jq git vim nano less tree \
      iproute2 iputils bind-tools net-tools procps htop ncurses \
      openssl ca-certificates coreutils findutils grep sed tar gzip \
  && mkdir -p /root/lab /etc/dockerlab

COPY start-lab.sh /usr/local/bin/start-lab.sh
COPY dockerlab-restart-engine /usr/local/bin/dockerlab-restart-engine
COPY bashrc /root/.bashrc
COPY motd /etc/motd
# Strip CRLF in case the repo was checked out on Windows with autocrlf.
RUN sed -i 's/\r$//' /usr/local/bin/start-lab.sh /usr/local/bin/dockerlab-restart-engine /root/.bashrc /etc/motd \
 && chmod +x /usr/local/bin/start-lab.sh /usr/local/bin/dockerlab-restart-engine \
 && cp /root/.bashrc /root/.bash_profile \
 && ln -sf /usr/share/bash-completion/bash_completion /etc/profile.d/bash_completion.sh || true

# Only a unix socket inside the lab – no TCP listener, no TLS certs needed.
ENV DOCKER_TLS_CERTDIR="" \
    DOCKER_HOST="unix:///var/run/docker.sock" \
    TERM=xterm-256color \
    LANG=C.UTF-8

WORKDIR /root/lab
LABEL org.dockerlab.role="lab-runtime" org.dockerlab.domain="docker"

# The provider starts this container with --init so tini reaps zombies as PID 1.
ENTRYPOINT ["/usr/local/bin/start-lab.sh"]
