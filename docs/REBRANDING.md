# Rebrand OpsForge for your own site

You can run OpsForge under your own name and logo – for a company academy, a university course or your own learning site. Everything visible to users comes from **one config file** and **a few image files**, so you can keep pulling updates from the upstream project without merge conflicts.

Please read the short [name and logo policy](../TRADEMARKS.md) first: public instances and modified versions should use their own name.

## 1. Edit `brand.config.json`

The file sits in the repository root:

```json
{
  "name": "AcmeLabs",
  "wordmarkAccent": "Labs",
  "tagline": "Learn infrastructure by building it.",
  "headline": "Real DevOps practice for every engineer.",
  "description": "Acme's hands-on DevOps academy: real lab environments, challenges and projects.",
  "logo": {
    "mark": "/brand/acme-mark.svg",
    "ogImage": "/brand/acme-og.png"
  },
  "colors": {
    "brand": "#7c3aed",
    "accentDark": "#a78bfa",
    "accentLight": "#6d28d9"
  },
  "operator": {
    "name": "Acme Corp",
    "contactEmail": "academy@acme.example",
    "url": "https://acme.example"
  },
  "sourceCodeUrl": "https://github.com/acme/acmelabs"
}
```

| Field | Used for |
|---|---|
| `name` | Page titles, logo text, emails in the UI, the AI assistant's introduction, Django admin and API docs |
| `wordmarkAccent` | The part at the **end** of `name` shown in the accent colour in the logo (`""` for none) |
| `tagline`, `headline`, `description` | Landing page, search engine and social media previews |
| `logo.mark` | Square logo icon next to the name. A path under `apps/web/public` (e.g. `/brand/acme-mark.svg`). `null` = built-in OpsForge mark |
| `logo.ogImage` | Social preview image, 1200 × 630 px |
| `colors.brand` | Logo/brand colour (hex). `null` = default |
| `colors.accentDark` / `accentLight` | Buttons, links and highlights in dark / light theme (hex). Pick colours with enough contrast against white text |
| `operator` | Copyright line, About page contact, privacy page |
| `sourceCodeUrl` | "Source code" link in the footer and sidebar – **must point to the source of the version you run** (AGPL, see below) |

Missing fields fall back to the OpsForge defaults. To keep the file outside the repository (for example in a deployment), set `BRAND_CONFIG=/path/to/brand.config.json` for the web build, the API and the Django API.

## 2. Replace the images

| File | What it is |
|---|---|
| `apps/web/public/brand/<your-mark>.svg` | The logo icon you reference in `logo.mark` (square, SVG or PNG, looks good at 24 px) |
| `apps/web/public/brand/<your-og>.png` | Social preview image referenced in `logo.ogImage` |
| `apps/web/src/app/icon.svg` | Browser tab icon (favicon) – replace with your mark |

Remove or keep the `opsforge-*` files; they are not shown once your config points elsewhere.

## 3. Review the legal pages

`apps/web/src/app/(public)/privacy/page.tsx` and `terms/page.tsx` are **templates**. As the operator you must publish a privacy policy and terms that fit your organisation and jurisdiction. The About page (`about/page.tsx`) uses your name and contact automatically; adjust the text if you like.

## 4. Rebuild and restart

```bash
npm run dev                       # development: restart it so the new config is picked up
# or, with Docker:
docker compose -f docker-compose.yml -f docker-compose.app.yml up -d --build
```

The web app reads the brand at **build time**, so rebuild it after every change to `brand.config.json`.

## What stays the same (on purpose)

Internal identifiers that users don't see as branding keep their names: the lab images (`dockerlab/lab-docker`, `dockerlab/lab-k8s`), the k3d cluster and node names inside labs (`k3d-opsforge-*`, `opsforge-cluster`), package and database names. Renaming them gains nothing and would make every upstream update conflict.

## Licence obligations (AGPL-3.0)

- If you **modify** OpsForge and let people use it over a network, you must offer them the **complete source code of your version**. Publish your fork (for example on GitHub) and set `sourceCodeUrl` to it – the site links to it automatically.
- Keep the `LICENSE` and `NOTICE` files, and the copyright notices in the source.
- When `name` is not "OpsForge", the site shows a small **"Powered by OpsForge"** credit – please keep it.

Running an **unmodified** copy (only `brand.config.json` and images changed) is still easiest to comply with: point `sourceCodeUrl` at the upstream repository or your fork.

## Staying up to date

```bash
git remote add upstream https://github.com/vaibhavpatil007/OpsForge.git
git fetch upstream
git merge upstream/main          # your brand changes live in separate files, so merges stay clean
npm install && npm run db:migrate && npm run db:seed
```
