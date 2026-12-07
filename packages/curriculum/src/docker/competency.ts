import type { AchievementSpec, AssessmentSpec } from "../types";

/**
 * Skill levels are awarded only when their practical requirements are met –
 * every requirement is a validated lab, scenario or project, never reading.
 */
export const assessments: AssessmentSpec[] = [
  {
    slug: "docker-beginner",
    title: "Docker Beginner",
    skillLevel: "BEGINNER",
    description: "Runs, inspects and manages containers and images with the Docker CLI.",
    requirements: { labsCompleted: ["first-container", "run-nginx", "container-lifecycle", "inspect-logs-exec", "first-dockerfile"] },
  },
  {
    slug: "docker-practitioner",
    title: "Docker Practitioner",
    skillLevel: "PRACTITIONER",
    description: "Builds custom images, configures containers, and diagnoses common failures.",
    requirements: {
      labsCompleted: ["custom-nginx-image", "node-app-image", "env-and-ports", "health-checks", "scenario-container-not-starting", "project-containerize-node-app"],
      minAverageScore: 70,
    },
  },
  {
    slug: "docker-developer",
    title: "Docker Developer",
    skillLevel: "DEVELOPER",
    description: "Designs networked, persistent multi-container applications with Compose.",
    requirements: {
      labsCompleted: ["custom-bridge-network", "multi-tier-isolation", "persist-database", "compose-node-mongo", "scenario-networking-failure", "scenario-database-persistence"],
      minProjects: 2,
    },
  },
  {
    slug: "docker-engineer",
    title: "Docker Engineer",
    skillLevel: "ENGINEER",
    description: "Optimizes and secures images, runs orchestration, and troubleshoots production issues.",
    requirements: {
      labsCompleted: [
        "multistage-build", "harden-container", "linux-capabilities", "swarm-rolling-update", "compose-healthy-deps",
        "scenario-image-optimization", "scenario-compose-db-failure", "scenario-security-hardening", "scenario-oom-killed", "scenario-leaked-secret",
      ],
      minScenarios: 10,
      minProjects: 4,
      minAverageScore: 75,
    },
  },
  {
    slug: "docker-expert",
    title: "Docker Expert",
    skillLevel: "EXPERT",
    description: "Delivers production container platforms end to end: pipelines, proxies, clusters and hardening.",
    requirements: {
      labsCompleted: [
        "nginx-reverse-proxy", "local-image-pipeline", "registry-with-auth", "seccomp-profile",
        "scenario-broken-daemon", "scenario-swarm-pending", "scenario-gauntlet-black-friday",
        "project-production-images", "project-github-actions", "project-swarm-multinode",
      ],
      minScenarios: 16,
      minProjects: 8,
      minAverageScore: 80,
    },
  },
];

export const achievements: AchievementSpec[] = [
  { slug: "first-container", title: "Hello, container", description: "Completed your first lab.", criteria: { type: "labs_completed", count: 1 } },
  { slug: "ten-labs", title: "Hands on", description: "Completed 10 labs.", criteria: { type: "labs_completed", count: 10 } },
  { slug: "twenty-five-labs", title: "Practitioner's hours", description: "Completed 25 labs.", criteria: { type: "labs_completed", count: 25 } },
  { slug: "first-scenario", title: "On call", description: "Resolved your first troubleshooting scenario.", criteria: { type: "scenarios_completed", count: 1 } },
  { slug: "ten-scenarios", title: "Firefighter", description: "Resolved 10 incident scenarios.", criteria: { type: "scenarios_completed", count: 10 } },
  { slug: "all-scenarios", title: "Incident commander", description: "Resolved all 19 incident scenarios, including the Black Friday gauntlet.", criteria: { type: "scenarios_completed", count: 19 } },
  { slug: "first-project", title: "Shipped", description: "Completed a project.", criteria: { type: "projects_completed", count: 1 } },
  { slug: "fifty-labs", title: "Container craftsman", description: "Completed 50 labs.", criteria: { type: "labs_completed", count: 50 } },
  { slug: "all-projects", title: "Portfolio complete", description: "Completed all 8 projects.", criteria: { type: "projects_completed", count: 8 } },
  { slug: "compose-module", title: "Conductor", description: "Completed every Docker Compose lab.", criteria: { type: "module_completed", module: "docker-compose" } },
  { slug: "security-module", title: "Hardened", description: "Completed every Advanced Docker lab.", criteria: { type: "module_completed", module: "docker-advanced" } },
  { slug: "swarm-module", title: "Swarm master", description: "Completed every Swarm lab.", criteria: { type: "module_completed", module: "docker-swarm" } },
  { slug: "networking-module", title: "Packet path", description: "Completed every Docker Networking lab.", criteria: { type: "module_completed", module: "docker-networking" } },
  { slug: "storage-module", title: "Nothing lost", description: "Completed every Volumes and Storage lab.", criteria: { type: "module_completed", module: "docker-volumes" } },
  { slug: "perfect-five", title: "Precise", description: "Five labs completed with a perfect score.", criteria: { type: "perfect_score", count: 5 } },
  { slug: "no-hints", title: "Unassisted", description: "Five labs completed without revealing hints.", criteria: { type: "no_hints", count: 5 } },
  { slug: "streak-7", title: "Consistent", description: "Practised on 7 consecutive days.", criteria: { type: "streak_days", count: 7 } },
  { slug: "streak-30", title: "Habit formed", description: "Practised on 30 consecutive days.", criteria: { type: "streak_days", count: 30 } },
  { slug: "perfect-twenty", title: "Flawless", description: "Twenty labs completed with a perfect score.", criteria: { type: "perfect_score", count: 20 } },
];
