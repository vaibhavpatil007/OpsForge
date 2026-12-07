# 0001 – Modular monolith API

**Context.** The brief lists twelve logical services. Running twelve deployables from day one multiplies operational cost before there is load that needs it.

**Decision.** One Node.js API process with modules that mirror the logical services (auth, catalog, sessions, providers, terminal gateway, validation, progress, interview, research, assistant, admin). Modules talk through function interfaces, not shared mutable state. The terminal gateway and the lab provider are the first candidates to split out.

**Consequences.** Simple local development and deployment. Background jobs (reaper, research scheduler) run in-process and must move to a queue (BullMQ/Redis) before running more than one API replica.
