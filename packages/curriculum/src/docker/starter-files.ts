/**
 * Starter source code written into lab environments. Kept small and readable –
 * learners are expected to open and understand it.
 */

/** Node.js + MongoDB notes API (uses the official mongodb driver). */
export function notesApiFiles(dir: string): Record<string, string> {
  return {
    [`${dir}/package.json`]: JSON.stringify(
      { name: "notes-api", version: "1.0.0", main: "server.js", scripts: { start: "node server.js" }, dependencies: { mongodb: "^6.10.0" } },
      null,
      2,
    ) + "\n",
    [`${dir}/server.js`]: `const http = require("http");
const { MongoClient } = require("mongodb");

const url = process.env.MONGO_URL || "mongodb://localhost:27017/notes";
const client = new MongoClient(url, { serverSelectionTimeoutMS: 2000 });
let connected = false;

async function connect() {
  try {
    await client.connect();
    connected = true;
    console.log("connected to", url);
  } catch (err) {
    console.error("mongo connection failed:", err.message, "- retrying in 3s");
    setTimeout(connect, 3000);
  }
}
connect();

function send(res, status, body) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

http
  .createServer(async (req, res) => {
    try {
      if (req.url === "/health") {
        if (!connected) return send(res, 503, { status: "degraded", db: "down" });
        await client.db().command({ ping: 1 });
        return send(res, 200, { status: "ok", db: "up" });
      }
      if (req.url === "/notes" && req.method === "GET") {
        return send(res, 200, await client.db().collection("notes").find().limit(50).toArray());
      }
      if (req.url === "/notes" && req.method === "POST") {
        let body = "";
        req.on("data", (c) => (body += c));
        req.on("end", async () => {
          const doc = { text: body || "empty", createdAt: new Date() };
          await client.db().collection("notes").insertOne(doc);
          send(res, 201, doc);
        });
        return;
      }
      send(res, 404, { error: "not found" });
    } catch (err) {
      send(res, 500, { error: err.message });
    }
  })
  .listen(3000, () => console.log("notes api on :3000"));
`,
    [`${dir}/Dockerfile`]: `FROM node:20-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY server.js ./
USER node
EXPOSE 3000
CMD ["node", "server.js"]
`,
    [`${dir}/.dockerignore`]: "node_modules\n.git\n",
  };
}

/**
 * Zero-dependency Node.js API whose /health checks TCP reachability of a
 * dependency (DB_HOST:DB_PORT). Used in troubleshooting scenarios.
 */
export function tcpHealthApiFiles(dir: string, serviceName: string, port = 3000): Record<string, string> {
  return {
    [`${dir}/server.js`]: `const http = require("http");
const net = require("net");

const DB_HOST = process.env.DB_HOST || "localhost";
const DB_PORT = Number(process.env.DB_PORT || 6379);

function checkDb() {
  return new Promise((resolve) => {
    const socket = net.connect({ host: DB_HOST, port: DB_PORT, timeout: 1500 });
    socket.on("connect", () => { socket.destroy(); resolve(true); });
    socket.on("timeout", () => { socket.destroy(); resolve(false); });
    socket.on("error", (err) => { console.error("db check failed:", DB_HOST + ":" + DB_PORT, err.code); resolve(false); });
  });
}

http
  .createServer(async (req, res) => {
    if (req.url === "/health") {
      const up = await checkDb();
      res.writeHead(up ? 200 : 503, { "content-type": "application/json" });
      return res.end(JSON.stringify({ service: "${serviceName}", db: up ? "up" : "down", target: DB_HOST + ":" + DB_PORT }));
    }
    res.writeHead(200, { "content-type": "text/plain" });
    res.end("${serviceName} ok\\n");
  })
  .listen(${port}, () => console.log("${serviceName} listening on ${port}, db=" + DB_HOST + ":" + DB_PORT));
`,
    [`${dir}/Dockerfile`]: `FROM node:20-alpine
WORKDIR /app
COPY server.js ./
USER node
EXPOSE ${port}
CMD ["node", "server.js"]
`,
  };
}
