// Runs the alert engine on your machine: real maps and place search, but donor waves go to the local database.
// Usage: AWS_PROFILE=... AWS_REGION=ap-south-1 node engine/local.mjs   (reads ENGINE_SECRET and the port from .env.local)
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
const env = Object.fromEntries(readFileSync(".env.local", "utf8").split("\n").filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
Object.assign(process.env, { ENGINE_SECRET: env.ENGINE_SECRET, AMPLIFY_BACKEND_URL: process.env.LOCAL_BACKEND ?? "http://localhost:3101", SITE_URL: "http://localhost:3000", ALERTS_ON: "false" });
process.env.LOCAL = "1"; process.env.PORT = "8090"; process.env.HOST = "127.0.0.1";
await import("./voice-dist/app.js");
const { handler: api } = await import("./dist/api.mjs"), { handler: step } = await import("./dist/step.mjs");
createServer(async (req, res) => {
  let body = ""; for await (const c of req) body += c;
  try {
    const op = JSON.parse(body);
    const out = op.op === "voice" ? { statusCode: 200, body: JSON.stringify({ url: "ws://localhost:8090/ws" }) } : op.op === "start" ? { statusCode: 200, body: JSON.stringify(await step({ requestId: op.requestId })) } : await api({ body, headers: req.headers });
    res.writeHead(out.statusCode, { "content-type": "application/json" }).end(out.body);
  } catch (e) { console.error(e); res.writeHead(500).end("{}"); }
}).listen(Number(new URL(env.ENGINE_URL).port), "127.0.0.1", () => console.log("engine ready"));
