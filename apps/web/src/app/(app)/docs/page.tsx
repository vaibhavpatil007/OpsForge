"use client";
import { Markdown } from "@/components/Markdown";
import { PageHeader } from "@/components/ui";
import { BRAND } from "@/lib/brand";

const sections: { id: string; title: string; md: string }[] = [
  {
    id: "how-it-works",
    title: `How ${BRAND.name} works`,
    md: `
${BRAND.name} is built around **doing**. Each module has short concept pages and several practical labs; scenarios and projects build on them.

1. **Launch a lab.** The platform provisions an isolated Linux environment that runs its **own Docker Engine**. Nothing you do there touches other learners or the platform.
2. **Work in the terminal.** It is a real \`bash\` shell (streamed over a WebSocket into xterm.js). \`docker\`, \`docker compose\`, \`docker buildx\`, \`curl\`, \`jq\`, \`vim\` and \`nano\` are installed.
3. **Validate.** The validation engine inspects the *actual* state of your environment – containers, images, networks, volumes, files, HTTP responses – and scores each completion criterion. What you typed is never graded, only what exists.
4. **Progress** is recorded only from passing validations. Competency levels and certificates require specific validated labs, scenarios and projects.
`,
  },
  {
    id: "lifecycle",
    title: "Lab environment lifecycle",
    md: `
| Action | What happens |
|---|---|
| **Launch** | A new environment is created, its Docker Engine started, starter files written and the scenario prepared. |
| **Stop** | The environment is paused. Containers, images and files are kept until the session expires. |
| **Resume** | The environment and its engine start again where you left them. |
| **Reset** | The environment is destroyed and recreated from the lab's starting state. |
| **End** | The environment is destroyed. Your progress, notes and validation history are kept. |

Sessions have a time limit (shown in the status bar) and stop automatically after a period of inactivity. Only one active environment per learner is allowed by default; starting another lab offers to end the current one.
`,
  },
  {
    id: "workspace",
    title: "Using the workspace",
    md: `
- **Instructions / Tasks / Notes** on the left. Tasks list the exact completion criteria. Hints are revealed on request (hint usage is recorded).
- **Terminal**: up to 5 tabs (\`Ctrl+Shift+T\`). \`Ctrl+Shift+C\` / \`Ctrl+Shift+V\` copy and paste; \`Ctrl+C\` interrupts as usual. Your bash history is kept for the whole session.
- **Paste to terminal**: shell snippets in instructions and the command reference can be pasted into the active terminal. They are never executed for you – you press Enter.
- **Editor**: Monaco editor for files in \`/root/lab\` (Dockerfiles, Compose YAML, source code). \`Ctrl+S\` saves into the environment.
- **Containers / Images / Networks / Volumes / Logs**: read live from your engine every few seconds.
- **Docker Playground**: visual graphs of networks, container lifecycle, image layers and volume relationships for your running environment. Actions there (create network, connect, disconnect…) run the shown Docker command in your lab.
`,
  },
  {
    id: "kubernetes",
    title: "Kubernetes labs",
    md: `
- Each Kubernetes lab creates a **private k3s cluster** (certified Kubernetes) inside your isolated environment. You are cluster-admin; \`kubectl\` (alias \`k\`), \`helm\` and \`k3d\` are installed.
- Most labs use one node; scheduling and maintenance labs use **three** (\`k3d-opsforge-server-0\`, \`-agent-0\`, \`-agent-1\`). Ingress labs run **Traefik**, reachable inside the lab at \`localhost:8080\` (\`curl -H 'Host: shop.local' localhost:8080\`).
- Reaching services from the lab shell: NodePorts at \`$(opsforge-node-ip):<port>\`, anything with \`kubectl port-forward\`, or from inside the cluster with a throwaway Pod. \`opsforge-cluster info\` prints the details.
- The workspace adds **Cluster**, **Services**, **Config & storage**, **Events** and **Logs** tabs, read live from your API server. Click any object for \`kubectl describe\` or its YAML (Secret values are always redacted). Buttons (scale, restart, undo, cordon, delete pod) run the single kubectl command shown in their tooltip.
- The **Cluster Playground** draws nodes, Pods, Services and Ingress routes as a live topology.
- Validation reads the cluster's state (objects, rollouts, endpoints, RBAC answers) and sends real requests from short-lived probe Pods – that is also how network-policy checks see what your workloads see.
`,
  },
  {
    id: "security",
    title: "Isolation and security",
    md: `
- Each session gets its own environment and its own Docker Engine; the platform's engine socket is never exposed to learners.
- Environments have CPU, memory and process limits, sit on a network that blocks traffic between environments, and are destroyed automatically when sessions end or expire.
- Commands are executed only inside your environment – never on the platform's application servers.
- In production deployments environments run under a hardened runtime (sysbox) or in dedicated disposable virtual machines.
`,
  },
  {
    id: "troubleshooting",
    title: "Troubleshooting",
    md: `
**The environment fails to start.** Check the message shown in the workspace. Common causes in local development: Docker Desktop is not running, the lab image has not been built (\`npm run lab:image\`), or there is not enough memory for another environment.

**A lab's setup fails while pulling images.** The environment pulls images from Docker Hub. Anonymous pulls are rate-limited; configure a registry mirror (\`DOCKERLAB_REGISTRY_MIRROR\`) or wait and use **Try again**.

**"The lab's Docker Engine is not running".** You (or a scenario) stopped or misconfigured the engine. Read \`/var/log/dockerd.log\`, fix \`/etc/docker/daemon.json\` (validate with \`jq . /etc/docker/daemon.json\`), then run \`dockerlab-restart-engine\`.

**The terminal disconnects.** It reconnects automatically; use the reconnect button in the terminal toolbar if needed. If the session expired, launch the lab again.

**A Kubernetes lab fails to start.** The Kubernetes lab image must be built once (\`npm run lab:image:k8s\`), and each cluster needs about 2 GB of memory (3 GB for three-node labs) – give Docker Desktop enough memory. The workspace shows the cluster creation output if it fails.

**"The cluster's API server is not answering".** Run \`opsforge-cluster status\`; after a stop/resume the cluster needs up to a minute. In the node-failure scenario this is intentional.

**Validation says something exists that you removed (or vice versa).** Validation reads live state; run \`docker ps -a\`, \`docker network ls\` and \`docker volume ls\` to compare. Names are exact and case-sensitive.
`,
  },
];

export default function DocsPage() {
  return (
    <div className="grid gap-8 lg:grid-cols-[200px_1fr]">
      <nav className="hidden lg:block">
        <div className="sticky top-0 space-y-1 pt-14">
          {sections.map((s) => (
            <a key={s.id} href={`#${s.id}`} className="block rounded px-2 py-1 text-xs text-muted hover:bg-raised hover:text-fg">
              {s.title}
            </a>
          ))}
        </div>
      </nav>
      <div>
        <PageHeader eyebrow="Documentation" title="Platform documentation" description="How labs, validation, sessions and the playground work." />
        <div className="space-y-4">
          {sections.map((s) => (
            <section key={s.id} id={s.id} className="card scroll-mt-4 px-6 py-5">
              <h2 className="mb-2 text-base font-semibold">{s.title}</h2>
              <Markdown>{s.md}</Markdown>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
