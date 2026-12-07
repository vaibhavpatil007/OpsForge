# Security policy

## Reporting a vulnerability

Please **do not open a public issue** for security problems.

Report them privately through GitHub: open the repository's **Security** tab and choose **Report a vulnerability** ([direct link](https://github.com/vaibhavpatil007/OpsForge/security/advisories/new)). Include the affected version or commit, steps to reproduce, and the impact you expect.

You can expect an acknowledgement within a few days. We'll keep you informed while we work on a fix and credit you in the release notes unless you prefer otherwise.

## Supported versions

Security fixes are made on the `main` branch and included in the next release. Please update to the latest release before reporting.

## Scope

In scope: the API, web app, Django API, the lab images in `infra/lab-images`, and how they isolate learners from each other and from the host.

Out of scope: findings that require `LAB_RUNTIME=runc` on a public deployment. Privileged Docker-in-Docker labs are a **local development mode**; a learner in such a lab can reach the host by design. Public deployments must use `LAB_RUNTIME=sysbox-runc` or dedicated lab VMs – see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) and the threat model in [docs/SECURITY.md](docs/SECURITY.md).

## If you run your own instance

You are responsible for its security: keep it updated, set a strong `JWT_SECRET`, serve it over HTTPS with `COOKIE_SECURE=true`, and never run privileged labs for untrusted users. Administrators see deployment warnings under **Settings** when these basics are missing.
