# Changelog

All notable changes to OpsForge are listed here. Versions follow [Semantic Versioning](https://semver.org/); while the major version is 0, minor releases may contain breaking changes – check this file before upgrading.

## [0.1.0] – 2026-12-07

First public release.

### Platform
- Node API (auth, catalog, progress, lab sessions, terminal gateway, validation engine) and Next.js web app.
- Docker labs in private Docker-in-Docker environments; Kubernetes labs on private k3s clusters (1 or 3 nodes).
- Optional Django REST API on the same database with Swagger docs and Django admin.
- Weekly interview challenges, interview preparation with AI or rubric grading, research pipeline with admin review.

### Content
- Docker: 9 levels, 67 labs, 23 incident scenarios, 8 projects.
- Kubernetes: 9 levels, 42 labs, 14 incident scenarios, 4 projects.
- 66 original interview questions across 10 formats, scheduled as weekly challenges.

### Open source
- Licensed under the GNU AGPL v3.0; NOTICE, name and logo policy (TRADEMARKS.md), Contributing guide, Code of Conduct, security policy.
- Rebrand from one file: `brand.config.json` (name, logo, colours, operator, source link) – docs/REBRANDING.md.
- Full-stack Docker setup (`Dockerfile`, `docker-compose.app.yml`) and a production guide (docs/DEPLOYMENT.md).
- Deployment warnings for administrators (privileged labs on a public address, example JWT secret, insecure cookies).
- `npm run lab:test` runs labs end to end against reference solutions.
- CI for content checks, tests, typechecks, Django checks and image builds.

[0.1.0]: https://github.com/vaibhavpatil007/OpsForge/releases/tag/v0.1.0
