#!/bin/sh
# Supervises the lab's private Docker Engine.
#
# dockerd is NOT this container's main process: it runs in a restart loop so
# learners can edit /etc/docker/daemon.json, restart the engine
# (dockerlab-restart-engine), and even break it on purpose in troubleshooting
# scenarios without destroying their lab environment.

ARGS="--host=unix:///var/run/docker.sock"

# Optional pull-through cache to cut Docker Hub traffic / rate limits.
if [ -n "$DOCKERLAB_REGISTRY_MIRROR" ]; then
  ARGS="$ARGS --registry-mirror=$DOCKERLAB_REGISTRY_MIRROR"
fi

touch /var/log/dockerd.log
echo "[dockerlab] engine supervisor started" >> /var/log/dockerd.log

while true; do
  echo "[dockerlab] $(date -Iseconds) starting dockerd" >> /var/log/dockerd.log
  # dockerd-entrypoint.sh sets up cgroups/mounts needed for Docker-in-Docker.
  dockerd-entrypoint.sh dockerd $ARGS >> /var/log/dockerd.log 2>&1
  echo "[dockerlab] $(date -Iseconds) dockerd exited with code $? – restarting in 2s" >> /var/log/dockerd.log
  rm -f /var/run/docker.pid
  sleep 2
done
