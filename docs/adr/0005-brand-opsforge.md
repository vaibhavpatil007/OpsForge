# 0005 – Brand: OpsForge

**Context.** The product will grow beyond Docker; "DockerLab" ties the identity to one technology and to a third-party trademark.

**Decision.** Product name **OpsForge**, tagline "Build Skills. Break Things. Master Engineering." Alternatives considered: keeping DockerLab (too narrow), generic "-Academy" names (forgettable). The mark is a terminal prompt inside a hex nut – hands-on CLI work on engineered infrastructure – in SVG variants (solid, outline, light/dark wordmarks, favicon). Docker/Kubernetes logos are not used.

Domain and trademark availability were **not** verified; check before any public launch.

**Consequences.** User-facing strings, metadata and the lab shell prompt use OpsForge. Internal workspace package names (`@dockerlab/*`), the `dockerlab-restart-engine` helper and container labels stay unchanged to avoid churn; rename in a dedicated change if ever needed.
