export async function client(base, name) {
  let cookie = "";
  const raw = async (path, method = "GET", body, headers = {}) => {
    const r = await fetch(base + path, { method, headers: { "content-type": "application/json", cookie, ...headers }, body: body && JSON.stringify(body) });
    const c = r.headers.get("set-cookie"); if (c) cookie = c.split(";")[0];
    const text = await r.text();
    return { status: r.status, text, data: (() => { try { return JSON.parse(text); } catch { return null; } })() };
  };
  const email = `${name}@example.com`;
  await raw("/api/auth/signup", "POST", { name, email, password: "correct-horse", timezone: "Asia/Kolkata" });
  await raw("/api/me", "PATCH", { targetCtc: "20", onboarded: true });
  return { raw, email, id: (await raw("/api/me")).data.id };
}
const ist = (ms = 0) => { const s = new Date(Date.now() + 5.5 * 36e5 + ms).toISOString(); return { date: s.slice(0, 10), time: s.slice(11, 16) }; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function api(base, mock, ok) {
  const a = await client(base, "asha"), b = await client(base, "bilal"), c = await client(base, "chen");
  const links = await fetch(`${base}/.well-known/assetlinks.json`); ok("Android can verify that the app owns this site's links", /json/.test(links.headers.get("content-type")) && (await links.json())[0].target.package_name === "com.dayforge.app");
  const anon = await fetch(`${base}/api/tasks`); ok("signed-out requests are refused", anon.status === 401);
  ok("cross-site writes are refused", (await a.raw("/api/tasks", "POST", { title: "x", date: ist().date }, { origin: "https://evil.example" })).status === 403);
  ok("wrong password is refused", (await a.raw("/api/auth/login", "POST", { email: a.email, password: "nope" })).status === 401);
  ok("duplicate sign-up is refused", (await fetch(`${base}/api/auth/signup`, { method: "POST", body: JSON.stringify({ name: "x", email: a.email, password: "12345678" }) })).status === 409);
  const me = await a.raw("/api/me"); ok("target package is formatted, secrets are not exposed", me.data.targetCtc === "₹20 LPA" && !/passwordHash|codeHash/i.test(me.text), me.data);

  // Timed jobs start now and are checked at the end.
  const soon = ist(60_000);
  await a.raw("/api/tasks", "POST", { title: "Due reminder", date: soon.date, startTime: soon.time, reminderMinutes: 0 });
  await a.raw("/api/me/phone", "POST", { phone: "+919876543210", consent: true });
  const code = /code is ([\d, ]+)/.exec(mock.twilio[0]?.get("Twiml") ?? "")?.[1].replace(/\D/g, "");
  ok("wrong phone code is refused", (await a.raw("/api/me/phone", "PUT", { code: "000000" })).status === 400);
  ok("phone number is verified by a call", (await a.raw("/api/me/phone", "PUT", { code })).status === 200, code);
  ok("phone calls need a verified number", (await b.raw("/api/alarms", "POST", { label: "x", kind: "alarm", time: "07:00", repeat: [], sound: "bell", volume: 50, snoozeMinutes: 5, phoneCall: true, enabled: true })).status === 400);
  const alarm = (await a.raw("/api/alarms", "POST", { label: "Start DSA", kind: "alarm", time: soon.time, repeat: [], sound: "bell", volume: 50, snoozeMinutes: 5, phoneCall: true, enabled: true })).data;
  await a.raw("/api/me", "PATCH", { quotePrefs: { enabled: true, tone: "direct", times: [ist().time] } });

  // Planning, with the AI chain: Ollama fails, Gemini is rate limited, Groq answers.
  await a.raw("/api/ai", "PATCH", { order: ["ollama", "gemini", "groq", "openrouter"], key: { provider: "gemini", value: "gem-secret-key" } });
  const ai = await a.raw("/api/ai", "PATCH", { key: { provider: "groq", value: "groq-secret-key" } });
  ok("saved keys are never returned", !/secret-key/.test(ai.text) && ai.data.keys.groq === "own", ai.text);
  const health = (await a.raw("/api/ai/health/ollama")).data;
  ok("Ollama models are ranked by fit and embeddings are left out", health.models[0]?.id === "mid:8b" && health.models.at(-1)?.id === "huge:400b" && health.models.length === 3, health);
  const op = (o) => ({ action: "add", longTitle: null, unit: null, count: null, segments: null, ...o });
  mock.groqReply = "```json\n" + JSON.stringify({ ops: [op({ title: "CSES", category: "dsa", kind: "range", segments: [[1, 15]], unit: "Qs" }), op({ title: "System Design", category: "system_design", kind: "range", segments: [[31, 40]] }), op({ title: "VC", category: "misc", kind: "count", count: 2, unit: "VC" })], days: null }) + "\n```";
  const p1 = (await a.raw("/api/sprints/preview", "POST", { prompt: "CSES 1-15 questions\nSystem Design 31-40\n2 VC" })).data;
  ok("providers fall through to Groq", /^Groq/.test(p1.plan?.source) && /gemini: Rate limit/.test(p1.note), [p1.plan?.source, p1.note]);
  ok("the user's key is sent only to its provider", mock.calls.some((x) => x.url.startsWith("/groq") && x.auth === "Bearer groq-secret-key") && !mock.calls.some((x) => x.url.startsWith("/groq") && /gem-secret/.test(x.auth)));
  // Each subtask's numbers per item, whatever days they landed on: "cses 1-4".
  const parts = (p, n) => ["cses", "system-design", "vc"].flatMap((k) => { const t = p.tasks.filter((x) => x.block === n && x.itemKey === k), nums = t.flatMap((x) => (x.segments ?? []).flat()); return t.length ? [`${k} ${nums.length ? `${Math.min(...nums)}-${Math.max(...nums)}` : t.reduce((m, x) => m + x.units, 0)}`] : []; });
  ok("AI plan matches the brief", [1, 2, 3, 4].map((n) => parts(p1.plan, n).join()).join("|") === "cses 1-4,system-design 31-33|cses 5-8,system-design 34-36,vc 1|cses 9-12,system-design 37-38|cses 13-15,system-design 39-40,vc 1", p1.plan.tasks);
  const perDay = Object.values(Object.groupBy(p1.plan.tasks, (t) => t.date)).map((l) => l.reduce((m, t) => m + t.minutes, 0));
  ok("every day of the sprint gets a similar amount", perDay.length === 14 && Math.max(...perDay) - Math.min(...perDay) <= 60, perDay);
  mock.groqReply = JSON.stringify({ ops: [op({ title: "CSES", kind: "range", segments: [[1, 99]] })] });
  ok("an AI answer with invented numbers is rejected", (await a.raw("/api/sprints/preview", "POST", { prompt: "CSES 1-15" })).data.plan.source === "Built-in planner");
  await a.raw("/api/ai", "PATCH", { enabled: false });

  const sprintId = (await a.raw("/api/sprints/apply", "POST", { draftId: p1.draftId })).data.id;
  ok("a draft can be applied only once", (await a.raw("/api/sprints/apply", "POST", { draftId: p1.draftId })).status === 409);
  let s = (await a.raw("/api/sprints")).data.active;
  ok("the sprint is saved with its tasks", s?.id === sprintId && s.tasks.length === p1.plan.tasks.length, s?.tasks.length);
  const early = s.tasks.filter((t) => t.itemKey === "cses" && t.block === 1), first = early[0], sd = s.tasks.find((t) => t.itemKey === "system-design" && t.block === 2);
  const stale = (await a.raw(`/api/sprints/${sprintId}/preview`, "POST", { prompt: "Add 32 binary search questions and 2 VC also." })).data;
  for (const t of early) await a.raw(`/api/tasks/${t.id}/complete`, "POST", { done: true });
  ok("a stale preview can't be applied", (await a.raw("/api/sprints/apply", "POST", { draftId: stale.draftId })).status === 409);
  await a.raw(`/api/tasks/${sd.id}`, "PATCH", { notes: "Read the paper", startTime: "18:00" });
  const upd = (await a.raw(`/api/sprints/${sprintId}/preview`, "POST", { prompt: "Add 32 binary search questions and 2 VC also." })).data;
  ok("the update adds to totals", upd.plan.items.map((i) => i.count ?? i.kind).join() === "range,range,4,32", upd.plan.items);
  await a.raw("/api/sprints/apply", "POST", { draftId: upd.draftId });
  s = (await a.raw("/api/sprints")).data.active;
  const nums = s.tasks.filter((t) => t.itemKey === "cses").flatMap((t) => t.segments.flatMap(([x, y]) => Array.from({ length: y - x + 1 }, (_, i) => x + i))).sort((x, y) => x - y);
  ok("finished and edited tasks survive an update", s.tasks.some((t) => t.id === first.id && t.completedAt) && s.tasks.some((t) => t.id === sd.id && t.startTime === "18:00" && t.notes));
  ok("no number is lost or repeated", nums.join() === Array.from({ length: 15 }, (_, i) => i + 1).join(), nums);
  ok("new sprint lists unfinished work as spillover", (await a.raw("/api/sprints/preview", "POST", { prompt: "CSES 14-30" }).then(async ({ data }) => { await a.raw("/api/sprints/apply", "POST", { draftId: data.draftId }); return data.plan.items.filter((i) => i.spillover).map((i) => JSON.stringify(i.segments ?? i.count)); })).includes("[[5,13]]"));
  const after = (await a.raw("/api/sprints")).data;
  ok("the old sprint is closed", after.past.length === 1 && after.active.id !== sprintId);
  // Tasks added to the sprint by hand.
  const active = async (who = a) => (await who.raw("/api/sprints")).data.active, day = ist().date;
  const mine = (await a.raw("/api/tasks", "POST", { title: "Email the mentor", date: day, durationMinutes: 40, notes: "own-note", subtasks: [{ title: "Draft it" }], inSprint: true })).data;
  let now = await active();
  ok("a task can be added to the sprint by hand", now.tasks.some((t) => t.id === mine.id) && now.items.some((i) => i.title === "Email the mentor" && i.minutesPerUnit === 40), now.items);
  ok("a hand-added task needs a date in the sprint, no repeat, and a sprint", (await a.raw("/api/tasks", "POST", { title: "x", date: "2020-01-01", inSprint: true })).status === 400 && (await a.raw("/api/tasks", "POST", { title: "x", date: day, inSprint: true, recurrence: { freq: "daily" } })).status === 400 && (await b.raw("/api/tasks", "POST", { title: "x", date: day, inSprint: true })).status === 409);
  await a.raw(`/api/tasks/${mine.id}`, "PATCH", { title: "Email my mentor", durationMinutes: 50 });
  await a.raw("/api/sprints/apply", "POST", { draftId: (await a.raw(`/api/sprints/${now.id}/preview`, "POST", { prompt: "" })).data.draftId });
  now = await active(); ok("spreading work leaves it on its day, edits included", now.tasks.find((t) => t.id === mine.id)?.date === day && now.items.some((i) => i.title === "Email my mentor" && i.minutesPerUnit === 50), now.items);
  await a.raw(`/api/tasks/${mine.id}`, "PATCH", { inSprint: false }); now = await active();
  ok("it can be taken out and stays a task", !now.items.some((i) => i.title === "Email my mentor") && (await a.raw(`/api/tasks/${mine.id}`)).data.sprintId === null);
  await a.raw(`/api/tasks/${mine.id}`, "PATCH", { inSprint: true });
  const renewed = (await a.raw("/api/sprints/preview", "POST", { prompt: "CSES 14-30" })).data; await a.raw("/api/sprints/apply", "POST", { draftId: renewed.draftId }); now = await active();
  const carried = now.tasks.filter((t) => t.title === "Email my mentor"), full = (await a.raw(`/api/tasks/${carried[0]?.id}`)).data;
  ok("it spills over with its notes and subtasks", carried.length === 1 && full.notes === "own-note" && full.subtasks[0]?.title === "Draft it" && full.durationMinutes === 50, full);
  await b.raw("/api/sprints/apply", "POST", { draftId: (await b.raw("/api/sprints/preview", "POST", { prompt: "CSES 1-4" })).data.draftId });
  const keep = (await b.raw("/api/tasks", "POST", { title: "Keep me", date: day })).data; await b.raw(`/api/tasks/${keep.id}`, "PATCH", { inSprint: true });
  await b.raw(`/api/sprints/${(await active(b)).id}`, "DELETE"); const left = (await b.raw(`/api/tasks?from=${day}&to=${day}`)).data.tasks;
  ok("deleting a sprint keeps hand-added tasks", left.map((t) => t.title).join() === "Keep me", left); await b.raw(`/api/tasks/${keep.id}`, "DELETE");
  ok("an empty prompt gets a helpful error", (await a.raw("/api/sprints/preview", "POST", { prompt: "please" })).status === 422);

  // Tasks.
  const d = ist().date;
  const q = (await b.raw("/api/tasks/quick", "POST", { text: "Complete 5 CSES questions tomorrow at 7 PM." })).data;
  ok("quick add reads date and time", q.title === "Complete 5 CSES questions" && q.startTime === "19:00" && q.date > d && q.reminderMinutes === 10, q);
  ok("another user's task is invisible", (await c.raw(`/api/tasks/${q.id}`)).status === 404 && (await c.raw(`/api/tasks/${q.id}`, "PATCH", { title: "hacked" })).status === 404 && (await c.raw(`/api/tasks/${q.id}`, "DELETE")).status === 404);
  await b.raw("/api/tasks", "POST", { title: "Gym", date: d, subtasks: [{ title: "Warm up" }], recurrence: { freq: "daily" } });
  const next = (n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
  const range = async () => (await b.raw(`/api/tasks?from=${next(0)}&to=${next(89)}`)).data.tasks.filter((t) => t.title === "Gym");
  let gym = await range(); ok("repeating tasks extend as far as you look", gym.length === 90 && gym[80].subtasks.length === 1, gym.length);
  await b.raw(`/api/tasks/${gym[1].id}`, "DELETE"); await b.raw(`/api/tasks/${gym[10].id}?scope=following`, "DELETE");
  gym = await range(); ok("one or all later repeats can be deleted", gym.length === 9, gym.length);
  await b.raw(`/api/tasks/${gym[0].id}/subtasks/${gym[0].subtasks[0].id}`, "PATCH", { done: true });
  await b.raw(`/api/tasks/${gym[0].id}/complete`, "POST", { done: true });
  const ov = (await b.raw("/api/overview")).data; ok("completing updates the streak", ov.streak === 1 && ov.tasks[0].subtasks[0].done);
  // Missed work.
  const missedIds = []; for (const title of ["Late A", "Late B", "Late C", "Late D"]) missedIds.push((await c.raw("/api/tasks", "POST", { title, date: ist(-864e5).date, durationMinutes: 60 })).data.id);
  const settle = (action, ids, who = c) => who.raw("/api/tasks/missed", "POST", { action, ids }), late = async () => (await c.raw("/api/overview")).data.overdue.map((t) => t.title);
  ok("someone else's missed tasks can't be touched", (await settle("drop", missedIds, a)).data.count === 0 && (await late()).length === 4);
  await settle("today", [missedIds[0]]); await settle("drop", [missedIds[1]]); await settle("spread", missedIds.slice(2)); const week = (await c.raw(`/api/tasks?from=${d}&to=${ist(6 * 864e5).date}`)).data.tasks;
  ok("missed tasks can be moved to today, dropped or spread out", !(await late()).length && week.find((t) => t.title === "Late A")?.date === d && !week.some((t) => t.title === "Late B") && new Set(week.map((t) => t.date)).size === 3, week.map((t) => [t.title, t.date]));
  // Focus timer.
  const ago = (min) => new Date(Date.now() - min * 60_000).toISOString(), focus = async () => (await c.raw("/api/focus")).data.running;
  await c.raw("/api/sprints/apply", "POST", { draftId: (await c.raw("/api/sprints/preview", "POST", { prompt: "CSES 1-4 in 4 days" })).data.draftId });
  const [q1, q2, q3, q4] = (await c.raw("/api/sprints")).data.active.tasks.map((t) => t.id);
  const other = await a.raw("/api/focus", "POST", { taskId: q1 });
  await c.raw("/api/focus", "POST", { taskId: q1, at: ago(90) }); const on = await focus(); await c.raw("/api/focus", "POST", { taskId: q2, at: ago(50) });
  ok("one timer runs at a time, on your own tasks", other.status === 404 && on.taskId === q1 && (await focus()).taskId === q2 && (await c.raw(`/api/tasks/${q1}`)).data.spentSeconds === 2400, on);
  await c.raw(`/api/tasks/${q1}/complete`, "POST", { done: true }); const still = await focus(); await c.raw(`/api/tasks/${q2}/complete`, "POST", { done: true });
  ok("finishing a task stops its timer and no other", still?.taskId === q2 && (await focus()) === null && Math.abs((await c.raw(`/api/tasks/${q2}`)).data.spentSeconds - 3000) < 5);
  await c.raw("/api/focus", "POST", { taskId: q3, at: ago(600) }); await c.raw("/api/focus", "PATCH", {}); ok("a forgotten timer counts for 4 hours at most", (await c.raw(`/api/tasks/${q3}`)).data.spentSeconds === 14400);
  await c.raw("/api/focus", "POST", { taskId: q4, at: ago(45) }); await c.raw(`/api/tasks/${q3}/complete`, "POST", { done: true }); await c.raw(`/api/tasks/${q4}/complete`, "POST", { done: true });
  const paced = (await c.raw("/api/sprints/preview", "POST", { prompt: "CSES 20-30", includeSpillover: false })).data.plan;
  ok("new plans use the time tasks really took", paced.items[0].minutesPerUnit === 50 && /based on your focus timer/.test(paced.notes[0]), [paced.items, paced.notes]);
  const review = (await c.raw("/api/review")).data, sumOf = (list, k) => list.reduce((n, x) => n + x[k], 0);
  ok("the weekly review adds up", review.from <= d && review.to >= d && review.finished.count === 4 && sumOf(review.categories, "minutes") === review.finished.minutes && review.finished.minutes === 40 + 50 + 240 + 45 && sumOf(review.days, "minutes") === review.planned.minutes && review.pace[0].title === "CSES" && review.pace[0].actual === 375, review);
  ok("bad input is explained", (await b.raw("/api/tasks", "POST", { title: "", date: d })).data.error === "Give the task a title.");

  // Changes sent late by a device that was offline.
  const offlineId = crypto.randomUUID(), yesterday = ist(-864e5).date, body = { id: offlineId, title: "Made offline", date: yesterday };
  await b.raw("/api/tasks", "POST", body); const twice = await b.raw("/api/tasks", "POST", body), stolen = await c.raw("/api/tasks", "POST", body);
  ok("a task sent twice is added once, and ids can't be reused by others", twice.data.id === offlineId && stolen.status === 404 && (await b.raw(`/api/tasks?from=${yesterday}&to=${yesterday}`)).data.tasks.filter((t) => t.title === "Made offline").length === 1);
  ok("a change made in another account is refused", (await c.raw("/api/tasks", "POST", { title: "x", date: d }, { "x-dayforge-user": b.id })).status === 409);
  await b.raw(`/api/tasks/${offlineId}/complete`, "POST", { done: true, at: new Date(Date.now() - 864e5).toISOString() }); ok("work finished offline counts for the day it was done", (await b.raw("/api/overview")).data.streak === 2);
  const days = (await b.raw("/api/device")).data.days; ok("the phone widget gets today's and the next days' tasks", days.some((t) => t.title === "Gym" && t.date === d && t.done) && !days.some((t) => t.date < d), days);

  // Forgotten password.
  const forgot = (email) => fetch(`${base}/api/auth/forgot`, { method: "POST", body: JSON.stringify({ email }) }), reset = (token, password) => fetch(`${base}/api/auth/reset`, { method: "POST", body: JSON.stringify({ token, password }) });
  const lost = await client(base, "lost"), letters = () => mock.mails.filter((x) => /To: lost@/.test(x)).map((x) => /\/reset#([\w-]+)/.exec(x.replace(/=\n/g, ""))[1]);
  const [there, notThere] = [await forgot("Lost@example.com"), await forgot("nobody@example.com")]; await forgot("lost@example.com"); for (let i = 0; i < 50 && letters().length < 2; i++) await sleep(100);
  const [t1, t2] = letters();
  ok("reset emails go only to real accounts, without saying so", there.status === 200 && await there.text() === await notThere.text() && letters().length === 2 && !mock.mails.some((x) => /To: nobody@/.test(x)), mock.mails);
  ok("a weak password or a made-up link is refused", (await reset(t1, "short")).status === 400 && (await reset("x".repeat(43), "brand-new-pass")).status === 400 && (await lost.raw("/api/me")).status === 200);
  const saved = await reset(t1, "brand-new-pass");
  ok("a reset signs out old devices and signs you in", saved.status === 200 && /df_session=/.test(saved.headers.get("set-cookie")) && (await lost.raw("/api/me")).status === 401 && (await lost.raw("/api/auth/login", "POST", { email: lost.email, password: "correct-horse" })).status === 401 && (await lost.raw("/api/auth/login", "POST", { email: lost.email, password: "brand-new-pass" })).status === 200);
  ok("reset links work once, and older ones stop", (await reset(t1, "another-pass-1")).status === 400 && (await reset(t2, "another-pass-1")).status === 400);

  // Groups.
  const g = (await a.raw("/api/groups", "POST", { name: "DSA Grind", description: "" })).data.id;
  ok("outsiders can't open a group", (await c.raw(`/api/groups/${g}`)).status === 404);
  const invite = (await a.raw(`/api/groups/${g}`)).data.inviteCode;
  await b.raw("/api/groups/join", "POST", { code: invite });
  const dueAt = new Date(Date.now() + 36e5).toISOString();
  const t = (await a.raw(`/api/groups/${g}/tasks`, "POST", { title: "10 Binary Search questions", description: "", category: "dsa", dueAt, remindAt: new Date(Date.now() - 1000).toISOString() })).data.id;
  ok("members can't edit others' shared tasks or manage the group", (await b.raw(`/api/groups/${g}/tasks/${t}`, "DELETE")).status === 403 && (await b.raw(`/api/groups/${g}`, "DELETE")).status === 403 && (await b.raw(`/api/groups/${g}/members/${a.id}`, "DELETE")).status === 403);
  await b.raw(`/api/groups/${g}/tasks/${t}`, "POST", { done: true });
  const gv = (await a.raw(`/api/groups/${g}`)).data;
  ok("each member completes a shared task separately", gv.tasks[0].doneBy.join() === b.id && gv.progress === 50 && gv.streak === 1, gv);
  ok("private tasks don't leak to the group", !JSON.stringify(gv).includes("Gym") && gv.members[1].personal.total > 0, gv.members);
  await b.raw("/api/me", "PATCH", { shareProgress: false });
  ok("progress sharing can be turned off", (await a.raw(`/api/groups/${g}`)).data.members[1].personal === null);
  // Leaderboard.
  const board = async () => (await a.raw(`/api/groups/${g}`)).data.board, race = (who, m) => who.raw(`/api/groups/${g}/members/${m.id}`, "PATCH", { shareWeek: true });
  const nobody = await board(), forced = await race(a, b); await race(b, b); const alone = await board(); await race(a, a);
  ok("the leaderboard shows only members who joined it", !nobody.length && forced.status === 403 && alone.map((x) => x.userId).join() === b.id && alone[0].tasks >= 1 && (await board()).length === 2, { nobody, alone });
  // Showing your own work to a group.
  const work = (who, m) => who.raw(`/api/groups/${g}/members/${m.id}`), choose = (who, m, set) => who.raw(`/api/groups/${g}/members/${m.id}`, "PATCH", set);
  const own = (await b.raw("/api/tasks", "POST", { title: "Read OS notes", notes: "secret-note", description: "secret-description", subtasks: [{ title: "secret-step" }], date: ist().date })).data.id;
  await b.raw("/api/tasks", "POST", { title: "Skipped mock test", date: ist(-864e5).date });
  await b.raw("/api/tasks", "POST", { title: "Older than a week", date: ist(-8 * 864e5).date });
  ok("own tasks stay hidden until shared", (await work(a, b)).status === 403 && !(await a.raw(`/api/groups/${g}`)).data.members[1].shareTasks);
  ok("nobody can switch on sharing for someone else", (await choose(a, b, { shareTasks: true })).status === 403 && (await work(a, b)).status === 403);
  await choose(b, b, { shareTasks: true });
  const seen = await work(a, b), find = (title) => seen.data.tasks.find((x) => x.title === title);
  ok("a member can show daily tasks, including missed ones", find("Read OS notes")?.done === false && find("Skipped mock test")?.date < seen.data.today && !find("Older than a week") && seen.data.sprint === null && !seen.data.shareSprint, seen.data);
  ok("notes, descriptions and subtasks stay private", !/secret-/.test(seen.text), seen.text);
  ok("shared tasks can only be viewed", (await a.raw(`/api/tasks/${own}/complete`, "POST", { done: true })).status === 404 && (await a.raw(`/api/tasks/${own}`, "DELETE")).status === 404);
  ok("outsiders can't see shared work", (await work(c, b)).status === 404 && (await work(a, c)).status === 404);
  const poke = (who, m) => who.raw(`/api/groups/${g}/members/${m.id}/nudge`, "POST");
  ok("only members can nudge, and only people who share", (await poke(c, b)).status === 404 && (await poke(b, a)).status === 403 && (await poke(b, b)).status === 400);
  const pokes = []; for (let i = 0; i < 4; i++) pokes.push((await poke(a, b)).status);
  const got = (await b.raw("/api/notifications")).data.items.filter((n) => /asha nudged you/.test(n.title));
  ok("nudges arrive and stop after 3 a day", pokes.join() === "200,200,200,429" && got.length === 3 && /left today: /.test(got[0].body), { pokes, got });
  await choose(a, a, { shareSprint: true });
  const plan = await work(b, a);
  ok("a sprint can be shared without daily tasks or prompts", plan.data.sprint?.tasks.length > 0 && !plan.data.tasks.length && !/prompts|constraints/.test(plan.text), plan.data);
  await choose(b, b, { shareTasks: false }); ok("sharing can be switched off again", (await work(a, b)).status === 403);
  await a.raw(`/api/groups/${g}/members/${b.id}`, "PATCH", { role: "admin" });
  ok("an admin can reset the invite link", (await b.raw(`/api/groups/${g}/invite`, "POST")).status === 200 && (await c.raw("/api/groups/join", "POST", { code: invite })).status === 404);
  ok("push rejects unknown hosts", (await a.raw("/api/push", "POST", { endpoint: "http://127.0.0.1/x", keys: { p256dh: "x", auth: "y" } })).status === 400);

  // Scheduler.
  const cron = (h) => fetch(`${base}/api/cron/tick`, { headers: h });
  ok("the scheduler endpoint needs its secret", (await cron({})).status === 401 && (await cron({ authorization: "Bearer e2e-secret" })).status === 200);
  let notes = []; const has = (k, re) => notes.filter((n) => n.kind === k && re.test(n.title + n.body)).length;
  for (let i = 0; i < 80 && !(has("alarm", /Start DSA/) && has("task", /Due reminder/) && has("quote", /₹20 LPA/)); i++) { await sleep(1000); notes = (await a.raw("/api/notifications")).data.items; }
  await sleep(1000);
  ok("task reminder, alarm and quote each arrive exactly once", has("alarm", /Start DSA/) === 1 && has("task", /Due reminder/) === 1 && has("quote", /₹20 LPA/) === 1, notes.map((n) => [n.kind, n.title, n.body]));
  ok("group completion and deadline notices arrive", has("group", /completed/) === 1 && has("group", /1 of 2 done/) >= 1, notes.map((n) => n.title));
  ok("the alarm placed a phone call", mock.twilio.at(-1).get("Twiml").includes("Start DSA"));
  const rung = async () => (await a.raw("/api/alarms")).data.alarms.find((x) => x.id === alarm.id);
  ok("the alarm rings until handled", !!(await rung()).ringingSince);
  let repeats = 0; for (let i = 0; i < 20 && !repeats; i++) { await sleep(1000); repeats = (await (await cron({ authorization: "Bearer e2e-secret" })).json()).ringing ?? 0; }
  notes = (await a.raw("/api/notifications")).data.items;
  ok("an unanswered alarm repeats its push without adding to the list", repeats > 0 && has("alarm", /Start DSA/) === 1, { repeats });
  await a.raw(`/api/alarms/${alarm.id}/action`, "POST", { action: "snooze" });
  let r = await rung(); ok("snooze reschedules it", !r.ringingSince && Math.abs(Date.parse(r.nextFireAt) - Date.now() - 3e5) < 5000, r);
  await a.raw(`/api/alarms/${alarm.id}/action`, "POST", { action: "dismiss", offline: true }); ok("a late answer from the phone leaves a rescheduled alarm alone", (await rung()).enabled);
  const device = (await a.raw("/api/device")).data;
  ok("the Android app gets only your alarms, with exact times", device.alarms.some((x) => x.id === alarm.id && x.at === Date.parse(r.nextFireAt)) && !(await b.raw("/api/device")).text.includes(alarm.id), device);
  await a.raw(`/api/alarms/${alarm.id}/action`, "POST", { action: "dismiss" }); r = await rung(); ok("dismiss switches off a one-time alarm", !r.enabled);
  ok("an account can be deleted", (await a.raw("/api/me", "DELETE", { confirm: a.email })).status === 200 && (await a.raw("/api/me")).status === 401 && (await b.raw(`/api/groups/${g}`)).data.role === "owner");
}
