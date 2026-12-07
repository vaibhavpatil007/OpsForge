# OpsForge – Architecture

OpsForge (formerly DockerLab) is a hands-on DevOps academy, starting with Docker, whose core is a **real, isolated Docker environment per learner session**, a browser terminal into it, and a validation engine that grades the **actual state** of that environment. It is designed to grow into a multi-technology DevOps academy without a rewrite: every learning object belongs to a `TechnologyDomain`, and every domain's labs run on a pluggable `ExecutionProvider`.

## 1. System overview

```
                 ┌──────────────────────────── Browser ───────────────────────────┐
                 │ Next.js app (React, Tailwind, xterm.js, Monaco, React Flow)    │
                 └───────────────┬───────────────────────────────┬────────────────┘
                        HTTPS REST (cookie auth)          WSS /ws/terminal
                                 │                               │
┌────────────────────────────────▼───────────────────────────────▼─────────────────┐
│ API service (Node.js, Express, ws)                                               │
│  auth · catalog (learning mgmt) · progress · lab sessions · terminal gateway     │
│  validation engine · scenario engine · reaper (lifecycle jobs) · admin           │
│                    │                                    │                        │
│                    │ Prisma                             │ ExecutionProvider API  │
└────────────────────┼────────────────────────────────────┼────────────────────────┘
                     ▼                                    ▼
             PostgreSQL (+ Redis)        ┌───────── Lab workers ──────────────────┐
                                         │ docker provider (implemented):         │
                                         │   one disposable DinD environment per  │
                                         │   session, private Docker Engine,      │
                                         │   cgroup limits, isolated network      │
                                         │ kubernetes/terraform/… (future)        │
                                         └────────────────────────────────────────┘
```

**Rule:** learner commands never execute on the API host. The API only issues `exec`/TTY calls *into* the learner's own environment through the provider.

## 2. Logical services → code

The spec's logical services are implemented as modules of one deployable API (a modular monolith). Each module has a narrow interface, so they can be split into separate services later without changing the contract.

| Logical service | Code | Notes |
|---|---|---|
| Frontend application | `apps/web` | Next.js App Router, client-rendered app shell |
| Authentication service | `apps/api/src/auth` | bcrypt hashes, JWT in httpOnly SameSite cookie, rate-limited |
| Learning management | `apps/api/src/catalog` | domains, paths, modules, lessons, labs, scenarios, projects, commands, search |
| Lab management | `apps/api/src/labs/sessions.ts`, `routes.ts` | session state machine, quotas, ownership checks |
| Lab provisioning | `apps/api/src/providers/*` | `ExecutionProvider` interface + Docker provider + Kubernetes provider (k3s cluster per session, ADR 0008) |
| Terminal gateway | `apps/api/src/terminal/gateway.ts` | WebSocket ⇄ TTY exec, origin check, per-session tab limit |
| Validation engine | `labs/sessions.ts#validateSession` + `providers/{docker,kubernetes}/validators.ts` | 47 Docker + 27 Kubernetes declarative state checks |
| Scenario engine | `environment.setup` in curriculum + scenario routes | broken-state setup, gated solutions |
| Progress tracking | `apps/api/src/progress` | progress, skills, streaks, achievements, competency, certificates |
| Database | `packages/db` | Prisma schema + seed |
| Redis / job queue | `labs/reaper.ts` (in-process today) | move to BullMQ on Redis when running >1 API replica |
| Monitoring & logging | structured JSON logs (`lib/logger.ts`), `/api/health` | Prometheus/Grafana wiring is Phase 6 |

## 3. Curriculum as code

`packages/curriculum` holds all learning content as typed TypeScript (reviewable in PRs, validated by `npm run lint:content -w @dockerlab/curriculum`). The seed upserts it into Postgres by slug, so re-seeding updates content without touching user progress.

- 9 modules (Levels 1–9) · 26 concept lessons · 64 module labs · 19 scenarios · 8 projects · 1 sandbox
- 62 command reference entries · 5 competency levels · 19 achievements

A lab is: objective, concept, instructions, optional `environment` (starter `files` + `setup` script run inside the lab before the learner connects), tasks, and per-task **validation rules**.

## 4. Data model (summary)

All learning entities hang off `TechnologyDomain` (see `packages/db/prisma/schema.prisma`).

```
TechnologyDomain ─┬─ LearningPath ── LearningModule ─┬─ Lesson
                  │                                   └─ LabTemplate ─┬─ LabTask ── ValidationRule
                  ├─ LabTemplate (kind: LAB | SCENARIO | PROJECT | ASSESSMENT)
                  │                 ├─ Scenario (1:1)   ├─ Project (1:1)   └─ LabSkill ── Skill
                  ├─ Assessment (competency requirements JSON) ── Certificate
                  ├─ CommandReference ── CommandBookmark
                  └─ Achievement ── UserAchievement

User ─┬─ LabSession ── LabEnvironment (provider handle)      ValidationRun (per validation)
      ├─ UserProgress (per lab)  LessonProgress  UserSkill  UserActivity (per day)
      └─ UserNote  ProjectSubmission  Certificate  UserProfile
```

Scenarios, projects and practical assessments are `LabTemplate`s with a `kind`, so they share one execution and validation pipeline. Tasks double as scenario objectives.

## 5. API structure

All routes are under `/api`, JSON only, cookie-authenticated.

| Area | Endpoints |
|---|---|
| Auth | `POST /auth/register` · `POST /auth/login` · `POST /auth/logout` · `GET/PATCH /auth/me` · `POST /auth/change-password` |
| Catalog | `GET /catalog/domains` · `GET /catalog/paths/:slug` · `GET /catalog/lessons/:slug` · `POST /catalog/lessons/:slug/complete` · `GET /catalog/labs?kind&stage` · `GET /catalog/labs/:slug` · `POST /catalog/labs/:slug/hint` · `POST /catalog/labs/:slug/solution` · `GET /catalog/commands` · `POST/DELETE /catalog/commands/:slug/bookmark` · `GET /catalog/search?q` |
| Sessions | `POST /sessions` · `GET /sessions/active` · `GET /sessions/history` · `GET /sessions/:id` · `POST /sessions/:id/{stop,resume,reset,end,validate}` · `GET /sessions/:id/validations` · `GET /sessions/:id/stats` · `GET /sessions/:id/resources` · `GET /sessions/:id/resources/:kind?id=` · `POST /sessions/:id/actions` · `GET/PUT /sessions/:id/files` |
| Progress | `GET /progress/dashboard` · `GET /progress/assessments` · `POST /progress/assessments/:slug/claim` · `GET /progress/achievements` · `GET /progress/certificates` |
| Notes | `GET/POST /notes` · `PATCH/DELETE /notes/:id` |
| Admin | `GET /admin/status` · `GET /admin/domains` · `PATCH /admin/domains/:slug` |
| WebSocket | `GET /ws/terminal?session=&cols=&rows=` |

## 6. Lab execution lifecycle

```
            POST /sessions                 provider.provision()
 (none) ─────────────────▶ PROVISIONING ─────────────────────────▶ RUNNING ◀──────┐
                               │  failure                            │  │  │       │ resume
                               ▼                                     │  │  │ stop  │ (provider.start)
                             FAILED ◀────────────────────────────────┘  │  └─────▶ STOPPED
                               │ reset                       reset      │            │
                               └──────────▶ PROVISIONING ◀───────────────┘            │
                                                                                      │
   end / replace ─▶ DESTROYED        expiresAt passed (reaper) ─▶ EXPIRED ◀───────────┘
```

Provisioning (Docker provider):
1. Create container from `LAB_IMAGE` on the `dockerlab-labs` network (inter-container traffic disabled), with CPU / memory / PID limits, `--init`, labels linking it to the session.
2. Start it; the image's supervisor starts a **private `dockerd`**.
3. Poll `docker info` inside the environment until the engine answers.
4. Write starter files to `/root/lab`, run the lab's `setup` script (`set -e`), e.g. build a broken scenario.
5. Mark `RUNNING`; the browser opens terminals via the gateway.

Lifecycle enforcement (`labs/reaper.ts`, every 60 s): expire sessions past `expiresAt` (destroy), stop idle sessions after `LAB_IDLE_MINUTES`, delete orphaned environments, and on startup mark interrupted provisions as failed.

## 7. Validation engine

Validation never looks at what was typed. `validateSession` loads the lab's rules and calls `provider.validate()`, which for Docker runs `docker inspect`, `docker ps`, `curl`, file reads, etc. **inside the environment** and evaluates 47 rule types (container state/config/security, networks, DNS from container to container, HTTP from the lab or from another container, images and their size/user/labels, volumes and their content, Compose services, Swarm services/secrets, registry tags, files, and author-defined shell checks). Each failed check returns what was **observed** plus an author hint. Scores are weight-based; progress, skills, project submissions and achievements update only from validation results.

## 8. Security boundaries

See [SECURITY.md](SECURITY.md). In short: browser ↔ API is authenticated (httpOnly cookie, CORS-restricted, JSON-only mutations, WebSocket origin check); every session/resource access is ownership-checked server-side; learner code runs only inside per-session environments; the host Docker socket is used only by the API's provider and is never mounted into environments.

## 9. Frontend information architecture

```
/login /register
/overview            dashboard: progress, level, roadmap, proficiency, activity, recommendation
/academy             Technology Academy (Docker available, others "Coming soon")
/paths, /paths/:slug learning path roadmap by stage/level → lessons + labs
/lessons/:slug       concept page (+ notes, linked labs)
/labs, /labs/:slug   lab list · lab workspace
/scenarios[/:slug]   scenario list · workspace (broken environment)
/projects[/:slug]    project list · workspace (starter code)
/playground          network graph, container board, image layers, volume graph (live)
/reference           command reference (copy, bookmark, paste into active lab)
/assessments         competency levels and certificate claims
/achievements        milestones and certificates
/docs                platform documentation
/settings            profile, theme, password, lab history, admin (domains, provider health)
```

Lab workspace: split screen. Left: objective, scenario context/problem, project requirements/architecture, concept, instructions, tasks with completion criteria and on-demand hints, notes. Right: Terminal (multi-tab xterm.js) · Editor (Monaco) · Containers · Images · Networks · Volumes · Logs · Validation for Docker labs, or Cluster · Services · Config & storage · Events · Logs for Kubernetes labs (chosen by the lab's domain), with a live status bar (state, CPU, memory, storage, terminal connection, elapsed and remaining time).

## 10. Adding a technology domain

1. Content: add `packages/curriculum/src/<domain>/…` exporting the same shape as `dockerDomainContent` / `kubernetesDomainContent`, add it to `domainContents` and its rule types to `RULE_TYPES_BY_PROVIDER`. The seed and the content check iterate over `domainContents`.
2. Execution: implement `ExecutionProvider` (`apps/api/src/providers/types.ts`) – provision/start/stop/reset/status/stats/openTerminal/exec/read/write/validate/inspectResources/destroy/listManaged/healthCheck – plus that technology's rule validators. Register it in `providers/registry.ts`.
3. UI: generic pages work unchanged (track filters appear automatically); add domain-specific workspace panels and a playground keyed by the lab's domain / session `providerKey` – see `components/lab/K8sPanels.tsx` and `/playground/kubernetes`.
4. Set the domain to `AVAILABLE` in `domains.ts`; seeding promotes it from COMING_SOON (never overriding an admin's DISABLED). Sessions are refused while no provider is registered for it.

## 11. Production deployment path (Phase 6)

- Replace `docker-local` with a **remote worker provider**: a pool of Linux VMs (or Firecracker microVMs) each running a small agent that implements the provider API over mTLS; the API never touches a Docker socket. Labs with `tier: "vm"` (multi-node swarm, daemon config) get a dedicated VM.
- Alternatively run lab containers with **sysbox** (`LAB_RUNTIME=sysbox-runc`) on dedicated worker hosts – unprivileged DinD with user-namespace isolation.
- Egress control for lab networks (allow registries / package mirrors only), a pull-through registry cache (`DOCKERLAB_REGISTRY_MIRROR`).
- Move the reaper to BullMQ on Redis; terminal gateway behind sticky WebSocket load balancing.
- Prometheus metrics (session counts, provisioning latency, validation results), Grafana dashboards, log shipping.

## 12. Interview preparation, research and assistant (added)

| Module | Code | Notes |
|---|---|---|
| Interview service | `apps/api/src/interview` | questions, attempts, weekly view, simulation sessions, progress/weak areas |
| Evaluation | `interview/evaluate.ts` | exact for choice questions; AI vs reference+rubric, or labelled keyword rubric |
| Research pipeline | `apps/api/src/research` | weekly in-process scheduler; GitHub Releases + RSS; drafts → review queue |
| Content admin | `apps/api/src/admin/content.ts` | editorial workflow, release gates, research inbox |
| Assistant | `apps/api/src/assistant` | opt-in context, read-only, rate-limited |
| AI provider | `apps/api/src/ai` | Anthropic Messages API via fetch; `null` when unconfigured |
| Public facts | `apps/api/src/public` | unauthenticated, cached counts/availability for the landing page |

New endpoints: `GET /api/public/overview`; `/api/interview/{meta,questions,questions/:slug,questions/:slug/attempt,weekly,progress,sessions,sessions/:id,sessions/:id/answer,sessions/:id/abandon}`; `/api/assistant/{status,chat}`; `/api/admin/content/{questions,questions/:id,questions/:id/transition,research/items,research/sources,research/runs,research/run}`.

New tables: `InterviewQuestion`, `InterviewAttempt`, `InterviewSession`, `ResearchSource`, `ResearchItem`, `ResearchRun`. Decisions: ADR 0006 and 0007.
