import type { LabKind, QuestionFormat } from "./types";

export const FORMAT_LABEL: Record<QuestionFormat, string> = {
  MULTIPLE_CHOICE: "Multiple choice",
  EXPLAIN_OUTPUT: "Explain the output",
  TROUBLESHOOTING: "Troubleshooting",
  SCENARIO: "Scenario",
  COMMAND_LINE: "Command line",
  CONFIG_DEBUG: "Dockerfile / YAML debugging",
  ARCHITECTURE: "Architecture design",
  PERFORMANCE: "Performance",
  SECURITY: "Security",
  INCIDENT: "Production incident",
};

export const labHref = (l: { slug: string; kind?: LabKind | string }) =>
  l.kind === "SCENARIO" || l.slug.startsWith("scenario-") ? `/challenges/${l.slug}` : l.kind === "PROJECT" || l.slug.startsWith("project-") ? `/projects/${l.slug}` : `/labs/${l.slug}`;

export const scoreTone = (s: number) => (s >= 80 ? "ok" : s >= 40 ? "warn" : "danger") as "ok" | "warn" | "danger";
