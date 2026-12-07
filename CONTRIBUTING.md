# Contributing to OpsForge

Thanks for helping! OpsForge improves through new labs, better explanations, bug fixes and honest feedback from learners. This guide covers how to set up, what we expect in a change, and how to add learning content.

By participating you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Ways to help

- **Report a bug** or a confusing lab – open an issue with the lab slug, what you did and what the check reported.
- **Suggest or write a lab, scenario or interview question** – open a "Lab or content idea" issue first for bigger additions so we can agree on scope.
- **Fix code or docs** – small fixes can go straight to a pull request.
- **Security issues** – please don't open a public issue; see [SECURITY.md](SECURITY.md).

## Development setup

Follow [Installation in the README](README.md#installation) (Node.js 20.11+, Docker running). Then:

```bash
npm run dev          # API on :4000, web on :3100
npm test             # content lint + API unit tests
npm run typecheck    # all workspaces
```

## Pull requests

1. Fork the repository and create a branch from `main` (`feat/…`, `fix/…`, `content/…`).
2. Keep each PR focused on one change. Match the style of the surrounding code.
3. Make sure `npm test` and `npm run typecheck` pass. New labs also need a passing `npm run lab:test` (below).
4. Describe **what** changed and **why** in the PR, and how you tested it.
5. CI runs on every pull request; a maintainer reviews and merges.

Commit messages: a short imperative summary line ("Add NetworkPolicy egress lab"), optionally followed by details.

## Adding learning content

All content is code in `packages/curriculum/src` and is loaded into the database by `npm run db:seed`.

| Content | Where |
|---|---|
| Docker labs per level | `docker/level*.ts`, `docker/extra-labs*.ts` |
| Docker scenarios (incidents) | `docker/scenarios*.ts` |
| Kubernetes labs per level | `kubernetes/level*.ts`, `kubernetes/extra-labs.ts` |
| Kubernetes scenarios | `kubernetes/scenarios*.ts` |
| Interview / weekly questions | `interview/*-bank.ts`, `interview/weekly-extra.ts` |

A lab has an objective, concept, instructions, optional starter `files` and a `setup` script, and **tasks with rules**. Rules check the *live state* of the learner's environment (rule types: `DOCKER_RULE_TYPES` / `K8S_RULE_TYPES` in `packages/curriculum/src/types.ts`, implemented in `apps/api/src/providers/*/validators.ts`). Never grade the commands someone typed.

Content guidelines:

- **Original and accurate.** Write it yourself and check it against official documentation. Interview questions list their `sources`.
- **Scenarios start broken** (via `setup`) and are graded only on the repaired state. Rules should *fail* on the broken state and *pass* after a correct fix – including fixes other than yours, where reasonable.
- **Kubernetes labs** use only the images preloaded into lab clusters (see `kubernetes/common.ts`); deliberately broken image references are marked `# broken-image`.
- **Unique slugs**, known skills, and helpful `failureHint`s that guide without giving the answer away.

### Test a lab end to end

1. Write the reference solution as a shell script: `scripts/lab-solutions/<slug>.fix.sh` (it runs inside the lab, like a learner's terminal). Optionally add `<slug>.pre.sh` to print the broken state.
2. Run:

   ```bash
   npm run lint:content
   npm run lab:test -- <slug>
   ```

   The harness creates a real lab environment exactly like the API does, runs setup, validates (rules should fail), applies your solution and validates again (every rule must pass). It needs the lab images (`npm run lab:image`, and `npm run lab:image:k8s` for Kubernetes labs). Kubernetes labs take a few minutes each.
3. `npm run db:seed` and try the lab in the browser.

## Licence of contributions

OpsForge is licensed under the [GNU AGPL v3.0](LICENSE). By submitting a contribution you agree that it is licensed under the same terms, and you confirm that you have the right to submit it (it is your own work or compatible with the AGPL).
