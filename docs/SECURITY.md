# DockerLab – Security model

DockerLab deliberately runs untrusted code: learners get root shells with a Docker Engine. Security is therefore about **containing** each environment, not about restricting what learners type.

## Trust boundaries

| Boundary | Control |
|---|---|
| Browser → API | httpOnly, SameSite=Lax JWT cookie; CORS limited to `WEB_ORIGIN`; mutating requests must be JSON (blocks form-based CSRF); helmet headers; rate limits on auth, lab start, validation |
| Browser → terminal | WebSocket upgrade requires the auth cookie **and** `Origin == WEB_ORIGIN` (blocks cross-site WebSocket hijacking); session ownership and RUNNING state checked server-side; max 6 terminals per session; 64 KB frame limit |
| API → environments | Only through the `ExecutionProvider`. Commands are passed as argv arrays; names in playground actions are validated against a strict pattern; editor file access is limited to `/root/lab/` and `/etc/docker/` |
| Learner → platform | Learner commands execute only inside their own environment. Nothing runs on the API host |
| Environment → environment | Dedicated `dockerlab-labs` bridge with inter-container communication disabled; no published ports |
| Environment → host | cgroup limits (CPU, memory incl. swap, PIDs), init process, automatic expiry and idle stop, orphan cleanup. The host Docker socket is **never** mounted into an environment |

## The privileged-container caveat (local development)

Docker-in-Docker on the default `runc` runtime requires `--privileged`. A privileged container can, with effort, escape to the host. That is acceptable **only** for local development by trusted users, which is what `LAB_PROVIDER=docker-local` with `LAB_RUNTIME=runc` is for. The API logs a warning on startup in this mode.

For any shared or public deployment use one of:

1. **Sysbox** (`LAB_RUNTIME=sysbox-runc`, Linux hosts): system containers that run dockerd unprivileged, with user-namespace isolation. No `--privileged` flag is set in this mode.
2. **Dedicated disposable VMs** (recommended for production, required for `tier: "vm"` labs): a remote worker provider creates one VM or microVM per session; the VM boundary is the isolation boundary.

In both cases run lab workers on hosts separate from the API and database.

## Kubernetes labs

Kubernetes labs use the same boundary: the k3s node containers are created by k3d **inside the session's private engine**, so the learner's cluster (and its cluster-admin credentials) never touches the platform's engine or other learners' clusters. Additional notes:
- The node containers are privileged *within* the lab container (as kind/k3d always are); the lab container itself is the isolation boundary – the same caveat and the same production options (sysbox or per-session VMs) apply.
- When a multi-node lab starts on the runc runtime, `opsforge-cluster` raises `fs.inotify.max_user_instances/watches` (not namespaced – it affects the Docker host/VM). This only raises limits; document or pre-set it on shared workers.
- Validation probes are short-lived Pods that comply with the *restricted* Pod Security Standard (non-root, no privilege escalation, all capabilities dropped, seccomp RuntimeDefault, small resource limits).
- Cluster views never return Secret values: inspection lists key names only and YAML views redact `data`/`stringData` and the last-applied annotation.
- Kubernetes labs need more memory (`K8S_LAB_MEMORY_MB`, default 4096) and PIDs (`K8S_LAB_PIDS_LIMIT`, default 4096); size `LAB_MAX_SESSIONS_TOTAL` accordingly.

## Additional production controls (Phase 6 checklist)

- Egress allow-list for lab networks (registries, package mirrors); block cloud metadata endpoints (169.254.169.254) from lab networks.
- Per-user and global session quotas (already configurable), plus abuse monitoring (CPU-mining detection via sustained CPU, outbound connection volume).
- Secrets from a secret manager; `JWT_SECRET` rotation; `COOKIE_SECURE=true` behind HTTPS.
- Run the API as a non-root user; restrict its access to the worker API with mTLS.
- Audit log of lab session lifecycle events and admin actions.
