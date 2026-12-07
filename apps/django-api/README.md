# OpsForge Python API (Django)

A Django + Django REST Framework API that runs **alongside** the Node API on the
**same PostgreSQL database**. Use it to read and manage OpsForge data from
Python, browse every endpoint in Swagger, and manage content in the Django admin.

| | Node API (`apps/api`, port 4000) | Python API (this, port 8000) |
|---|---|---|
| Used by | the web app | you, scripts, other apps, admins |
| Lab sessions, terminal, validation, Docker/Kubernetes | ✅ | read-only history |
| Catalog, progress, achievements, notes | ✅ | ✅ |
| Interview questions & weekly challenges | ✅ (incl. answering/grading) | ✅ read; answering stays in Node |
| Content review (release gate) | ✅ | ✅ same rules |
| Interactive API docs | – | ✅ `/api/docs/` (Swagger), `/api/redoc/` |
| Admin panel | web `/admin/content` | ✅ Django admin `/admin/` |

## How it shares the database

- OpsForge tables are owned by **Prisma** (`packages/db/prisma/schema.prisma`) and migrated with `npm run db:migrate`. Django maps them with `managed = False` models in `core/models.py` and never creates or alters them.
- Django's own tables (users for the admin, sessions, admin log) live in a separate PostgreSQL schema called **`django`**, so Prisma never sees them.
- When you change `schema.prisma`, update the matching model in `core/models.py`.

## Authentication (shared with the web app)

- Signed in to the web app? The same `dl_token` cookie works here (cookies are shared across ports on `localhost`).
- Scripts and other apps: `POST /api/auth/token` with `{"email": "...", "password": "..."}`, then send `Authorization: Bearer <token>`. The token is the same JWT the Node API issues, so it works on **both** APIs.
- Django admin: sign in with an OpsForge account that has the **ADMIN** role (same email and password as the web app).

## Setup (Windows PowerShell)

Requires Python 3.11+ and the main project already set up (`npm run db:migrate` and `npm run db:seed` done, `.env` in the repository root).

```powershell
cd apps\django-api    # from the repository root
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
python manage.py bootstrap        # creates the "django" schema and Django's tables (safe to re-run)
python manage.py test core        # quick checks, no database needed
python manage.py runserver 8000
```

Then open:
- http://localhost:8000/api/docs/ – Swagger UI (click **Authorize**, paste a token from `/api/auth/token`)
- http://localhost:8000/api/ – browsable API
- http://localhost:8000/admin/ – Django admin

Bash: use `source .venv/bin/activate` instead of `.venv\Scripts\activate`.

### Settings

Read from the root `.env` (`DATABASE_URL`, `JWT_SECRET`, `WEB_ORIGIN`) plus optional:

| Variable | Default | |
|---|---|---|
| `DJANGO_SECRET_KEY` | derived from `JWT_SECRET` | set a real one outside local development |
| `DJANGO_DEBUG` | `true` | |
| `DJANGO_ALLOWED_HOSTS` | `localhost,127.0.0.1` | |
| `DJANGO_DB_SCHEMA` | `django` | schema for Django's own tables |

## Endpoints

| Path | Who | |
|---|---|---|
| `POST /api/auth/token/`, `GET /api/auth/me/` | anyone / signed in | tokens, current account |
| `GET /api/domains/` | anyone | technology tracks |
| `GET /api/paths/`, `/api/paths/{slug}/` | signed in | learning paths with modules, lessons, labs |
| `GET /api/modules/`, `/api/lessons/{slug}/` | signed in | |
| `GET /api/labs/?domain=&kind=&stage=&difficulty=&search=` | signed in | labs, scenarios, projects (no setup scripts, hints or solutions) |
| `GET /api/commands/?domain=&category=&search=` | signed in | command reference |
| `GET /api/me/summary/`, `/api/me/progress/`, `/api/me/achievements/`, `/api/me/sessions/`, `/api/me/interview-attempts/` | signed in | your data |
| `GET/POST/PATCH/DELETE /api/me/notes/` | signed in | your notes |
| `GET /api/interview/questions/`, `/api/interview/weekly/` | signed in | published questions (solutions only after you attempted) |
| `/api/admin/users/`, `/api/admin/sessions/`, `/api/admin/domains/`, `/api/admin/questions/` (+ `POST …/{id}/transition/`), `/api/admin/research/items/`, `/api/admin/research/runs/`, `/api/admin/stats/` | ADMIN | administration |
| `GET /api/health/` | anyone | database check |

Example (PowerShell):

```powershell
$t = (Invoke-RestMethod -Method Post http://localhost:8000/api/auth/token/ -ContentType application/json -Body '{"email":"you@example.com","password":"..."}').token
Invoke-RestMethod http://localhost:8000/api/me/summary/ -Headers @{ Authorization = "Bearer $t" }
```

Python:

```python
import requests
t = requests.post("http://localhost:8000/api/auth/token/", json={"email": "you@example.com", "password": "..."}).json()["token"]
print(requests.get("http://localhost:8000/api/labs/", params={"domain": "kubernetes"}, headers={"Authorization": f"Bearer {t}"}).json())
```

## Admin panel

- **Users**: change roles (at least one admin always remains). Passwords stay with their owners.
- **Technology domains**: switch availability; a track without labs cannot be made available.
- **Interview questions**: edit, then use the actions *Submit for review / Approve / Publish now / Reject / Archive*. Approve and publish run the same release gate as the web admin (sources, “verified against official documentation”, answer key, duplicate check). Editing a released question sends it back to review.
- **Research sources/items**: enable sources, ignore items.
- **Curriculum** (paths, modules, lessons, labs, commands, achievements) is read-only: it is defined in `packages/curriculum`, and `npm run db:seed` would overwrite edits.
- Sessions, progress, validation runs, certificates and attempts are read-only records.
