import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
const SHOTS = process.env.SHOTS;
/** Two independent flows, each with its own account, side by side. */
export async function ui(base, ok, mock) {
  const browser = await chromium.launch({ channel: "chrome" });
  // E2E_FLOW=planning runs one flow alone.
  const flows = [[planning, "planning"], [alarmsAndGroups, "alarms and groups"], [offlineUse, "offline"]].filter(([, name]) => !process.env.E2E_FLOW || process.env.E2E_FLOW === name);
  try { await Promise.all(flows.map(([flow, name]) => run(browser, base, ok, flow, name, mock))); } finally { await browser.close(); }
}
async function run(browser, base, ok, flow, name, mock) {
  const context = await browser.newContext({ viewport: { width: 1360, height: 860 }, timezoneId: "Asia/Kolkata", colorScheme: "light" });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  // Chrome with managed policies can hold a page for about 20 seconds while it checks the address.
  page.setDefaultNavigationTimeout(45_000);
  const problems = [];
  const pending = new Map();
  page.on("request", (r) => pending.set(r, Date.now()));
  for (const e of ["requestfinished", "requestfailed"]) page.on(e, (r) => pending.delete(r));
  page.on("console", (m) => m.type() === "error" && !/401|409/.test(m.text()) && problems.push(m.text().slice(0, 300)));
  page.on("pageerror", (e) => problems.push(String(e).slice(0, 300)));
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  const shot = async (n) => { if (SHOTS) { await page.waitForTimeout(300); await page.screenshot({ path: `${SHOTS}/${n}.png` }).catch((e) => console.log(`(no screenshot ${n}: ${String(e).split("\n")[0]})`)); } };
  const button = (n, exact = false) => page.getByRole("button", { name: n, exact }).first();
  try { await flow({ base, ok, page, shot, button, mock, problems }); ok(`${name}: no console errors`, !problems.length, problems); }
  catch (e) { ok(`${name} stopped: ${String(e.stack).split("\n").filter((l) => /Error|waiting|ui\.mjs/.test(l)).slice(0, 5).join(" ")}`, false, { url: page.url(), problems, stuck: [...pending].map(([r, t]) => `${r.method()} ${r.url()} ${Date.now() - t}ms`) }); await shot(`99-${flow.name}`); }
  finally { await context.close(); }
}
async function planning({ base, ok, page, shot, button, mock }) {
  await page.goto(`${base}/`); await page.waitForURL("**/login"); await shot("01-login");
  await page.getByRole("link", { name: "Create an account" }).click();
  await page.getByLabel("Name").fill("Meera Rao"); await page.getByLabel("Email").fill("meera@example.com"); await page.getByLabel("Password").fill("correct-horse");
  await button("Create account").click();
  await page.waitForURL("**/onboarding"); await page.getByLabel("Target package").fill("20"); await shot("02-onboarding");
  await button("Continue").click(); await button("Continue").click();
  await page.getByLabel("Google Gemini API key").fill("wrong-key"); await button("Finish setup").click(); await page.getByText("didn't accept that key").waitFor(); ok("a wrong AI key is caught during setup", true);
  await page.getByLabel("Google Gemini API key").fill("own-gemini-key"); await shot("02-keys"); await button("Finish setup").click(); await page.waitForURL("**/sprint");
  ok("a key added during setup is saved", await page.evaluate(() => fetch("/api/ai").then((r) => r.json()).then((d) => d.keys.gemini === "own" && d.keys.openrouter === "none")));
  await page.waitForURL("**/sprint");
  await page.getByLabel("What do you want to get done?").fill("CSES 1-15 questions\nSystem Design 31-40\n2 VC"); await button("Create plan").click();
  await page.getByRole("button", { name: "Start sprint" }).waitFor(); await shot("03-preview");
  ok("plan preview shows four subtasks", (await page.getByRole("heading", { name: /^Subtask \d/ }).count()) === 4);
  await button("21", true).click().catch(() => page.getByRole("radio", { name: "21" }).click()); await page.getByRole("heading", { name: "Subtask 6" }).waitFor(); ok("changing the length replans", true);
  await page.getByRole("radio", { name: "14" }).click(); await page.getByRole("heading", { name: "Subtask 6" }).waitFor({ state: "detached" });
  await button("Start sprint").click(); await page.getByRole("heading", { name: "Add details with AI" }).waitFor();
  await page.getByLabel("What should change in this sprint?").fill("Add 32 binary search questions and 2 VC also"); await button("Preview changes").click();
  await page.getByRole("dialog").getByText("Added DSA — Binary Search (32 Qs)").waitFor(); await shot("04-update"); await button("Apply changes").click();
  await page.getByText("DSA — Binary Search (32 Qs)").first().waitFor(); await page.getByRole("dialog").waitFor({ state: "detached" }); await shot("05-sprint");
  await button("Add to sprint").click(); await page.getByLabel("Title").fill("Read the CAP paper"); ok("the sprint's own button turns the switch on", await page.getByRole("switch", { name: "Add to sprint" }).isChecked()); await shot("05b-add-to-sprint");
  await page.getByRole("dialog").getByRole("button", { name: "Add task" }).click(); await page.getByRole("dialog").waitFor({ state: "detached" }); await page.getByText("Read the CAP paper").first().waitFor();
  await page.goto(`${base}/`);
  await page.getByLabel("Quick add a task").fill("Mock interview today at 11 PM for 45 min"); await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("button", { name: /^Mock interview/ }).waitFor();
  await button("Add to sprint").click(); await page.getByText("Added to your sprint").waitFor(); ok("quick add offers the sprint", await page.evaluate(() => fetch("/api/sprints").then((r) => r.json()).then((d) => d.active.items.some((i) => /^Mock interview/.test(i.title)))));
  await page.getByRole("checkbox", { name: /^Complete/ }).first().click(); await page.getByText("1 day", { exact: true }).waitFor(); await shot("06-today");
  await page.evaluate(async () => { for (const title of ["Revise graphs", "Old mock test"]) await fetch("/api/tasks", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title, date: new Date(Date.now() + 5.5 * 36e5 - 864e5).toISOString().slice(0, 10) }) }); });
  await page.reload(); const missed = page.getByRole("dialog", { name: "2 tasks left from earlier" }); await missed.waitFor(); await shot("06b-missed"); await page.keyboard.press("Escape"); await missed.waitFor({ state: "detached" });
  await page.reload(); await page.getByRole("heading", { name: "Left from earlier days" }).waitFor(); ok("missed work is asked about once a day", await missed.count() === 0);
  await button("Sort these out").click(); await missed.getByRole("checkbox", { name: /Old mock test/ }).click(); await missed.getByRole("button", { name: "Move to today" }).click(); await missed.waitFor({ state: "detached" });
  await button("Sort these out").click(); await page.getByRole("button", { name: "Drop" }).click(); await page.getByRole("button", { name: "Delete", exact: true }).click(); await page.getByRole("heading", { name: "Left from earlier days" }).waitFor({ state: "detached" }); await page.getByRole("dialog").waitFor({ state: "detached" });
  ok("missed work can be moved or dropped", await page.getByRole("button", { name: /^Revise graphs/ }).count() === 1 && await page.getByText("Old mock test").count() === 0);
  await button("Start timer for Revise graphs").click(); const timer = page.getByRole("region", { name: "Focus timer" }); await timer.getByText("Revise graphs").waitFor(); await page.goto(`${base}/calendar`); await timer.getByText(/^00:0[1-9]/).waitFor(); await page.goto(`${base}/`); await timer.waitFor(); await shot("06c-timer");
  await timer.getByRole("button", { name: "Done" }).click(); await timer.waitFor({ state: "detached" }); ok("the timer follows you and Done finishes the task", await page.getByRole("checkbox", { name: "Complete Revise graphs" }).isChecked());
  await page.goto(`${base}/review`); await page.getByText(/of \d+ planned tasks? done/).waitFor(); await page.getByRole("progressbar", { name: /Miscellaneous/ }).waitFor(); await shot("06d-review"); await page.goto(`${base}/`); await page.locator("blockquote").waitFor();
  const messages = new Set([await page.locator("blockquote").innerText()]); for (let i = 0; i < 8; i++) { const next = page.waitForResponse((r) => r.url().endsWith("/api/quote") && r.request().method() === "POST"); await button("New message").click(); messages.add((await (await next).json()).quote.text); await page.getByRole("button", { name: "New message", disabled: false }).waitFor(); }
  ok("every new message is different", messages.size === 9, [...messages]);
  ok("dates read dd/mm/yy", /, \d\d\/\d\d\/\d\d$/.test(await page.getByRole("banner").getByText(/day, /).first().innerText()));
  await button("Add task").click(); const when = page.getByRole("dialog").getByLabel("Date", { exact: true }); ok("the date box shows dd/mm/yy", /^\d\d\/\d\d\/\d\d$/.test(await when.inputValue())); await when.fill("31/02/27"); await page.getByLabel("Title").fill("Typed date"); await shot("06e-date"); await page.getByRole("dialog").getByRole("button", { name: "Add task" }).click();
  ok("a date that doesn't exist is refused", await when.evaluate((e) => !e.checkValidity())); await when.fill("5/1/27"); const made = page.waitForResponse((r) => r.url().endsWith("/api/tasks") && r.request().method() === "POST"); await page.getByRole("dialog").getByRole("button", { name: "Add task" }).click(); ok("a typed date is saved day first", (await (await made).json()).date === "2027-01-05"); await page.getByRole("dialog").waitFor({ state: "detached" });
  ok("quote names the target package", /₹20 LPA/.test(await page.locator("blockquote").innerText()));

  await page.goto(`${base}/calendar`); const ev = page.locator(".fc-daygrid-event", { hasText: /CSES|System|VC|Binary/ }).last(); await ev.waitFor(); await shot("07-week");
  // Drag an untimed task onto another day.
  const box = await ev.boundingBox(); const cells = page.locator(".fc-daygrid-day"); const from = await ev.evaluate((el) => el.closest("[data-date]").dataset.date); const n = await cells.count();
  let target; for (let i = 0; i < n; i++) if ((await cells.nth(i).getAttribute("data-date")) !== from) { target = cells.nth(i); break; }
  const to = await target.getAttribute("data-date"), tb = await target.boundingBox();
  const saved = page.waitForResponse((r) => /\/api\/tasks\//.test(r.url()) && r.request().method() === "PATCH");
  await page.mouse.move(box.x + 20, box.y + 8); await page.mouse.down(); await page.mouse.move(tb.x + 30, tb.y + 14, { steps: 12 }); await page.mouse.up();
  const moved = await (await saved).json(); ok("dragging moves a task to another day", moved.date === to, [moved.date, to]);
  await page.waitForTimeout(400);
  const timed = page.locator(".fc-timegrid-event", { hasText: "Mock interview" }); await timed.scrollIntoViewIfNeeded(); await timed.hover();
  const h = await timed.boundingBox(); const saved2 = page.waitForResponse((r) => r.request().method() === "PATCH");
  await page.mouse.move(h.x + h.width / 2, h.y + h.height - 2); await page.mouse.down(); await page.mouse.move(h.x + h.width / 2, h.y + h.height - 20, { steps: 6 }); await page.mouse.up();
  const resized = await (await saved2).json(); ok("resizing changes the duration", resized.durationMinutes < 45 && resized.startTime === "23:00", resized);
  for (const v of ["Month", "Day", "Agenda"]) { await page.getByRole("radio", { name: v }).click(); await page.waitForTimeout(250); await shot(`08-${v.toLowerCase()}`); }
  await button("Switch between light and dark theme").click(); await page.goto(`${base}/`); await page.getByRole("checkbox").first().waitFor();
  ok("dark theme persists", await page.evaluate(() => document.documentElement.classList.contains("dark"))); await shot("14-today-dark");
  await page.goto(`${base}/calendar`); await page.locator(".fc-event").first().waitFor(); await shot("15-week-dark");
  await page.setViewportSize({ width: 390, height: 844 });
  for (const p of ["", "calendar", "sprint", "groups", "reminders", "review", "settings"]) {
    await page.goto(`${base}/${p}`); await page.locator("h1").first().waitFor(); await page.waitForTimeout(500);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); ok(`/${p} fits a phone`, over <= 0, over);
    if (p === "calendar") await button("Switch between light and dark theme").click();
    await shot(`16-m-${p || "today"}`);
  }
  await button("Add task").click(); await page.getByRole("dialog").waitFor(); await shot("17-m-add");
  // Forgotten password, from the sign-in page to being signed in again.
  await page.request.post(`${base}/api/auth/logout`, { headers: { origin: base } }); await page.goto(`${base}/login`); await page.getByRole("link", { name: "Forgot your password?" }).click(); await page.getByRole("heading", { name: "Forgot your password?" }).waitFor();
  await page.getByLabel("Email").fill("meera@example.com"); await button("Send the link").click(); await page.getByRole("heading", { name: "Check your email" }).waitFor();
  const mail = () => mock.mails.find((x) => /To: meera@/.test(x)); for (let i = 0; i < 50 && !mail(); i++) await page.waitForTimeout(100);
  await page.goto(`${base}/reset#${/\/reset#([\w-]+)/.exec(mail().replace(/=\n/g, ""))[1]}`); await shot("18-reset"); await page.getByLabel("New password").fill("a-new-password"); await button("Save and sign in").click();
  await page.getByRole("heading", { name: /Meera/ }).waitFor(); ok("a forgotten password can be reset by email", true);
}
async function alarmsAndGroups({ base, ok, page, shot, button }) {
  await page.goto(`${base}/login`);
  await page.evaluate(async () => {
    const send = (u, method, b) => fetch(u, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
    await send("/api/auth/signup", "POST", { name: "Dev Shah", email: "dev@example.com", password: "correct-horse", timezone: "Asia/Kolkata" });
    await send("/api/me", "PATCH", { targetCtc: "30", onboarded: true });
  });
  // Stands in for YouTube, so that the test needs no internet.
  await page.route("https://www.youtube-nocookie.com/**", (r) => r.fulfill({ contentType: "text/html", body: "<body style='background:#222;color:#fff'>video<script>onmessage=(e)=>{document.body.textContent=e.data}</script>" }));
  await page.goto(`${base}/`); await button("Music").click(); await page.getByRole("button", { name: /^Lo-fi hip hop/ }).click(); await shot("20-music-menu"); await page.keyboard.press("Escape");
  const player = page.getByRole("region", { name: "Music player" }); await player.waitFor(); await page.getByRole("link", { name: "Reminders", exact: true }).first().click(); await page.waitForURL("**/reminders");
  const src = () => player.locator("iframe").getAttribute("src"); ok("music keeps playing on other screens", /embed\/n61ULEU7CO0\?autoplay=1/.test(await src())); await shot("20-music");
  await page.evaluate(() => window.dispatchEvent(new Event("dayforge-pause-music"))); await page.frameLocator("iframe[title*=YouTube]").getByText("pauseVideo").waitFor(); ok("an alarm pauses the music", true);
  await page.getByRole("button", { name: /^Music/ }).first().click(); const own = page.getByLabel("Or play your own"); await own.fill("https://example.com/x"); await page.getByRole("button", { name: "Play", exact: true }).click(); await page.getByText("That isn't a link").waitFor();
  await own.fill("https://youtu.be/jfKfPfyJRdk?si=x"); await page.getByRole("button", { name: "Play", exact: true }).click(); await page.keyboard.press("Escape"); ok("your own link plays", /embed\/jfKfPfyJRdk\?/.test(await src()));
  await page.setViewportSize({ width: 390, height: 844 }); await page.evaluate(() => scrollTo(0, 0)); await shot("20-music-mobile"); await page.setViewportSize({ width: 1360, height: 860 });
  await button("Close music").click(); await player.waitFor({ state: "detached" });
  await page.goto(`${base}/groups`); await button("New group").click(); await page.getByLabel("Name").fill("DSA Grind"); await button("Create group").click();
  await page.waitForURL(/groups\/.+/); await button("Shared task").click(); await page.getByLabel("Title").fill("Complete 10 Binary Search questions"); await button("Add for everyone").click();
  await page.getByRole("checkbox", { name: /I've done/ }).click(); await page.getByText("100% of shared work done").waitFor(); ok("group task completes", true); await shot("09-group");
  await page.getByRole("switch", { name: /Join the leaderboard/ }).click(); await page.getByRole("list").getByText("Dev Shah (you)").last().waitFor(); await shot("09a-board");
  await page.evaluate(async () => { for (const [title, ago] of [["Solve 5 graph problems", 0], ["Mock interview", 1]]) await fetch("/api/tasks", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title, date: new Date(Date.now() + 5.5 * 36e5 - ago * 864e5).toISOString().slice(0, 10) }) }); });
  await page.getByRole("switch", { name: /Show my daily tasks/ }).click(); await button("View what your group sees").click();
  const seen = page.getByRole("dialog"); await seen.getByText("Solve 5 graph problems").waitFor(); await seen.getByText("1 missed").click(); await seen.getByText("Mock interview").waitFor(); await shot("09b-shared-work");
  ok("there is no nudge button for yourself", await seen.getByRole("button", { name: /Nudge/ }).count() === 0);
  ok("shared work is view only", await seen.getByRole("checkbox").count() === 0 && await seen.getByText("Not done yet").isVisible() && await seen.getByText("Missed", { exact: true }).isVisible());
  await page.setViewportSize({ width: 390, height: 844 }); await shot("09c-shared-work-mobile"); ok("shared work fits a phone", await seen.evaluate((e) => e.scrollWidth <= e.clientWidth && e.getBoundingClientRect().width <= innerWidth)); await page.setViewportSize({ width: 1360, height: 860 });
  await page.keyboard.press("Escape"); await seen.waitFor({ state: "detached" }); await page.locator("#share").scrollIntoViewIfNeeded(); await shot("09d-share-switches");
  await page.goto(`${base}/settings`); await page.getByText("Ollama is").or(page.getByText(/Ready, /)).first().waitFor(); await shot("10-settings"); await page.locator("#ai").scrollIntoViewIfNeeded(); await shot("11-ai");

  // An alarm due in the next minute rings on screen.
  await page.goto(`${base}/reminders`); const t = new Date(Date.now() + 5.5 * 36e5 + 60_000).toISOString().slice(11, 16);
  await button("New", true).click(); await page.getByLabel("Time").fill(t); await page.getByLabel("Name").fill("Start DSA"); await shot("12-alarm-form"); await button("Save").click(); await page.getByRole("dialog").waitFor({ state: "detached" });
  await page.getByRole("button", { name: "Dismiss" }).waitFor({ timeout: 75_000 }); await shot("13-ringing"); await button("Dismiss").click(); await page.getByRole("alertdialog").waitFor({ state: "detached" }); ok("alarm rings full screen and can be dismissed", true);

  // The Android app at 1.9, with 1.10 on GitHub.
  const phone = await page.context().browser().newContext({ viewport: { width: 390, height: 844 }, userAgent: "Mozilla/5.0 (Linux; Android 16) DayForgeApp/1.9", storageState: await page.context().storageState() });
  try {
    const release = (v) => phone.route("https://api.github.com/**", (r) => r.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { tag_name: `v${v}`, assets: [{ name: `DayForge-${v}.apk`, browser_download_url: `https://github.com/x/DayForge-${v}.apk` }] } }));
    await phone.addInitScript(() => { window.shared = []; window.DayForgeNative = { sync() {}, signedOut() {}, theme() {}, fix() {}, status: () => "{}", share: (...a) => window.shared.push(a) }; });
    await release("1.10"); const app = await phone.newPage(); app.setDefaultTimeout(8000);
    await app.goto(`${base}/groups`); const update = app.getByRole("link", { name: "Update" }); await update.waitFor();
    if (SHOTS) await app.screenshot({ path: `${SHOTS}/14-update.png` });
    ok("an outdated app offers the download", await update.getAttribute("href") === "https://github.com/x/DayForge-1.10.apk" && await app.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await app.getByText("DSA Grind").click(); await app.getByRole("button", { name: "Invite link" }).click(); ok("invites use the phone's share sheet", await app.evaluate(() => /\/join\//.test(window.shared[0]?.[1])));
    await app.getByRole("button", { name: "Hide until" }).click(); await app.reload(); await app.getByText("Shared tasks").waitFor(); await app.waitForTimeout(500); ok("a hidden update stays hidden", await update.count() === 0);
    await release("1.9"); await app.goto(`${base}/settings#app`); await app.getByText("It's the latest.").waitFor(); ok("an up-to-date app says so", await update.count() === 0);
  } finally { await phone.close(); }

}

async function offlineUse({ base, ok, page, shot, button, problems }) {
  await page.goto(`${base}/login`);
  await page.evaluate(async () => {
    const send = (u, method, b) => fetch(u, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
    await send("/api/auth/signup", "POST", { name: "Ira Sen", email: "ira@example.com", password: "correct-horse", timezone: "Asia/Kolkata" }); await send("/api/me", "PATCH", { targetCtc: "30", onboarded: true });
    const date = new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10); for (const title of ["Read OS notes", "Solve 2 graphs"]) await send("/api/tasks", "POST", { title, date });
  });
  await page.goto(`${base}/`); await page.getByText("Solve 2 graphs").waitFor(); await page.waitForFunction(() => localStorage.getItem("saved-pages") && localStorage.getItem("df-data:/api/tasks?ahead"), null, { timeout: 30_000 });
  const context = page.context(), bell = "**/api/notifications", kept = () => page.evaluate(() => localStorage.getItem("df-data:/api/notifications"));
  const good = await kept(); let cut = 0; await page.route(bell, (r) => { cut++; return r.fulfill({ status: 200, contentType: "application/json", body: '{"items":[' }); });
  await page.reload(); await page.getByText("Solve 2 graphs").waitFor(); await page.waitForTimeout(1500); ok("an answer that was cut off isn't saved", cut > 0 && !!good && await kept() === good, { cut, now: await kept() });
  await page.evaluate(() => localStorage.setItem("df-data:/api/notifications", '{"t":1,"v":{}}')); await page.reload(); await page.getByText("Solve 2 graphs").waitFor(); await page.waitForTimeout(500); ok("an empty answer saved earlier doesn't break the page", await page.getByText("This page hit a problem").count() === 0); await page.unroute(bell);
  problems.length = 0; await context.setOffline(true);
  await page.reload(); await page.getByText("Solve 2 graphs").waitFor(); await page.getByText("You're offline.").waitFor(); ok("the app opens offline with today's tasks", true);
  await page.getByRole("checkbox", { name: "Complete Read OS notes" }).click(); await page.getByText("1 change will be saved").waitFor();
  await page.getByLabel("Quick add a task").fill("Offline idea"); await page.getByRole("button", { name: "Add", exact: true }).click(); await page.getByRole("dialog").getByRole("button", { name: "Add task" }).click(); await page.getByRole("dialog").waitFor({ state: "detached" });
  await page.getByRole("button", { name: /^Solve 2 graphs/ }).click(); await page.getByLabel("Title").fill("Solve 3 graphs"); await button("Save").click(); await page.getByRole("dialog").waitFor({ state: "detached" });
  await button("Start timer for Solve 3 graphs").click(); await page.getByRole("region", { name: "Focus timer" }).waitFor(); await page.getByText("4 changes will be saved").waitFor(); await shot("19-offline");
  await page.reload(); await page.getByText("Offline idea").waitFor(); ok("offline changes survive a reload", await page.getByRole("checkbox", { name: "Complete Read OS notes" }).isChecked() && await page.getByRole("main").getByRole("button", { name: /^Solve 3 graphs/ }).count() === 1);
  for (const [p, h] of [["calendar", null], ["sprint", "Plan a sprint"], ["settings", "Settings"]]) { await page.getByRole("link", { name: p[0].toUpperCase() + p.slice(1), exact: true }).first().click(); await page.waitForURL(`**/${p}`); await (h ? page.getByRole("heading", { name: h, level: 1 }) : page.getByText("Offline idea").first()).waitFor(); }
  ok("pages not visited before open offline", true);
  await context.setOffline(false); await page.getByText("You're offline.").waitFor({ state: "detached", timeout: 15_000 }); await page.waitForFunction(() => !JSON.parse(localStorage.getItem("df-queue") ?? "[]").length);
  const real = await page.evaluate(async () => { const o = await (await fetch("/api/overview")).json(); return { tasks: o.tasks.map((t) => [t.title, !!t.completedAt]).sort(), timer: (await (await fetch("/api/focus")).json()).running?.title }; });
  ok("reconnecting saves everything once", JSON.stringify(real) === JSON.stringify({ tasks: [["Offline idea", false], ["Read OS notes", true], ["Solve 3 graphs", false]], timer: "Solve 3 graphs" }), real);
  problems.length = 0; // Failed requests while offline are expected.
  await button("Account menu").click(); await page.getByRole("menuitem", { name: "Sign out" }).click(); await page.waitForURL("**/login"); ok("signing out removes saved data", await page.evaluate(() => !Object.keys(localStorage).some((k) => k.startsWith("df-"))));
}
