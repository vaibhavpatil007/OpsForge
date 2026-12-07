# 0003 – State-based validation

**Decision.** Completion is decided by declarative rules evaluated against the live environment (`docker inspect`, HTTP requests from inside the lab, file contents…). Command history is never graded. Each failed rule returns what was observed plus an author hint.

**Consequences.** Learners may solve tasks any valid way. Rule authors must name resources explicitly in instructions. New rule types require a validator implementation and are checked by the content linter.
