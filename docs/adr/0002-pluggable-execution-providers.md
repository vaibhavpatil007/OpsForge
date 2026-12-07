# 0002 – Pluggable execution providers

**Context.** Docker labs need a private engine; Kubernetes labs need clusters; Terraform labs need a CLI workspace. One environment type cannot serve all.

**Decision.** `ExecutionProvider` interface (provision/start/stop/reset/status/stats/terminal/exec/files/validate/inspect/destroy/listManaged/healthCheck). `TechnologyDomain.providerKey` selects the provider. Labs declare an isolation `tier` (`standard`/`vm`). The local Docker provider runs one Docker-in-Docker container per session; production replaces it with remote VM workers or sysbox.

**Consequences.** Lab lifecycle, terminal gateway, validation flow and UI are shared across technologies. Each provider owns its rule validators.
