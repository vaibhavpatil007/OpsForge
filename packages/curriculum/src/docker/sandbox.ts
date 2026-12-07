import { rule, type LabSpec } from "../types";

/**
 * Free-form sandbox: an environment with no assignment, for experimenting and
 * for driving the visual playgrounds. Not part of any module and excluded from
 * progress metrics.
 */
export const sandbox: LabSpec = {
  slug: "docker-sandbox",
  title: "Docker sandbox",
  difficulty: "EASY",
  stage: "BEGINNER",
  estimatedMinutes: 60,
  objective: "Experiment freely with a private Docker Engine.",
  conceptMd: "No tasks, no restrictions beyond the environment's resource limits. Build, break and inspect anything – then watch it in the Docker Playground.",
  instructionsMd: `
Ideas:
- Recreate a lab's topology from memory and compare it in the **Network Playground**.
- \`docker compose\` a stack you use at work.
- Try \`docker events\` in one terminal tab while you work in another.
`,
  tasks: [
    {
      title: "Your engine is up",
      description: "Nothing to do – this check just confirms the environment works.",
      rules: [rule("command_succeeds", { command: "docker info >/dev/null" }, "Your private Docker Engine is running")],
    },
  ],
  skills: [],
};
