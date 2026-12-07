# OpsForge – Delivery status and roadmap

Status of this codebase against the product brief. "Built" means implemented in this repository; it has not yet been exercised against a running stack, so expect a round of fixes on first run.

## Phase 1 – Foundation ✅ built
- Monorepo, technology-independent schema (domains, paths, modules, lessons, labs, tasks, rules, scenarios, projects, assessments, skills, achievements, sessions, environments, progress, notes, commands)
- Authentication (register/login/logout, profile, password change, first user = admin)
- Dashboard with progress, level, roadmap, proficiency, streak, activity, recommendation, achievements
- Learning paths, lessons, Technology Academy with reserved domains

## Phase 2 – Real Docker labs ✅ built (local adapter)
- `ExecutionProvider` interface; Docker provider creating per-session Docker-in-Docker environments
- Terminal gateway (WebSocket ⇄ TTY), multi-tab xterm.js terminal with copy/paste, resize, reconnect
- Lifecycle: launch, provision, stop, resume, reset, end, expiry, idle stop, orphan cleanup
- Live resource stats; container/image/network/volume/log panels; Monaco editor on lab files

## Phase 3 – Core learning ✅ built
- Levels 1–6 (fundamentals, images, containers, networking, volumes, Compose) with labs
- Validation engine with 47 state-based rule types; hints; validation history

## Phase 4 – Advanced training ✅ built
- Level 7 (BuildKit/Buildx, secrets, hardening, scanning, logging, daemon config), Level 8 (Swarm), Level 9 (production, CI/CD, reverse proxy, monitoring, Docker → Kubernetes)

## Phase 5 – Projects and assessment ✅ built
- 6 scenarios with broken starting environments and gated solutions
- 8 progressive projects with starter code and automated evaluation
- 5 competency levels with practical requirements; certificate issuance

## Phase 5b – Interview preparation, content pipeline, assistant, brand ✅ built
- OpsForge brand system, public landing page, About/Privacy/Terms templates, SEO + social metadata, new route structure
- Weekly Interview Challenges + Interview Preparation (30 original Docker questions, 10 formats, simulation, evaluation, weak areas)
- Research pipeline (official sources only), duplicate detection, admin review dashboard with release gates
- Optional AI assistant and AI answer evaluation with opt-in context and rubric fallback
- Unit tests (vitest) for evaluation, feed parsing, duplicate detection, ISO weeks, Docker helpers; ADRs in docs/adr

## Phase 7 – Kubernetes ✅ built (local adapter)
- Kubernetes execution provider (ADR 0008): one private k3s cluster per session, created with k3d inside the session's isolated engine; profiles single, multi (3 nodes), ingress (Traefik), etcd (embedded etcd).
- 27 kubectl/helm-based validation rules, including in-cluster HTTP and NetworkPolicy probes; cluster inspection, `describe`/YAML (secrets redacted), pod logs, and explicit actions (scale, restart, undo, delete pod, cordon/uncordon, drain).
- Curriculum: 9 levels / 25 lessons / 39 labs, 11 scenarios, 4 projects (incl. Docker → Kubernetes), sandbox, 41 commands, 5 assessments, 11 achievements, 20 interview questions.
- Workspace cluster panels and the Cluster Playground; track filters across labs, challenges, projects, reference and interview prep; per-track dashboard progress.
- Not yet: VM-tier profiles (kubeadm upgrades, HA control planes, etcd restore), which need disposable VMs rather than nested containers.

## Phase 6 – Production readiness ⏳ not started
- Remote VM/microVM worker provider (mTLS agent) or sysbox worker pool; egress filtering; registry cache
- Reaper and provisioning queue on BullMQ/Redis; horizontal API scaling with sticky WebSockets
- Prometheus metrics + Grafana dashboards; log shipping; audit log
- Automated tests: unit tests for validators and progress rules; integration tests that provision a real lab and run each lab's reference solution through validation (to prove every lab is solvable)
- Container images and CI/CD for the platform itself (a typecheck/content-lint workflow is included in `.github/workflows/ci.yml`)

## Future technology domains (reserved, not developed)
CI/CD · Terraform · Ansible · Linux Administration · Cloud Computing · Monitoring & Observability · DevSecOps. Each needs its curriculum package and execution provider; see "Adding a technology domain" in ARCHITECTURE.md. With Docker and Kubernetes both live, a cross-technology "Docker → Kubernetes Engineer" roadmap is the next content candidate.
