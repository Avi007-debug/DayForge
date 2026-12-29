// `npm run test:e2e` passes --build, which builds into .next-e2e first. Without it, the last build is reused.
// Starts the app with a throwaway database plus stand-ins for the AI and phone services, then runs both suites together.
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { createServer as createSocketServer } from "node:net";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { api } from "./api.mjs";
import { ui } from "./ui.mjs";

const NEXT = "node_modules/next/dist/bin/next";
if (process.argv.includes("--build")) {
  const built = spawnSync(process.execPath, [NEXT, "build"], { stdio: "inherit", env: { ...process.env, NEXT_DIST_DIR: ".next-e2e" } });
  if (built.status !== 0) process.exit(built.status ?? 1);
}
const PORT = Number(process.env.E2E_PORT || 3177), MOCK = PORT + 1;
const dir = mkdtempSync(path.join(tmpdir(), "dayforge-e2e-"));
export const mock = { gemini: "limit", groqReply: null, calls: [], twilio: [], mails: [] };
const server = createServer(async (req, res) => {
  let body = ""; for await (const c of req) body += c;
  const send = (code, data) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(data)); };
  mock.calls.push({ url: req.url, auth: req.headers.authorization ?? req.headers["x-goog-api-key"], body });
  if (req.headers["x-goog-api-key"] === "wrong-key") return send(400, { error: { message: "API key not valid" } });
  if (req.url.startsWith("/gemini/models?")) return send(200, { models: [{ name: "models/gemini-flash-latest", supportedGenerationMethods: ["generateContent"] }] });
  if (req.url.startsWith("/gemini")) return send(429, { error: "slow down" });
  if (req.url === "/groq/models") return send(200, { data: [{ id: "whisper-x" }, { id: "llama-3.3-70b-versatile" }] });
  if (req.url === "/groq/chat/completions") return send(200, { choices: [{ message: { content: mock.groqReply } }] });
  if (req.url === "/ollama/api/tags") return send(200, { models: [{ name: "huge:400b", size: 4e11 }, { name: "small:3b", size: 2e9 }, { name: "mid:8b", size: 5e9 }, { name: "nomic-embed", size: 3e8 }] });
  if (req.url === "/ollama/api/show") return send(200, { capabilities: body.includes("embed") ? ["embedding"] : ["completion"] });
  if (req.url === "/ollama/api/chat") return send(500, {});
  if (req.url.includes("/Calls.json")) { mock.twilio.push(new URLSearchParams(body)); return send(201, {}); }
  send(404, {});
}).listen(MOCK);

// Just enough SMTP to receive a message.
const smtp = createSocketServer((s) => {
  let data = null, buffer = "";
  s.on("error", () => {}); s.write("220 mock\r\n");
  s.on("data", (d) => {
    buffer += d;
    for (let i; (i = buffer.indexOf("\r\n")) >= 0; ) {
      const line = buffer.slice(0, i); buffer = buffer.slice(i + 2);
      if (data !== null) { if (line === ".") { mock.mails.push(data); data = null; s.write("250 ok\r\n"); } else data += `${line}\n`; }
      else if (/^EHLO/i.test(line)) s.write("250-mock\r\n250 AUTH PLAIN\r\n");
      else if (/^AUTH/i.test(line)) s.write("235 ok\r\n");
      else if (/^DATA/i.test(line)) { data = ""; s.write("354 go\r\n"); }
      else if (/^QUIT/i.test(line)) s.end("221 bye\r\n");
      else s.write("250 ok\r\n");
    }
  });
}).listen(PORT + 2, "127.0.0.1");

const m = `http://127.0.0.1:${MOCK}`, base = `http://localhost:${PORT}`;
const app = spawn(process.execPath, [NEXT, "start", "-p", String(PORT)], {
  env: { ...process.env, NEXT_DIST_DIR: ".next-e2e", DATABASE_URL: process.env.E2E_DATABASE_URL || "", PGLITE_DIR: path.join(dir, "pg"), APP_URL: base, CRON_SECRET: "e2e-secret", OLLAMA_URL: `${m}/ollama`, GEMINI_BASE_URL: `${m}/gemini`, GROQ_BASE_URL: `${m}/groq`, TWILIO_BASE_URL: m, TWILIO_ACCOUNT_SID: "AC1", TWILIO_AUTH_TOKEN: "t", TWILIO_FROM_NUMBER: "+15550001111", SMTP_HOST: "127.0.0.1", SMTP_PORT: String(PORT + 2), SMTP_USER: "app@example.com", SMTP_PASS: "x" },
});
let log = ""; app.stdout.on("data", (d) => (log += d)); app.stderr.on("data", (d) => (log += d));
let failed = 0;
const check = (suite) => (name, ok, detail) => { if (!ok) failed++; console.log(`${ok ? "ok  " : "FAIL"} ${suite}: ${name}${ok ? "" : `  ${JSON.stringify(detail)?.slice(0, 600)}`}`); };
try {
  for (let i = 0; i < 100; i++) { if (await fetch(`${base}/login`).then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 150)); }
  const only = process.argv.slice(2).find((a) => !a.startsWith("--"));
  const results = await Promise.allSettled([only !== "ui" && api(base, mock, check("api")), only !== "api" && ui(base, check("ui"), mock)]);
  for (const r of results) if (r.status === "rejected") { failed++; console.error("FAIL suite crashed:", r.reason); }
} finally { app.kill(); server.close(); smtp.close(); await new Promise((r) => setTimeout(r, 300)); rmSync(dir, { recursive: true, force: true }); }
const errors = log.split("\n").filter((l) => /error|⨯/i.test(l) && !/Push failed/.test(l));
if (errors.length) { failed++; console.log("Server errors:\n" + errors.slice(0, 15).join("\n")); }
console.log(failed ? `${failed} failed` : "All end-to-end checks passed");
process.exit(failed ? 1 : 0);
