# Deploying OpsForge

This guide takes you from a local install to a public site. For development on your own machine, the [README installation](../README.md#installation) is all you need.

> ⚠️ **Read this before going public.** Every lab is a container that runs its own Docker Engine. With the default `LAB_RUNTIME=runc` these containers are **privileged**: a learner can break out of the lab and control your server. That is fine on your laptop and **unacceptable once strangers can sign up**. Public deployments must run labs with **Sysbox** (below). The API logs a warning – and administrators see a red banner under **Settings** – when privileged labs run on a non-local address.

## 1. Choose how to run it

| Option | When |
|---|---|
| `npm run dev` | Development and trying it out ([README](../README.md#installation)) |
| **Docker Compose** (`docker-compose.app.yml`) | A single server, a classroom or a small team. Only Docker is needed on the host. |
| Your own orchestration | Larger deployments – use the same `Dockerfile` targets (`api`, `web`) |

## 2. Server requirements

- **Linux** host (Ubuntu 22.04/24.04 LTS or Debian 12 recommended) with Docker Engine and the Compose plugin. Sysbox – required for public labs – runs on Linux only.
- **Sizing:** about 2 GB for the platform itself, plus per *concurrent* lab ~1 GB (Docker labs, limit `LAB_MEMORY_MB`) or ~2–4 GB (Kubernetes labs, limit `K8S_LAB_MEMORY_MB`). Example: 16 GB RAM / 8 vCPU handles roughly 8–10 Docker labs or 3–4 Kubernetes labs at once. Cap the total with `LAB_MAX_SESSIONS_TOTAL`.
- **Disk:** 40 GB+ SSD (lab images ≈ 3 GB, plus images learners pull inside labs).
- A **domain name** with DNS records pointing at the server, and ports 80/443 open.

## 3. Install Sysbox (public deployments)

[Sysbox](https://github.com/nestybox/sysbox) runs Docker-in-Docker (and the k3s clusters of Kubernetes labs) **without** privileged containers, using Linux user namespaces.

1. Install it by following the [official Sysbox installation guide](https://github.com/nestybox/sysbox/blob/master/docs/user-guide/install-package.md) (packages for Ubuntu and Debian). The installer registers the `sysbox-runc` runtime with Docker.
2. Check: `docker info | grep -i runtimes` must list `sysbox-runc`.
3. In `.env`: `LAB_RUNTIME=sysbox-runc`.

Verify by starting a lab, then on the host: `docker inspect -f '{{.HostConfig.Runtime}} {{.HostConfig.Privileged}}' $(docker ps -q --filter label=org.dockerlab.managed=true | head -1)` → `sysbox-runc false`.

Per-session virtual machines (an even stronger boundary) are on the [roadmap](ROADMAP.md); see the threat model in [SECURITY.md](SECURITY.md).

## 4. Configure

```bash
git clone https://github.com/vaibhavpatil007/OpsForge.git   # or your fork
cd OpsForge
cp .env.example .env
```

Set at least these in `.env`:

```bash
JWT_SECRET=<output of: node -e "console.log(require('crypto').randomBytes(48).toString('hex'))">
#   (no Node on the server? use: openssl rand -hex 48)
WEB_ORIGIN=https://learn.example.com
COOKIE_SECURE=true
LAB_RUNTIME=sysbox-runc
NEXT_PUBLIC_API_URL=https://api.learn.example.com
NEXT_PUBLIC_WS_URL=wss://api.learn.example.com
NEXT_PUBLIC_SITE_URL=https://learn.example.com
LAB_MAX_SESSIONS_TOTAL=10          # fit to your server size
```

Optional: `AI_PROVIDER=anthropic` + `ANTHROPIC_API_KEY` for the learning assistant and AI grading; `DOCKERLAB_REGISTRY_MIRROR` for a pull-through cache.

Rebranding (name, logo, colours, operator details, source link): edit `brand.config.json` – see [REBRANDING.md](REBRANDING.md). If you modify the code, set `sourceCodeUrl` to your public fork (AGPL requirement).

## 5. Build the lab images

The API starts labs from these images on the same host:

```bash
docker build -t dockerlab/lab-docker:latest infra/lab-images/docker
# Kubernetes labs (needs Node.js 20+ on the build machine, ~1.5 GB download once):
node infra/lab-images/kubernetes/build.mjs
```

Without Node on the server, build `dockerlab/lab-k8s` on another machine and transfer it (`docker save dockerlab/lab-k8s:latest | ssh server docker load`), or set `K8S_LABS_ENABLED=false`.

## 6. Start the platform

```bash
docker compose -f docker-compose.yml -f docker-compose.app.yml up -d --build
docker compose -f docker-compose.yml -f docker-compose.app.yml ps
docker compose -f docker-compose.yml -f docker-compose.app.yml logs -f api
```

On start the API applies database migrations and loads the curriculum (set `SEED_ON_START=false` to skip the seed). The API listens on `127.0.0.1:4000` and the web app on `127.0.0.1:3100` – reachable only from the server itself until you add the reverse proxy.

The API container mounts the host's Docker socket (`/var/run/docker.sock`) to create lab containers. Treat the API container as highly privileged and keep it updated.

## 7. HTTPS with a reverse proxy

Use two hostnames – the web app and the API – on the same parent domain. [Caddy](https://caddyserver.com/docs/install) obtains and renews certificates automatically and proxies WebSockets (the lab terminal) without extra settings. `/etc/caddy/Caddyfile`:

```caddyfile
learn.example.com {
	reverse_proxy 127.0.0.1:3100
}

api.learn.example.com {
	reverse_proxy 127.0.0.1:4000
}
```

`sudo systemctl reload caddy`, then open https://learn.example.com and register – **the first account becomes the administrator**. Check **Settings → Administration**: provider health should be green and no deployment warning shown.

Using nginx instead? Forward the `Upgrade`/`Connection` headers for WebSockets and raise `proxy_read_timeout` (e.g. `3600s`) so terminal sessions aren't cut off.

## 8. Operations

**Backups** – everything (users, progress, notes) lives in PostgreSQL:

```bash
docker compose exec -T postgres pg_dump -U dockerlab -Fc dockerlab > opsforge-$(date +%F).dump
# restore into an empty database:
docker compose exec -T postgres pg_restore -U dockerlab -d dockerlab --clean < opsforge-YYYY-MM-DD.dump
```

Schedule the dump (cron) and copy it off the server. Lab environments are disposable and are not backed up.

**Upgrades:**

```bash
git pull                     # or merge upstream into your fork
docker compose -f docker-compose.yml -f docker-compose.app.yml up -d --build
docker build -t dockerlab/lab-docker:latest infra/lab-images/docker     # when infra/lab-images changed
```

Back up before upgrading. Migrations run automatically when the API starts.

**Never** run `docker compose down -v`, `docker volume prune` or `docker system prune --volumes` on the server: they delete the database volume.

**Monitoring:** `GET /api/health` (database and lab providers) for uptime checks; the API writes JSON logs to stdout/stderr (`docker compose logs api`).

## Production checklist

- [ ] Linux host, `LAB_RUNTIME=sysbox-runc`, verified with `docker inspect` (step 3)
- [ ] Strong unique `JWT_SECRET`; `COOKIE_SECURE=true`; HTTPS on both hostnames
- [ ] Postgres and Redis not exposed publicly (the compose files bind them to `127.0.0.1`); change the default database password if other users share the host
- [ ] `LAB_MAX_SESSIONS_TOTAL` and lab memory limits fit the server
- [ ] Daily database backups, copied off the server, restore tested
- [ ] No deployment warnings under Settings → Administration
- [ ] Your own name and logo if the instance is public ([TRADEMARKS.md](../TRADEMARKS.md)), privacy policy and terms reviewed, `sourceCodeUrl` points at the code you run
