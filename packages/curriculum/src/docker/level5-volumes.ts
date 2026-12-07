import { rule, type ModuleSpec } from "../types";

export const level5: ModuleSpec = {
  slug: "docker-volumes",
  title: "Docker Volumes and Storage",
  summary: "Persist and share data with named volumes, bind mounts and tmpfs; back up and restore volumes.",
  stage: "INTERMEDIATE",
  levelNumber: 5,
  topics: [
    "Container writable layers", "Volumes", "Bind mounts", "tmpfs mounts", "Persistent storage",
    "Volume drivers", "Volume backup and restore", "Storage troubleshooting",
  ],
  lessons: [
    {
      slug: "storage-types",
      title: "Writable layer, volumes, bind mounts and tmpfs",
      estimatedMinutes: 8,
      contentMd: `
Data written inside a container goes to its **writable layer** and disappears with \`docker rm\`. To keep data, mount storage into the container:

| Type | Lives in | Managed by | Use for |
|---|---|---|---|
| **Named volume** | \`/var/lib/docker/volumes/…\` | Docker | databases, app state |
| **Bind mount** | any host path | you | source code in dev, config files |
| **tmpfs** | host memory | kernel | secrets, caches – never touch disk |

~~~bash
docker volume create app-data
docker run -d -v app-data:/data …                          # named volume
docker run -d -v /srv/site:/usr/share/nginx/html:ro …      # bind mount, read-only
docker run -d --tmpfs /cache:size=64m …                    # tmpfs
# --mount is the explicit long form:
docker run --mount type=volume,src=app-data,dst=/data …
~~~

- A new, **empty** named volume is pre-filled with the image's content at the mount path. A bind mount always hides it.
- **Volume drivers** (\`--driver\`) store data elsewhere: NFS, cloud block storage, etc. The default is \`local\`.
- Permission errors usually mean the UID inside the container doesn't own the mounted files – check \`ls -ln\` and the image's \`USER\`.
`,
    },
    {
      slug: "backup-restore",
      title: "Backing up and restoring volumes",
      estimatedMinutes: 5,
      contentMd: `
Volumes are just directories managed by Docker, so back them up with a throwaway container that mounts both the volume and a host directory:

~~~bash
# backup
docker run --rm -v app-data:/source:ro -v "$PWD":/backup alpine \\
  tar czf /backup/app-data.tar.gz -C /source .
# restore into a new volume
docker volume create app-data-restored
docker run --rm -v app-data-restored:/target -v "$PWD":/backup alpine \\
  tar xzf /backup/app-data.tar.gz -C /target
~~~

For databases prefer the database's own dump tool (\`pg_dump\`, \`mysqldump\`) – a file copy of a running database may be inconsistent.
`,
    },
  ],
  labs: [
    {
      slug: "named-volumes",
      title: "Create and use named volumes",
      difficulty: "EASY",
      stage: "INTERMEDIATE",
      estimatedMinutes: 10,
      objective: "Prove that data in a volume outlives the container that wrote it.",
      conceptMd: "Volumes have a lifecycle independent of containers.",
      instructionsMd: `
1. Create a volume **app-data**.
2. Run an \`alpine:3.20\` container named **writer** that mounts app-data at \`/data\` and writes \`hello volume\` to \`/data/greeting.txt\`.
3. Remove **writer**.
4. Prove the data is still there with a new temporary container.
`,
      tasks: [
        {
          title: "Persist data",
          description: "greeting.txt survives the container.",
          rules: [
            rule("volume_exists", { name: "app-data" }, "app-data exists"),
            rule("volume_file_contains", { volume: "app-data", path: "greeting.txt", text: "hello volume" }, "app-data contains greeting.txt with the message"),
            rule("container_absent", { name: "writer" }, "writer has been removed"),
          ],
        },
      ],
      skills: ["storage"],
    },
    {
      slug: "persist-database",
      title: "Persist database data",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 15,
      objective: "Run PostgreSQL with a named volume so data survives container replacement.",
      conceptMd: "Database images declare their data directory; mount a named volume there.",
      instructionsMd: `
1. Run \`postgres:16-alpine\` as **pg** with \`POSTGRES_PASSWORD=labpass\` and a named volume **pgdata** mounted at \`/var/lib/postgresql/data\`.
2. Create a table and a row:
   \`docker exec -it pg psql -U postgres -c "create table notes(body text); insert into notes values ('survives');"\`
3. Remove the container (\`docker rm -f pg\`) and start a new **pg** with the same volume. The row must still be there.
`,
      tasks: [
        {
          title: "Durable PostgreSQL",
          description: "pg uses pgdata and the row exists.",
          rules: [
            rule("container_mount", { name: "pg", type: "volume", source: "pgdata", destination: "/var/lib/postgresql/data" }, "pg mounts pgdata at the data directory"),
            rule("command_succeeds", { command: "docker exec pg psql -U postgres -tAc \"select body from notes\" | grep -qx survives" }, "The notes table contains the 'survives' row", "If pg was just started, wait a few seconds for PostgreSQL to accept connections."),
          ],
        },
      ],
      skills: ["storage", "databases"],
    },
    {
      slug: "bind-mounts",
      title: "Configure bind mounts",
      difficulty: "EASY",
      stage: "INTERMEDIATE",
      estimatedMinutes: 10,
      objective: "Serve live-editable files from the host.",
      conceptMd: "Bind mounts map a host path into the container; changes are visible immediately on both sides.",
      instructionsMd: `
1. Run \`nginx:alpine\` as **devsite** on port **8084**, bind-mounting \`/root/lab/site\` **read-only** at \`/usr/share/nginx/html\`.
2. Without restarting the container, edit \`/root/lab/site/index.html\` so the page contains \`Live reload works\`.
`,
      environment: { files: { "site/index.html": "<h1>Initial version</h1>\n" } },
      tasks: [
        {
          title: "Read-only bind mount",
          description: "devsite mounts the site directory read-only.",
          rules: [rule("container_mount", { name: "devsite", type: "bind", source: "/root/lab/site", destination: "/usr/share/nginx/html", readOnly: true }, "/root/lab/site is bind-mounted read-only")],
        },
        { title: "Live edit", description: "The edited page is served.", rules: [rule("http_ok", { url: "http://localhost:8084", contains: "Live reload works" }, "localhost:8084 serves the edited page")] },
      ],
      skills: ["storage"],
    },
    {
      slug: "share-backup-restore",
      title: "Share, back up and restore volumes",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 15,
      objective: "Move volume data safely with archive containers.",
      conceptMd: "A throwaway container can mount a volume and a host directory at the same time.",
      instructionsMd: `
The volume **shared** already contains \`report.txt\`.

1. Back it up to \`/root/lab/backup/shared.tar.gz\`.
2. Create a new volume **shared-restored** and restore the archive into it.
3. Run a tmpfs exercise: start \`alpine:3.20\` as **scratchpad** (\`sleep infinity\`) with a tmpfs at \`/cache\`.
`,
      environment: { setup: "mkdir -p /root/lab/backup\ndocker volume create shared >/dev/null\ndocker run --rm -v shared:/d alpine:3.20 sh -c 'echo \"Q3 revenue report\" > /d/report.txt'" },
      tasks: [
        { title: "Backup", description: "The archive exists.", rules: [rule("command_succeeds", { command: "tar tzf /root/lab/backup/shared.tar.gz | grep -q report.txt" }, "shared.tar.gz contains report.txt")] },
        { title: "Restore", description: "shared-restored has the report.", rules: [rule("volume_file_contains", { volume: "shared-restored", path: "report.txt", text: "Q3 revenue report" }, "shared-restored contains report.txt")] },
        { title: "tmpfs", description: "scratchpad has a tmpfs at /cache.", rules: [rule("container_mount", { name: "scratchpad", type: "tmpfs", destination: "/cache" }, "scratchpad has a tmpfs mount at /cache")] },
      ],
      skills: ["storage"],
    },
  ],
};
