# 0007 – Optional AI with honest fallbacks

**Decision.** AI is optional (`AI_PROVIDER=anthropic` + key). Without it:
- open interview answers are scored by a keyword rubric that is **labelled as a heuristic** to the learner, always shown next to the reference answer;
- the assistant explains how to enable it; nothing else degrades;
- the research job only collects topics for manual authoring.

With it: the assistant receives lab instructions/last validation, a read-only environment snapshot, or progress **only when the learner ticks the matching toggle per message**; it never executes commands or modifies a lab (suggestions are text; paste-to-terminal never presses Enter). Learner text is delimited and treated as untrusted in evaluation prompts; AI scores are clamped and parse failures fall back to the rubric.

**Consequences.** The platform is fully usable offline from AI providers; AI improves feedback quality where available.
