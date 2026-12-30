import "server-only";
import { and, eq, inArray, isNotNull, isNull, lte } from "drizzle-orm";
import { getDb, groupCompletions, groupMembers, groups, groupTasks, quotes, reminders, tasks, users } from "@/db";
import { formatDate, formatTime, toMinutes, zoned } from "@/lib/dates";
import { fireDueAlarms, ringAgain } from "./alarms";
import { notify } from "./notify";
import { morningMissed } from "./missed";
import { makeQuote } from "./quotes";

const LATE = 2 * 60 * 60_000;

async function taskReminders() {
  const db = await getDb();
  const now = new Date();
  // Claiming in one statement means overlapping runs never send twice.
  const due = await db.update(reminders).set({ sentAt: now }).where(and(isNull(reminders.sentAt), lte(reminders.fireAt, now))).returning();
  if (!due.length) return 0;
  const list = await db.select().from(tasks).where(inArray(tasks.id, due.map((r) => r.taskId)));
  for (const r of due) {
    const t = list.find((x) => x.id === r.taskId);
    if (!t || t.completedAt || now.getTime() - r.fireAt.getTime() > LATE) continue;
    await notify(r.userId, { kind: "task", title: t.title, body: t.startTime ? `Starts at ${formatTime(t.startTime)}` : "On today's list", url: `/?task=${t.id}`, tag: `task-${t.id}`, taskId: t.id });
  }
  return due.length;
}

async function motivation() {
  const db = await getDb();
  let sent = 0;
  for (const u of await db.select().from(users).where(isNotNull(users.targetCtc))) {
    if (!u.quotePrefs.enabled) continue;
    const { date, time } = zoned(u.timezone);
    for (const slot of u.quotePrefs.times) {
      const late = toMinutes(time) - toMinutes(slot);
      if (late < 0 || late > 15) continue;
      // Reserve the slot first, then write the message.
      const [row] = await db.insert(quotes).values({ userId: u.id, localDate: date, slot, text: "", source: "pending" }).onConflictDoNothing().returning();
      if (!row) continue;
      const q = await makeQuote(u);
      await db.update(quotes).set(q).where(eq(quotes.id, row.id));
      await notify(u.id, { kind: "quote", title: `Your ${u.targetCtc} goal`, body: q.text, tag: "quote" });
      sent++;
    }
  }
  return sent;
}

async function groupReminders() {
  const db = await getDb();
  const now = new Date();
  const due = await db.update(groupTasks).set({ remindedAt: now }).where(and(isNull(groupTasks.remindedAt), lte(groupTasks.remindAt, now))).returning();
  for (const t of due) {
    if (now.getTime() - t.remindAt!.getTime() > LATE) continue;
    const [group] = await db.select().from(groups).where(eq(groups.id, t.groupId));
    const done = new Set((await db.select().from(groupCompletions).where(eq(groupCompletions.groupTaskId, t.id))).map((c) => c.userId));
    const members = await db.select({ userId: groupMembers.userId, on: groupMembers.notifyReminders, tz: users.timezone }).from(groupMembers).innerJoin(users, eq(users.id, groupMembers.userId)).where(eq(groupMembers.groupId, t.groupId));
    for (const m of members) {
      if (!m.on || done.has(m.userId)) continue;
      const at = zoned(m.tz, t.dueAt);
      const when = at.date === zoned(m.tz).date ? formatTime(at.time) : `${formatDate(at.date)}, ${formatTime(at.time)}`;
      await notify(m.userId, { kind: "group", title: `${group.name}: ${t.title}`, body: `Due ${when}. ${done.size} of ${members.length} done.`, url: `/groups/${t.groupId}`, tag: `group-${t.id}` });
    }
  }
  return due.length;
}

const lock = globalThis as unknown as { __dayforgeTick?: Promise<unknown>; __dayforgeTimer?: NodeJS.Timeout };

/** One scheduler pass. Every job claims its rows in the database, so several instances can run it at once. */
export async function tick() {
  if (lock.__dayforgeTick) return { skipped: true };
  const run = (async () => {
    const jobs = { ringing: ringAgain, alarms: fireDueAlarms, tasks: taskReminders, groups: groupReminders, missed: morningMissed, motivation };
    const out: Record<string, number | string> = {};
    for (const [name, job] of Object.entries(jobs)) {
      try { out[name] = await job(); } catch (e) { console.error(`Scheduler job "${name}" failed`, e); out[name] = "failed"; }
    }
    return out;
  })();
  lock.__dayforgeTick = run;
  try { return await run; } finally { lock.__dayforgeTick = undefined; }
}
export function startScheduler() {
  if (lock.__dayforgeTimer) return;
  lock.__dayforgeTimer = setInterval(() => void tick().catch(console.error), 15_000);
  lock.__dayforgeTimer.unref();
}
