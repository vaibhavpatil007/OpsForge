import { rule, type ModuleSpec } from "../types";

const MB = 1024 * 1024;

export const level2: ModuleSpec = {
  slug: "docker-images",
  title: "Docker Images",
  summary: "How images are built from layers, how to write Dockerfiles, optimize them and move them through registries.",
  stage: "BEGINNER",
  levelNumber: 2,
  topics: [
    "Image architecture", "Image layers", "Image lifecycle", "Pulling images", "Listing images",
    "Removing images", "Image tagging", "Building custom images", "Dockerfile fundamentals",
    "Build context", "Build cache", "Multi-stage builds", "Image optimization", "Image registries",
    "Pushing and pulling custom images",
  ],
  lessons: [
    {
      slug: "image-layers",
      title: "Images, layers and tags",
      estimatedMinutes: 7,
      contentMd: `
## An image is a stack of read-only layers
Each filesystem-changing Dockerfile instruction (\`RUN\`, \`COPY\`, \`ADD\`) produces a layer. Layers are content-addressed (sha256) and shared between images, so ten images based on \`alpine:3.20\` store Alpine once.

When a container starts, Docker adds a thin **writable layer** on top. Deleting the container deletes that layer – which is why data inside containers is not persistent.

~~~bash
docker image history nginx:alpine     # the layers and the instruction that made each
docker image inspect nginx:alpine     # config: Cmd, Entrypoint, Env, ExposedPorts, User…
~~~

## Names and tags
\`registry/namespace/repository:tag\` – e.g. \`ghcr.io/acme/api:1.4.2\`. Omitted parts default to \`docker.io\`, \`library\` and \`latest\`.

A tag is a **movable pointer**; a digest (\`@sha256:…\`) is immutable. Production deployments should pin versions (or digests), never \`latest\`.

~~~bash
docker pull alpine:3.20
docker tag alpine:3.20 mycompany/base:1.0    # new name, same image ID
docker image ls
docker image rm busybox                      # removes the tag; layers go when unreferenced
docker image prune                           # remove dangling images
~~~
`,
    },
    {
      slug: "dockerfile-fundamentals",
      title: "Dockerfile fundamentals, build context and cache",
      estimatedMinutes: 9,
      contentMd: `
## Core instructions
| Instruction | Purpose |
|---|---|
| \`FROM\` | base image – every build starts here |
| \`WORKDIR\` | set (and create) the working directory |
| \`COPY\` | copy files from the **build context** |
| \`RUN\` | execute a command at build time, producing a layer |
| \`ENV\` / \`ARG\` | runtime env vars / build-time variables |
| \`EXPOSE\` | document the listening port (does not publish it) |
| \`USER\` | user for subsequent instructions and the container |
| \`CMD\` / \`ENTRYPOINT\` | what runs when the container starts |

## Build context
\`docker build -t app:1.0 .\` – the final \`.\` is the context: the directory sent to the builder. \`COPY\` can only read from it. Use a \`.dockerignore\` to keep \`node_modules\`, \`.git\` and secrets out of it.

## Build cache
Layers are reused until an instruction (or the files it copies) changes; everything after a change is rebuilt. So order instructions from least to most frequently changing:

~~~dockerfile
FROM node:20-alpine
WORKDIR /app
COPY package*.json ./        # changes rarely → dependency layer stays cached
RUN npm ci --omit=dev
COPY . .                     # changes often → only this layer and later rebuild
CMD ["node", "server.js"]
~~~

## CMD vs ENTRYPOINT
Use the exec (JSON array) form so your process is PID 1 and receives signals. \`ENTRYPOINT\` is the fixed executable, \`CMD\` its default arguments.
`,
    },
    {
      slug: "multistage-optimization",
      title: "Multi-stage builds and image optimization",
      estimatedMinutes: 8,
      contentMd: `
## Why images get big
Compilers, package caches, build tools and test fixtures end up in the final image even though production never uses them.

## Multi-stage builds
~~~dockerfile
FROM golang:1.22-alpine AS build
WORKDIR /src
COPY . .
RUN CGO_ENABLED=0 go build -o /out/app .

FROM alpine:3.20
COPY --from=build /out/app /usr/local/bin/app
USER 65534
ENTRYPOINT ["app"]
~~~
Only the last stage becomes the image. The Go toolchain (~250 MB) stays behind.

## Optimization checklist
- Start from a small base (\`-alpine\`, \`-slim\`, distroless, \`scratch\` for static binaries).
- Combine install + cleanup in one \`RUN\` (\`apk add --no-cache\`, \`rm -rf /var/lib/apt/lists/*\`).
- Install only production dependencies.
- Keep the build context small with \`.dockerignore\`.
- Inspect with \`docker image ls\` and \`docker history\`.
`,
    },
    {
      slug: "registries",
      title: "Registries: pushing and pulling your images",
      estimatedMinutes: 5,
      contentMd: `
A registry stores repositories of tagged images. To push, the image name must start with the registry host:

~~~bash
docker run -d --name registry -p 5000:5000 registry:2       # a private registry
docker tag myapp:1.0 localhost:5000/team/myapp:1.0
docker push localhost:5000/team/myapp:1.0
curl -s localhost:5000/v2/team/myapp/tags/list              # the Registry HTTP API
~~~

For Docker Hub, GHCR or ECR you authenticate first with \`docker login <registry>\`. In CI, use short-lived tokens, never personal passwords.
`,
    },
  ],
  labs: [
    {
      slug: "pull-tag-remove-images",
      title: "Pull, tag and remove images",
      difficulty: "EASY",
      stage: "BEGINNER",
      estimatedMinutes: 10,
      objective: "Manage the local image store.",
      conceptMd: "Images are pulled from a registry into the engine's local store. Tags are names pointing at image IDs.",
      instructionsMd: `
1. Pull \`alpine:3.20\` and \`nginx:1.27-alpine\`.
2. Tag \`alpine:3.20\` as \`mybase:1.0\`. Compare the IMAGE ID of both in \`docker image ls\`.
3. Your environment contains a \`busybox\` image nobody needs. Remove it.
`,
      environment: { setup: "docker pull -q busybox:latest >/dev/null" },
      tasks: [
        {
          title: "Pull images",
          description: "alpine:3.20 and nginx:1.27-alpine are present locally.",
          rules: [
            rule("image_exists", { ref: "alpine:3.20" }, "alpine:3.20 is present"),
            rule("image_exists", { ref: "nginx:1.27-alpine" }, "nginx:1.27-alpine is present"),
          ],
        },
        { title: "Tag an image", description: "mybase:1.0 points to alpine:3.20.", rules: [rule("command_succeeds", { command: "[ \"$(docker image inspect -f '{{.Id}}' mybase:1.0)\" = \"$(docker image inspect -f '{{.Id}}' alpine:3.20)\" ]" }, "mybase:1.0 has the same image ID as alpine:3.20", "Use docker tag SOURCE TARGET.")] },
        { title: "Remove busybox", description: "No busybox image remains.", rules: [rule("image_absent", { ref: "busybox:latest" }, "busybox is removed")] },
      ],
      skills: ["images"],
    },
    {
      slug: "first-dockerfile",
      title: "Create your first Dockerfile",
      difficulty: "EASY",
      stage: "BEGINNER",
      estimatedMinutes: 12,
      objective: "Write a Dockerfile, build it into an image and run it.",
      conceptMd: "A Dockerfile is a recipe; `docker build` turns it into an image using the files in the build context.",
      instructionsMd: `
1. In \`/root/lab/hello\`, create a \`Dockerfile\` based on \`alpine:3.20\` whose default command prints \`Hello from DockerLab\`.
2. Build it as \`hello-app:1.0\`.
3. Run it with \`docker run --rm hello-app:1.0\`.

Use the **Editor** tab or \`vim\`/\`nano\` in the terminal.
`,
      environment: { setup: "mkdir -p /root/lab/hello" },
      tasks: [
        { title: "Write the Dockerfile", description: "/root/lab/hello/Dockerfile exists and starts FROM alpine.", rules: [rule("file_contains", { path: "/root/lab/hello/Dockerfile", pattern: "^FROM\\s+alpine", flags: "im" }, "Dockerfile starts FROM alpine")] },
        {
          title: "Build and run",
          description: "hello-app:1.0 prints the greeting by default.",
          rules: [
            rule("image_exists", { ref: "hello-app:1.0" }, "hello-app:1.0 exists", "docker build -t hello-app:1.0 /root/lab/hello"),
            rule("command_succeeds", { command: "docker run --rm hello-app:1.0 | grep -q 'Hello from DockerLab'" }, "Running hello-app:1.0 prints the greeting", "Set a default command with CMD."),
          ],
        },
      ],
      skills: ["dockerfile", "images"],
    },
    {
      slug: "custom-nginx-image",
      title: "Build a custom Nginx image",
      difficulty: "EASY",
      stage: "BEGINNER",
      estimatedMinutes: 12,
      objective: "Bake static content into an image with COPY.",
      conceptMd: "COPY places files from the build context into the image at build time – the content ships with the image.",
      instructionsMd: `
\`/root/lab/site/index.html\` contains a page. Build an image \`my-nginx:1.0\` from \`nginx:alpine\` that serves this page, then run it as **site** on host port **8081**.
`,
      environment: {
        files: {
          "site/index.html": "<!doctype html>\n<html><head><title>DockerLab</title></head>\n<body><h1>DockerLab Custom Site</h1><p>Served from my own image.</p></body></html>\n",
        },
      },
      tasks: [
        { title: "Build my-nginx:1.0", description: "Image contains the page at Nginx's web root.", rules: [rule("command_succeeds", { command: "docker run --rm my-nginx:1.0 cat /usr/share/nginx/html/index.html | grep -q 'DockerLab Custom Site'" }, "my-nginx:1.0 contains the custom index.html", "COPY index.html /usr/share/nginx/html/index.html")] },
        {
          title: "Run it",
          description: "Container `site` serves the page on 8081.",
          rules: [
            rule("container_image", { name: "site", image: "my-nginx:1.0" }, "\"site\" runs my-nginx:1.0"),
            rule("http_ok", { url: "http://localhost:8081", contains: "DockerLab Custom Site" }, "http://localhost:8081 serves the custom page"),
          ],
        },
      ],
      skills: ["dockerfile", "images"],
    },
    {
      slug: "node-app-image",
      title: "Build a Node.js application image",
      difficulty: "MEDIUM",
      stage: "BEGINNER",
      estimatedMinutes: 15,
      objective: "Containerize a real Node.js service with a cache-friendly Dockerfile.",
      conceptMd: "Copy dependency manifests before source code so dependency layers stay cached across code changes.",
      instructionsMd: `
\`/root/lab/node-app\` contains a small Node.js HTTP service listening on port 3000 with a \`/health\` endpoint.

1. Write a Dockerfile using \`node:20-alpine\`. Copy \`package.json\` first, then the source.
2. Add a \`.dockerignore\` that excludes \`node_modules\` and \`.git\`.
3. Build \`node-app:1.0\` and run it as **node-api** on host port **3000**.
`,
      environment: {
        files: {
          "node-app/package.json": JSON.stringify({ name: "node-app", version: "1.0.0", main: "server.js", scripts: { start: "node server.js" } }, null, 2) + "\n",
          "node-app/server.js": `const http = require("http");
const port = process.env.PORT || 3000;
http
  .createServer((req, res) => {
    if (req.url === "/health") {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({ status: "ok", uptime: process.uptime() }));
    }
    res.writeHead(200, { "content-type": "text/plain" });
    res.end("node-app running in a container\\n");
  })
  .listen(port, () => console.log("listening on " + port));
`,
        },
      },
      tasks: [
        {
          title: "Dockerfile and .dockerignore",
          description: "Both files exist and the Dockerfile uses node:20-alpine.",
          rules: [
            rule("file_contains", { path: "/root/lab/node-app/Dockerfile", pattern: "FROM\\s+node:20-alpine", flags: "i" }, "Dockerfile uses node:20-alpine"),
            rule("file_contains", { path: "/root/lab/node-app/.dockerignore", pattern: "node_modules" }, ".dockerignore excludes node_modules"),
          ],
        },
        {
          title: "Run the service",
          description: "node-api answers /health on port 3000.",
          rules: [
            rule("image_exists", { ref: "node-app:1.0" }, "node-app:1.0 exists"),
            rule("container_running", { name: "node-api" }, "node-api is running"),
            rule("http_ok", { url: "http://localhost:3000/health", contains: "ok" }, "/health answers on port 3000"),
          ],
        },
      ],
      skills: ["dockerfile", "images"],
    },
    {
      slug: "multistage-build",
      title: "Implement a multi-stage build",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 20,
      objective: "Shrink a compiled application image by separating build and runtime stages.",
      conceptMd: "Only the final stage of a multi-stage Dockerfile ships. Build tools stay in earlier stages.",
      instructionsMd: `
\`/root/lab/go-app\` contains a Go program and \`Dockerfile.fat\`, which ships the whole Go toolchain (build it to see: ~300 MB).

1. Write \`/root/lab/go-app/Dockerfile\` as a **multi-stage** build: compile in \`golang:1.22-alpine\`, run from a minimal base.
2. Build it as \`go-app:slim\`. It must be **under 30 MB** and still print \`ok\` when run.
`,
      environment: {
        files: {
          "go-app/go.mod": "module example.com/goapp\n\ngo 1.22\n",
          "go-app/main.go": `package main

import "fmt"

func main() {
	fmt.Println("ok")
}
`,
          "go-app/Dockerfile.fat": "FROM golang:1.22\nWORKDIR /src\nCOPY . .\nRUN go build -o app .\nCMD [\"./app\"]\n",
        },
      },
      tasks: [
        { title: "Multi-stage Dockerfile", description: "The Dockerfile has at least two FROM stages.", rules: [rule("file_contains", { path: "/root/lab/go-app/Dockerfile", pattern: "FROM[\\s\\S]+FROM", flags: "i" }, "Dockerfile has more than one stage")] },
        {
          title: "Slim image",
          description: "go-app:slim is under 30 MB and works.",
          rules: [
            rule("image_size_max", { ref: "go-app:slim", bytes: 30 * MB }, "go-app:slim is smaller than 30 MB", "Copy only the compiled binary into a small base such as alpine or scratch. Build with CGO_ENABLED=0 for scratch."),
            rule("command_succeeds", { command: "docker run --rm go-app:slim | grep -qx ok" }, "go-app:slim prints ok"),
          ],
        },
      ],
      skills: ["dockerfile", "image-optimization"],
    },
    {
      slug: "debug-image-build",
      title: "Debug a failing image build",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 15,
      objective: "Read build errors, understand the build context and fix a broken build.",
      conceptMd: "Build failures come from Dockerfile syntax, missing files in the context (often .dockerignore) or failing RUN commands. The error output tells you which step failed.",
      instructionsMd: `
\`/root/lab/broken-build\` contains a Dockerfile that does not build. Run \`docker build -t fixed-app:1.0 .\` in that directory, read the errors and fix **every** problem. The finished image must print \`build fixed\` when run.

Do not delete \`.dockerignore\` – fix it so it only ignores what it should.
`,
      environment: {
        files: {
          "broken-build/Dockerfile": "FORM alpine:3.20\nWORKDIR /app\nCOPY run.sh /app/run.sh\nRUN chmod +x /app/run.sh\nCMD [\"/app/run.sh\"]\n",
          "broken-build/run.sh": "#!/bin/sh\necho \"build fixed\"\n",
          "broken-build/.dockerignore": "*.sh\n.git\nnode_modules\n",
        },
      },
      tasks: [
        {
          title: "Fix the build",
          description: "fixed-app:1.0 builds and prints `build fixed`.",
          hint: "There are two separate problems. The second only appears after you fix the first.",
          rules: [
            rule("image_exists", { ref: "fixed-app:1.0" }, "fixed-app:1.0 was built"),
            rule("command_succeeds", { command: "docker run --rm fixed-app:1.0 | grep -q 'build fixed'" }, "fixed-app:1.0 prints build fixed"),
            rule("file_exists", { path: "/root/lab/broken-build/.dockerignore" }, ".dockerignore still exists"),
          ],
        },
      ],
      skills: ["dockerfile", "troubleshooting"],
    },
    {
      slug: "push-to-registry",
      title: "Push an image to a registry",
      difficulty: "MEDIUM",
      stage: "INTERMEDIATE",
      estimatedMinutes: 12,
      objective: "Run a private registry and push a correctly named image to it.",
      conceptMd: "The registry host is part of the image name. `docker push` sends the layers the registry doesn't have yet.",
      instructionsMd: `
1. Run a private registry (\`registry:2\`) as a container named **registry** on port **5000**.
2. Push \`alpine:3.20\` to it as repository \`team/alpine\` with tag \`3.20\`.
3. Confirm with \`curl -s localhost:5000/v2/team/alpine/tags/list\`.
`,
      tasks: [
        { title: "Run the registry", description: "Container `registry` is running.", rules: [rule("container_running", { name: "registry" }, "registry is running"), rule("container_port", { name: "registry", containerPort: 5000, hostPort: 5000 }, "registry is published on 5000")] },
        { title: "Push the image", description: "team/alpine:3.20 is in the registry.", rules: [rule("registry_has_tag", { registry: "localhost:5000", repository: "team/alpine", tag: "3.20" }, "localhost:5000 serves team/alpine:3.20", "Tag the image as localhost:5000/team/alpine:3.20 before pushing.")] },
      ],
      skills: ["images", "registries"],
    },
  ],
};
