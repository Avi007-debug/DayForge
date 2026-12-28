// Demo mode only. Creates two demo accounts through the public API of a running app: npm run seed:demo
import { randomBytes } from "node:crypto";
const base = process.env.APP_URL || "http://localhost:3000";
const password = randomBytes(9).toString("base64url");
const tag = randomBytes(2).toString("hex");
async function account(name) {
  let cookie = "";
  const call = async (path, method = "GET", body) => {
    const r = await fetch(base + path, { method, headers: { "content-type": "application/json", cookie }, body: body && JSON.stringify(body) });
    const set = r.headers.get("set-cookie"); if (set) cookie = set.split(";")[0];
    const d = await r.json(); if (!r.ok) throw new Error(`${path}: ${d.error}`); return d;
  };
  const email = `${name.toLowerCase()}.${tag}@example.com`;
  await call("/api/auth/signup", "POST", { name, email, password, timezone: "Asia/Kolkata" });
  await call("/api/me", "PATCH", { targetCtc: "20", onboarded: true });
  return { call, email };
}
const [a, b] = [await account("Asha"), await account("Ravi")];
const p = await a.call("/api/sprints/preview", "POST", { prompt: "CSES 1-15 questions\nSystem Design 31-40\n2 VC" });
await a.call("/api/sprints/apply", "POST", { draftId: p.draftId });
await a.call("/api/tasks/quick", "POST", { text: "Review today's notes today at 9 PM" });
const g = await a.call("/api/groups", "POST", { name: "DSA Grind", description: "Ten problems a day" });
const { inviteCode } = await a.call(`/api/groups/${g.id}`);
await b.call("/api/groups/join", "POST", { code: inviteCode });
await a.call(`/api/groups/${g.id}/tasks`, "POST", { title: "Complete 10 Binary Search questions", description: "", category: "dsa", dueAt: new Date(Date.now() + 864e5).toISOString(), remindAt: null });
console.log(`Demo accounts: ${a.email} and ${b.email}\nPassword for both: ${password}`);
