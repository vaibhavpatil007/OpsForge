import { rule, type ModuleSpec } from "../types";

export const level8: ModuleSpec = {
  slug: "docker-swarm",
  title: "Docker Swarm and Orchestration",
  summary: "Clusters, services, replicas, rolling updates, rollbacks, secrets, overlay networks and stacks.",
  stage: "ADVANCED",
  levelNumber: 8,
  topics: [
    "Docker Swarm fundamentals", "Manager and worker nodes", "Cluster initialization", "Joining nodes",
    "Services", "Replicas", "Rolling updates", "Rollbacks", "Secrets", "Configurations",
    "Overlay networking", "Load balancing", "Stack deployment",
  ],
  lessons: [
    {
      slug: "swarm-fundamentals",
      title: "Swarm fundamentals: nodes, services and tasks",
      estimatedMinutes: 8,
      contentMd: `
Swarm mode is the orchestrator built into Docker Engine. You declare **desired state** – "3 replicas of nginx:1.27" – and managers keep reality matching it.

- **Managers** hold cluster state (Raft consensus – run 3 or 5 for HA) and schedule work. **Workers** run tasks.
- A **service** is the declaration; each replica is a **task**, which runs one container.
- **Overlay networks** span nodes. The **routing mesh** makes a published port answer on every node and load-balances across replicas.

~~~bash
docker swarm init --advertise-addr <ip>
docker swarm join-token worker              # command to run on other nodes
docker node ls
docker service create --name web --replicas 3 -p 8088:80 nginx:alpine
docker service ps web                       # where each task runs
docker service scale web=5
~~~
`,
    },
    {
      slug: "swarm-updates-secrets-stacks",
      title: "Rolling updates, rollbacks, secrets and stacks",
      estimatedMinutes: 8,
      contentMd: `
~~~bash
docker service update --image nginx:1.27-alpine \\
  --update-parallelism 1 --update-delay 5s --update-failure-action rollback web
docker service rollback web
~~~

**Secrets** are encrypted in the Raft log and mounted as files in \`/run/secrets/<name>\` – only for services granted access.
~~~bash
printf 'p@ssw0rd' | docker secret create db_password -
~~~
**Configs** work the same way for non-sensitive files (nginx.conf…).

**Stacks** deploy a Compose file to a swarm (the \`deploy:\` key controls replicas, update and placement policy):
~~~bash
docker stack deploy -c stack.yaml shop
docker stack services shop
~~~
`,
    },
  ],
  labs: [
    {
      slug: "swarm-replicated-service",
      title: "Create a swarm and deploy a replicated service",
      difficulty: "MEDIUM",
      stage: "ADVANCED",
      estimatedMinutes: 15,
      objective: "Initialize a swarm and let it maintain a replicated, load-balanced service.",
      conceptMd: "Services are desired state; the swarm reconciles reality towards it.",
      instructionsMd: `
1. Initialize a swarm on your lab engine (if it asks which address to advertise, add \`--advertise-addr eth0\`).
2. Create a service **web** from \`nginx:alpine\` with **3** replicas, published on **8088** → 80.
3. Kill one of its containers with \`docker rm -f\` and watch \`docker service ps web\` – the swarm replaces it.
4. Scale it to **5**.
`,
      tasks: [
        { title: "Swarm active", description: "This engine is a swarm manager.", rules: [rule("swarm_active", {}, "Swarm mode is active")] },
        {
          title: "Scaled service",
          description: "web runs 5 replicas behind the routing mesh.",
          rules: [
            rule("swarm_service_replicas", { service: "web", replicas: 5 }, "web has 5 running replicas"),
            rule("http_ok", { url: "http://localhost:8088" }, "The routing mesh answers on 8088"),
          ],
        },
      ],
      skills: ["orchestration"],
    },
    {
      slug: "swarm-rolling-update",
      title: "Perform a rolling update",
      difficulty: "MEDIUM",
      stage: "ADVANCED",
      estimatedMinutes: 15,
      objective: "Update a running service one task at a time.",
      conceptMd: "Rolling updates replace tasks in batches with a delay, keeping the service available.",
      instructionsMd: `
Service **api** runs \`nginx:1.26-alpine\` with 4 replicas. Update it to \`nginx:1.27-alpine\` **one task at a time** with a **5 s** delay between tasks and automatic rollback on failure. Watch it with \`watch docker service ps api\`.
`,
      environment: { setup: "docker swarm init --advertise-addr eth0 >/dev/null 2>&1 || true\ndocker service create -d --name api --replicas 4 nginx:1.26-alpine >/dev/null" },
      tasks: [
        {
          title: "Updated service",
          description: "api runs 1.27 with the right update policy.",
          rules: [
            rule("swarm_service_image", { service: "api", image: "nginx:1.27-alpine" }, "api uses nginx:1.27-alpine"),
            rule("swarm_service_replicas", { service: "api", replicas: 4 }, "All 4 replicas are running"),
            rule("command_succeeds", { command: "docker service inspect api -f '{{.Spec.UpdateConfig.Parallelism}} {{.Spec.UpdateConfig.Delay}} {{.Spec.UpdateConfig.FailureAction}}' | grep -qx '1 5s rollback'" }, "Update policy: parallelism 1, delay 5s, failure action rollback"),
          ],
        },
      ],
      skills: ["orchestration", "deployments"],
    },
    {
      slug: "swarm-rollback",
      title: "Roll back a failed deployment",
      difficulty: "MEDIUM",
      stage: "ADVANCED",
      estimatedMinutes: 10,
      objective: "Recover a service after a bad release.",
      conceptMd: "Swarm keeps the previous service spec so you can return to it in one command.",
      instructionsMd: `
Someone updated service **checkout** to an image tag that doesn't exist. Its tasks can't start. Find the problem with \`docker service ps checkout --no-trunc\` and **roll back** to the previous working version.
`,
      environment: {
        setup: "docker swarm init --advertise-addr eth0 >/dev/null 2>&1 || true\ndocker service create --name checkout --replicas 3 nginx:1.27-alpine >/dev/null\ndocker service update -d --image nginx:9.99-does-not-exist --update-failure-action pause checkout >/dev/null 2>&1",
      },
      tasks: [
        {
          title: "Rolled back",
          description: "checkout is back on its working image.",
          rules: [
            rule("swarm_service_image", { service: "checkout", image: "nginx:1.27-alpine" }, "checkout uses nginx:1.27-alpine again"),
            rule("swarm_service_replicas", { service: "checkout", replicas: 3 }, "3 replicas are running"),
          ],
        },
      ],
      skills: ["orchestration", "troubleshooting"],
    },
    {
      slug: "swarm-stack-secrets",
      title: "Deploy a multi-service stack with secrets",
      difficulty: "HARD",
      stage: "ADVANCED",
      estimatedMinutes: 20,
      objective: "Deploy a stack that uses an overlay network, a secret and service discovery.",
      conceptMd: "Stacks turn Compose files into swarm services; secrets reach only the services that request them.",
      instructionsMd: `
1. Create a swarm secret **db_password** (any value).
2. Complete \`/root/lab/shop/stack.yaml\`: service **web** (\`nginx:alpine\`, 2 replicas, port 8089 → 80) and **cache** (\`redis:7-alpine\`, 1 replica) on an overlay network **shop-net**; grant **cache** the db_password secret.
3. Deploy it as stack **shop**. Verify that \`cache\` resolves from inside a web task.
`,
      environment: {
        setup: "docker swarm init --advertise-addr eth0 >/dev/null 2>&1 || true",
        files: { "shop/stack.yaml": "# Complete this stack file.\nservices:\n  web:\n    image: nginx:alpine\n  cache:\n    image: redis:7-alpine\n" },
      },
      tasks: [
        { title: "Secret", description: "db_password exists.", rules: [rule("swarm_secret_exists", { name: "db_password" }, "Secret db_password exists")] },
        {
          title: "Stack deployed",
          description: "shop runs with the right replicas and secret.",
          rules: [
            rule("swarm_service_replicas", { service: "shop_web", replicas: 2 }, "shop_web has 2 replicas"),
            rule("swarm_service_replicas", { service: "shop_cache", replicas: 1 }, "shop_cache has 1 replica"),
            rule("command_succeeds", { command: "docker service inspect shop_cache -f '{{range .Spec.TaskTemplate.ContainerSpec.Secrets}}{{.SecretName}} {{end}}' | grep -qw db_password" }, "shop_cache has access to db_password"),
            rule("command_succeeds", { command: "docker network inspect shop_shop-net -f '{{.Driver}}' | grep -qx overlay" }, "shop-net is an overlay network"),
            rule("http_ok", { url: "http://localhost:8089" }, "web answers on 8089"),
          ],
        },
      ],
      skills: ["orchestration", "security"],
    },
  ],
};
