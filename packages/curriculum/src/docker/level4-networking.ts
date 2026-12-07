import { rule, type ModuleSpec } from "../types";

export const level4: ModuleSpec = {
  slug: "docker-networking",
  title: "Docker Networking",
  summary: "Bridge, host and none networks, custom networks, DNS-based service discovery, isolation and troubleshooting.",
  stage: "INTERMEDIATE",
  levelNumber: 4,
  topics: [
    "Network fundamentals", "Bridge networks", "Host networking", "None networking", "Custom bridge networks",
    "Overlay networks", "Macvlan networks", "Container DNS", "Service discovery",
    "Container-to-container communication", "Port publishing", "Network isolation",
    "Network troubleshooting", "Docker network inspection",
  ],
  lessons: [
    {
      slug: "network-drivers",
      title: "Network drivers: bridge, host, none, overlay, macvlan",
      estimatedMinutes: 8,
      contentMd: `
Every container gets a network namespace: its own interfaces, routes and ports. A **network driver** decides how that namespace is connected.

| Driver | What it does | Typical use |
|---|---|---|
| \`bridge\` | private virtual switch on one host, NAT to the outside | default for single-host apps |
| \`host\` | no isolation – container shares the host's network stack | max performance, host-level tools |
| \`none\` | loopback only | batch jobs that must have no network |
| \`overlay\` | VXLAN network spanning several hosts | Swarm services (Level 8) |
| \`macvlan\` | container gets its own MAC/IP on the physical LAN | legacy apps that must look like physical hosts |

~~~bash
docker network ls
docker network inspect bridge       # subnet, gateway, connected containers
ip addr show docker0                 # the default bridge on the host
~~~

### Default bridge vs user-defined bridge
Containers on the **default** \`bridge\` network can only reach each other by IP. On a **user-defined** bridge, Docker runs an embedded DNS server (127.0.0.11) and containers resolve each other **by name**. Always create your own networks for multi-container apps.
`,
    },
    {
      slug: "service-discovery",
      title: "Container DNS and service discovery",
      estimatedMinutes: 6,
      contentMd: `
~~~bash
docker network create app-net
docker run -d --name api --network app-net nginx:alpine
docker run --rm --network app-net alpine:3.20 wget -qO- http://api     # name resolves
~~~

- A container's **name** is resolvable on every user-defined network it joins.
- **Network aliases** add extra names: \`--network-alias database\`. Several containers can share an alias – DNS returns all of them (simple round-robin).
- \`docker network connect NET CONTAINER\` attaches a running container to another network; \`disconnect\` detaches it. A container can sit on many networks – that is how you build tiers.

### Troubleshooting checklist
1. Are both containers on a **common** network? \`docker inspect -f '{{json .NetworkSettings.Networks}}' NAME\`
2. Does the name resolve? \`docker exec A nslookup B\` / \`getent hosts B\`
3. Is the target listening on the port you think? \`docker exec B netstat -tln\`
4. Are you using the **container** port (not the published host port) between containers?
`,
    },
    {
      slug: "network-isolation",
      title: "Port publishing and network isolation",
      estimatedMinutes: 6,
      contentMd: `
- Containers on different networks cannot talk to each other – network membership is the security boundary.
- \`--internal\` networks have no route to the outside world: ideal for databases.
- Publishing (\`-p\`) exposes a port on the **host**. Inside a network, containers reach each other on container ports without publishing anything.
- Publish only what users need (usually only the edge proxy), and bind admin ports to \`127.0.0.1\`.

A classic three-tier layout:
~~~
 internet ─▶ [web]  ── frontend net ──  [app]  ── backend net (internal) ──  [db]
~~~
\`web\` can reach \`app\`; only \`app\` can reach \`db\`; \`db\` cannot reach the internet.
`,
    },
  ],
  labs: [
    {
      slug: "custom-bridge-network",
      title: "Create a custom bridge network",
      difficulty: "EASY",
      stage: "INTERMEDIATE",
      estimatedMinutes: 12,
      objective: "Connect containers through a user-defined bridge and use name-based discovery.",
      conceptMd: "User-defined bridges provide automatic DNS between containers.",
      instructionsMd: `
1. Create a bridge network **app-net**.
2. Run \`nginx:alpine\` as **api** on app-net (no published ports needed).
3. Run \`alpine:3.20\` as **client** on app-net, kept alive with \`sleep infinity\`.
4. From client, reach api **by name**: \`docker exec client wget -qO- http://api\`.

Open the **Network Playground** tab to see the topology you built.
`,
      tasks: [
        { title: "Create the network", description: "app-net is a bridge network.", rules: [rule("network_driver", { name: "app-net", driver: "bridge" }, "app-net exists with the bridge driver")] },
        {
          title: "Attach containers",
          description: "api and client are both on app-net.",
          rules: [
            rule("container_on_network", { name: "api", network: "app-net" }, "api is connected to app-net"),
            rule("container_on_network", { name: "client", network: "app-net" }, "client is connected to app-net"),
          ],
        },
        {
          title: "Talk by name",
          description: "client resolves and reaches api.",
          rules: [
            rule("dns_resolves", { from: "client", host: "api" }, "client resolves the name api"),
            rule("http_ok", { from: "client", url: "http://api" }, "client reaches http://api"),
          ],
        },
      ],
      skills: ["networking"],
    },
    {
      slug: "aliases-and-ips",
      title: "Inspect IP addresses and configure network aliases",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 12,
      objective: "Give a service a stable logical name and find container addressing details.",
      conceptMd: "Aliases decouple the name clients use from the container name.",
      instructionsMd: `
1. Create network **backend-net** with subnet \`172.30.0.0/24\`.
2. Run \`redis:7-alpine\` as **db-primary** on backend-net with the alias **database**.
3. Run \`alpine:3.20\` as **worker** on backend-net (\`sleep infinity\`) and check that \`database\` resolves from it.
4. Write db-primary's IP address on backend-net to \`/root/lab/db-ip.txt\`.
`,
      tasks: [
        { title: "Network with subnet", description: "backend-net uses 172.30.0.0/24.", rules: [rule("command_succeeds", { command: "docker network inspect -f '{{range .IPAM.Config}}{{.Subnet}}{{end}}' backend-net | grep -qx 172.30.0.0/24" }, "backend-net has subnet 172.30.0.0/24", "docker network create --subnet …")] },
        {
          title: "Alias",
          description: "db-primary answers to `database`.",
          rules: [
            rule("network_alias", { name: "db-primary", network: "backend-net", alias: "database" }, "db-primary has alias database on backend-net"),
            rule("dns_resolves", { from: "worker", host: "database" }, "worker resolves database"),
          ],
        },
        { title: "Find the IP", description: "db-ip.txt holds db-primary's backend-net IP.", rules: [rule("file_matches_output", { path: "/root/lab/db-ip.txt", command: "docker inspect -f '{{(index .NetworkSettings.Networks \"backend-net\").IPAddress}}' db-primary" }, "db-ip.txt matches db-primary's address")] },
      ],
      skills: ["networking"],
    },
    {
      slug: "multi-tier-isolation",
      title: "Build an isolated multi-tier network",
      difficulty: "HARD",
      stage: "INTERMEDIATE",
      estimatedMinutes: 20,
      objective: "Use multiple networks to enforce which tiers can talk to each other.",
      conceptMd: "A container on two networks acts as the bridge between tiers; internal networks cut off outside access.",
      instructionsMd: `
Build this topology:

| Container | Image | Networks | Published |
|---|---|---|---|
| **web** | nginx:alpine | frontend | 8090 → 80 |
| **app** | nginx:alpine | frontend, backend | – |
| **db** | redis:7-alpine | backend | – |

- **backend** must be an \`--internal\` network.
- web must **not** be able to resolve db; app must.
`,
      tasks: [
        {
          title: "Networks",
          description: "frontend (bridge) and backend (internal).",
          rules: [
            rule("network_exists", { name: "frontend" }, "frontend exists"),
            rule("network_internal", { name: "backend", internal: true }, "backend is internal"),
          ],
        },
        {
          title: "Placement",
          description: "Each container is on exactly the right networks.",
          rules: [
            rule("container_on_network", { name: "web", network: "frontend" }, "web on frontend"),
            rule("container_on_network", { name: "web", network: "backend", connected: false }, "web NOT on backend"),
            rule("container_on_network", { name: "app", network: "frontend" }, "app on frontend"),
            rule("container_on_network", { name: "app", network: "backend" }, "app on backend"),
            rule("container_on_network", { name: "db", network: "backend" }, "db on backend"),
            rule("container_on_network", { name: "db", network: "frontend", connected: false }, "db NOT on frontend"),
          ],
        },
        {
          title: "Verify isolation",
          description: "Only the right paths exist.",
          rules: [
            rule("dns_resolves", { from: "app", host: "db" }, "app can resolve db"),
            rule("dns_resolves", { from: "web", host: "db", expect: false }, "web cannot resolve db"),
            rule("http_ok", { url: "http://localhost:8090" }, "web is published on 8090"),
          ],
        },
      ],
      skills: ["networking", "security"],
    },
    {
      slug: "host-and-none",
      title: "Host and none networking",
      difficulty: "EASY",
      stage: "INTERMEDIATE",
      estimatedMinutes: 10,
      objective: "See the two extremes: no isolation and total isolation.",
      conceptMd: "`--network host` shares the host stack (no -p needed); `--network none` leaves only loopback.",
      instructionsMd: `
1. Run \`alpine:3.20\` as **sealed** with \`--network none\` (\`sleep infinity\`). Check \`docker exec sealed ip addr\` – only \`lo\`.
2. Run \`nginx:alpine\` as **hostnet** with \`--network host\`. Without any \`-p\`, \`curl localhost:80\` from the lab shell works.
`,
      tasks: [
        { title: "No network", description: "sealed has network mode none.", rules: [rule("container_network_mode", { name: "sealed", mode: "none" }, "sealed uses network none")] },
        {
          title: "Host network",
          description: "hostnet uses the host stack.",
          rules: [
            rule("container_network_mode", { name: "hostnet", mode: "host" }, "hostnet uses network host"),
            rule("http_ok", { url: "http://localhost:80" }, "Nginx answers on host port 80 without publishing"),
          ],
        },
      ],
      skills: ["networking"],
    },
  ],
};
