# OpsForge
Hands-on DevOps academy with real Docker and Kubernetes labs in the browser: private environments, a live terminal, checks that grade what you actually built, troubleshooting challenges, projects and interview prep.

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](LICENSE)
[![CI](https://github.com/vaibhavpatil007/OpsForge/actions/workflows/ci.yml/badge.svg)](https://github.com/vaibhavpatil007/OpsForge/actions/workflows/ci.yml)

**Free and open source** – run it on your laptop, host it for your class or company, and [rebrand it](docs/REBRANDING.md) with your own name and logo.

<p><img src="apps/web/public/brand/opsforge-logo-dark.svg" alt="OpsForge" height="36"></p>

**Build Skills. Break Things. Master Engineering.**

Learn Docker and Kubernetes from zero to production by doing it on **real infrastructure**. Every Docker lab gives the learner a private Linux environment with its own Docker daemon; every Kubernetes lab adds a **private k3s cluster** inside it (one or three nodes). A browser terminal connects to it, and a validation engine grades the **actual state** of the environment – never the commands typed.

- **Docker**: 9 levels · 26 lessons · 67 labs · 23 incident challenges (incl. a multi-fault gauntlet) · 8 projects · sandbox
- **Kubernetes**: 9 levels · 25 lessons · 42 labs · 14 incident challenges (incl. "launch day") · 4 projects (incl. Docker → Kubernetes) · sandbox · 28 interview questions
- Kubernetes workspace: live Cluster / Services / Config & storage / Events / Logs panels, `kubectl describe`/YAML for any object, and a **Cluster Playground** topology (nodes → Pods ← Services ← Ingress)
- Multi-tab xterm.js terminal, Monaco editor for Dockerfiles/Compose, live container / image / network / volume panels
- Visual playgrounds (network topology, container lifecycle, image layers, volume relationships) built from live `docker inspect` data
- 47 Docker and 27 Kubernetes state-based validation rule types (including real HTTP and NetworkPolicy probes from inside the cluster), hints, gated scenario solutions, competency levels and certificates per technology
- **Weekly Interview Challenges** and **Interview Preparation**: original, source-referenced Docker and Kubernetes question banks in 10 formats, interview simulation, AI or rubric evaluation, weak-area tracking linked to labs
- **Content pipeline**: weekly research from official sources (GitHub Releases, RSS), duplicate detection, admin review dashboard – nothing publishes without human approval
- **AI learning assistant** (optional): explains errors, reviews Dockerfiles/YAML, suggests practice; uses lab context only when the learner opts in; never runs commands
- Public landing page, OpsForge brand system (`apps/web/public/brand`), SEO and social metadata
- Technology Academy architecture: Docker and Kubernetes are available; CI/CD, Terraform, Ansible, Linux, Cloud, Observability and DevSecOps are reserved and clearly marked "Coming soon"

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/SECURITY.md](docs/SECURITY.md), [docs/ROADMAP.md](docs/ROADMAP.md) and the [architecture decision records](docs/adr/README.md).

## Repository layout

```
apps/
  api/          Node.js API: auth, catalog, progress, lab sessions, terminal gateway, validation, providers
  web/          Next.js 14 frontend
  django-api/   Optional Django REST API on the same database (Swagger docs, Django admin)
packages/
  db/           Prisma schema, client and seed
  curriculum/   Curriculum-as-code: domains, Docker and Kubernetes levels, scenarios, projects, interview banks
infra/
  lab-images/docker/       The Docker lab runtime image (Docker-in-Docker + tools)
  lab-images/kubernetes/   The Kubernetes lab image (adds kubectl, helm, k3d and preloaded k3s images)
docker-compose.yml         PostgreSQL + Redis for local development
docker-compose.app.yml     API + web in containers (with Dockerfile) – docs/DEPLOYMENT.md
brand.config.json          Name, logo, colours and links of this instance – docs/REBRANDING.md
scripts/                   lab-test harness and reference lab solutions
```

## Installation

### 1. Prerequisites

| Tool | Version | Notes |
|---|---|---|
| [Git](https://git-scm.com/downloads) | any recent | |
| [Node.js](https://nodejs.org/) | **20.11 or newer** (with npm) | `node -v` to check |
| [Docker Desktop](https://www.docker.com/products/docker-desktop/) (Windows/macOS) or Docker Engine + Compose plugin (Linux) | recent | Must be **running**. On Windows use the **WSL 2** backend. |
| [Python](https://www.python.org/downloads/) | 3.11+ | Only for the optional Django API |

Resources: give Docker at least **4 GB RAM** for Docker labs and **6–8 GB** if you also run Kubernetes labs (Docker Desktop → Settings → Resources). The images need about 3 GB of disk.

Check that everything is in place:

```bash
git --version
node -v          # v20.11.0 or newer
npm -v
docker version   # must show both a Client and a Server section
docker compose version
```

> **Windows:** if `docker version` has no *Server* section, start Docker Desktop and wait until it says "Engine running". If it never starts, run `wsl --status` and make sure WSL 2 is installed (`wsl --install`).

### 2. Get the code

```bash
git clone https://github.com/vaibhavpatil007/OpsForge.git
cd OpsForge
```

### 3. Configure the environment

```powershell
# Windows PowerShell
Copy-Item .env.example .env
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

```bash
# macOS / Linux
cp .env.example .env
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Open `.env` and set `JWT_SECRET` to the random string you just generated. **Never keep the example value** – anyone who knows it can forge logins. The other defaults work for local development (see [Configuration](#configuration)).

### 4. Install dependencies

```bash
npm install
```

### 5. Start the database and build the lab images

One command does everything (Postgres + Redis, Docker lab image, Prisma client, migrations, seed):

```bash
npm run setup
```

Kubernetes labs need a second image (about 1.5 GB download, once):

```bash
npm run lab:image:k8s
```

<details>
<summary>The same steps one by one</summary>

```bash
npm run infra:up        # docker compose up -d postgres redis
docker compose ps       # postgres must be "healthy", redis "running"
npm run lab:image       # builds dockerlab/lab-docker:latest
npm run lab:image:k8s   # builds dockerlab/lab-k8s:latest (Kubernetes labs)
npm run db:generate     # Prisma client
npm run db:migrate      # creates/updates the database schema
npm run db:seed         # loads the curriculum (safe to re-run)
```
</details>

### 6. Run OpsForge

```bash
npm run dev       # API on http://localhost:4000, web app on http://localhost:3100
```

Open **http://localhost:3100** and register. **The first account becomes the administrator** (it can enable/disable technology domains and see provider health under Settings).

Check that the API sees the database and the lab images: http://localhost:4000/api/health should return `"ok": true` with both the `docker` and `kubernetes` providers `ok`.

### 7. Optional: the Python (Django) API

A Django REST API with Swagger docs and a Django admin, on the same database. Requires Python 3.11+ and steps 3–5 done.

```powershell
# Windows PowerShell
cd apps\django-api
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python manage.py bootstrap      # creates the "django" schema (safe to re-run)
.venv\Scripts\python manage.py test core
.venv\Scripts\python manage.py runserver 8000
```

```bash
# macOS / Linux
cd apps/django-api
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python manage.py bootstrap
.venv/bin/python manage.py test core
.venv/bin/python manage.py runserver 8000
```

Then open http://localhost:8000/api/docs/ (Swagger) or http://localhost:8000/admin/ (sign in with an OpsForge ADMIN account). Details: [apps/django-api/README.md](apps/django-api/README.md).

> Don't run `makemigrations` for the `core` app: its models are unmanaged and the tables belong to Prisma.

### 8. Stopping and starting again

```bash
# stop: Ctrl+C in the terminal running npm run dev, then
npm run infra:down        # stops Postgres and Redis – your data stays in the Docker volume

# start again later
npm run infra:up
npm run dev
```

After pulling new changes, run `npm install`, `npm run db:migrate` and `npm run db:seed` again.

> ⚠️ `docker compose down -v`, `docker volume prune` or `docker system prune -a --volumes` **delete the database volume** with all users and progress.

### Alternative: run everything in Docker

No Node.js on the machine? With only Docker installed, after step 3 (`.env` with a `JWT_SECRET`) and building the lab images (`docker build -t dockerlab/lab-docker:latest infra/lab-images/docker`):

```bash
docker compose -f docker-compose.yml -f docker-compose.app.yml up -d --build
```

This builds and starts the API and web app in containers next to Postgres and Redis (http://localhost:3100). Details, HTTPS and public hosting: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

### Troubleshooting

| Symptom | Fix |
|---|---|
| `docker version` shows no Server / *cannot find the file specified* | Docker Desktop isn't running – start it and wait for "Engine running". |
| postgres keeps restarting | `docker compose logs postgres --tail 40`; port 55432 may be taken by another Postgres. |
| `/api/health` says the lab image is missing | Run `npm run lab:image` (and `npm run lab:image:k8s` for Kubernetes labs). |
| A lab hangs at "pulling images" | Labs pull from Docker Hub on first use – check internet access, or set `DOCKERLAB_REGISTRY_MIRROR`. |
| Port 3100, 4000 or 8000 already in use | Stop the other process, or change `API_PORT` / the `dev` script port. |
| Kubernetes lab fails to create its cluster | Give Docker Desktop more memory (6–8 GB) and run one Kubernetes lab at a time. |

## How the local lab environment works (and its limits)

`LAB_PROVIDER=docker-local` is a **local development adapter**: the API talks to your Docker Engine and creates one disposable container per lab session from `dockerlab/lab-docker`. Each such container runs its own `dockerd`; the learner's terminal is a `bash` inside it, and everything they do – `docker run`, `build`, `network create`, `compose up`, `swarm init` – happens against that private engine. Your host engine's socket is never mounted into a lab.

Docker-in-Docker on the default runtime needs `--privileged`, which is fine for local development but **not** for untrusted users. For shared deployments use the sysbox runtime or per-session VMs – see [docs/SECURITY.md](docs/SECURITY.md).

Things to know:
- Labs pull images (nginx, alpine, redis, postgres, mysql, node, golang…) from Docker Hub inside the lab, so the first run of a lab needs internet access and can take a minute. Set `DOCKERLAB_REGISTRY_MIRROR` to a pull-through cache to speed this up and avoid Docker Hub rate limits.
- Some labs install npm packages or download vulnerability databases (Trivy) inside the lab, which also needs internet access.
- The Monaco editor loads its assets from a CDN in the browser.
- Project 8 (multi-node Swarm) runs three nested Docker engines inside one lab and needs more memory; raise `LAB_MEMORY_MB` to 4096 for it.

### Kubernetes labs

`npm run lab:image:k8s` builds `dockerlab/lab-k8s` on top of the Docker lab image and adds `kubectl`, `helm` and `k3d`. When a Kubernetes lab starts, the provider creates the lab container exactly like a Docker lab and then runs `opsforge-cluster create` inside it: k3d starts k3s node containers **in the lab's private engine** (1 server node, or 1 server + 2 agents for scheduling/maintenance labs; Traefik on `localhost:8080` for ingress labs; embedded etcd for the backup lab). The build script saves the k3s node image and the few workload images labs use (`nginx:1.27/1.28-alpine`, `busybox:1.37`, `redis:7.4-alpine`) into the image, so clusters start in about a minute without pulling from Docker Hub.

- Memory: `K8S_LAB_MEMORY_MB` (default 4096) per Kubernetes lab. Give Docker Desktop at least 6 GB if you run the API, database and a three-node lab together.
- Versions are pinned in `infra/lab-images/kubernetes/build.mjs` (k3s v1.35.11, kubectl v1.35.11, k3d v5.8.3, Helm v4.2.0) and can be overridden with `K3S_TAG`, `KUBECTL_VERSION`, `K3D_VERSION`, `HELM_VERSION`.
- `K8S_LABS_ENABLED=false` turns the Kubernetes provider off (labs then report that no provider is configured).
- The *From Dockerfile to production Deployment* project builds an image from `nginx:1.27-alpine` inside the lab, which needs internet access.

## Useful scripts

| Command | Purpose |
|---|---|
| `npm run dev` | API + web with hot reload |
| `npm run db:seed` | Re-load curriculum after editing `packages/curriculum` |
| `npm run lab:image:k8s` | Build the Kubernetes lab image (`-- --refresh` re-downloads preloaded images) |
| `npm run lint:content -w @dockerlab/curriculum` | Static checks: unique slugs, known rule types, valid cross references |
| `npm run lab:test -- <slug>` | Run a lab end to end against its reference solution (`scripts/lab-solutions`) |
| `npm run typecheck` | TypeScript checks for all workspaces |
| `npm run db:studio` | Browse the database |

## Configuration

All configuration is in the root `.env` (see `.env.example` for every option): session length, idle timeout, per-user and global session limits, CPU/memory/PID limits per environment, lab image, runtime, registry mirror.

## Authoring content

Content lives in `packages/curriculum/src/docker/*.ts` and `packages/curriculum/src/kubernetes/*.ts`. A lab is an objective, concept, instructions, optional starter `files` and `setup` script, and tasks whose `rules` are checked against live state (see `DOCKER_RULE_TYPES` / `K8S_RULE_TYPES` in `packages/curriculum/src/types.ts` and their implementations in `apps/api/src/providers/docker/validators.ts` and `apps/api/src/providers/kubernetes/validators.ts`). Kubernetes labs also declare `environment.cluster` (profile, ingress, etcd); the content check verifies that node, ingress and etcd references match the profile and that only preloaded images are used. Run `npm run lint:content -w @dockerlab/curriculum`, then `npm run db:seed`.

## Python API (Django)

`apps/django-api` is a Django REST Framework API on the **same database**, with Swagger docs (`/api/docs/`), a browsable API and a Django admin for data management. It shares logins with the web app (same JWT) and leaves lab sessions, the terminal and validation to the Node API. Setup and endpoints: [apps/django-api/README.md](apps/django-api/README.md).

The Node API also accepts `Authorization: Bearer <token>` (in addition to the browser cookie), so tokens from `POST http://localhost:8000/api/auth/token/` work against both APIs.

## Optional: AI features

Set in `.env`, then restart the API:

```
AI_PROVIDER=anthropic
ANTHROPIC_API_KEY=<your key>
AI_MODEL=claude-sonnet-5-5
```

This enables the learning assistant, AI evaluation of open interview answers, and AI drafts in the research job (still reviewed by an admin before publication). Without it, everything else works; open answers are scored by a transparent keyword rubric.

## Tests

```powershell
npm test     # content lint + API unit tests (vitest)
```

## Make it your own

Everything users see – name, logo, colours, tagline, operator contact, source-code link – comes from [`brand.config.json`](brand.config.json) and a few image files. Forks keep their branding in those files, so pulling upstream updates stays conflict-free. Step-by-step guide: **[docs/REBRANDING.md](docs/REBRANDING.md)**. Please read the short [name and logo policy](TRADEMARKS.md): public instances use their own name.

## Deploying publicly

**[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)** covers server sizing, Sysbox (required so learners can't escape their lab onto your server), Docker Compose, HTTPS with Caddy, backups, upgrades and a production checklist. Administrators see warnings under **Settings** when a public instance is missing these safeguards.

## Contributing

New labs, scenarios, fixes and translations are welcome – see **[CONTRIBUTING.md](CONTRIBUTING.md)** and the [Code of Conduct](CODE_OF_CONDUCT.md). Every lab can be tested end to end with `npm run lab:test -- <slug>`. Report security issues privately: [SECURITY.md](SECURITY.md).

## Main routes

| Route | |
|---|---|
| `/` | Public landing page |
| `/login`, `/register` | Authentication |
| `/dashboard` | Learning dashboard |
| `/learning` | Learning paths |
| `/labs`, `/challenges`, `/projects` | Hands-on work |
| `/interview-prep`, `/interview-prep/weekly` | Interview preparation and weekly challenges |
| `/technologies` | Technology Academy |
| `/playground`, `/reference`, `/assistant` | Visual playgrounds, command reference, AI assistant |
| `/admin/content` | Content review (admins) |

## License

OpsForge is free software: you can redistribute it and/or modify it under the terms of the **GNU Affero General Public License v3.0** – see [LICENSE](LICENSE) and [NOTICE](NOTICE).

In short: you may use, study, change and host it, also commercially. If you run a **modified** version for other people over a network, you must make your version's source code available to them (the site's "Source code" link points there – set `sourceCodeUrl` in `brand.config.json`). The OpsForge name and logo are covered by the [name and logo policy](TRADEMARKS.md).

Copyright © 2026 Vaibhav Patil and OpsForge contributors.
