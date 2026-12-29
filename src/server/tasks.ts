import "server-only";
import { and, asc, desc, eq, gte, inArray, isNull, lt, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { completions, getDb, reminders, sprintItems, sprints, subtasks, tasks, taskSeries, type DB } from "@/db";
import { addDays, formatDate, toInstant, weekday, zoned } from "@/lib/dates";
import { CATEGORY_IDS } from "@/lib/types";
import type { User } from "./auth";
import { HttpError, notFound } from "./http";
import { recordActual, spentOn, stopFocus } from "./focus";
import { paceKey } from "./planner/pace";
import { isManual, manualKey } from "./planner/manual";
import { size, subtract } from "./planner/segments";

export const zDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid date.")
  .refine((d) => { const t = new Date(`${d}T00:00:00Z`); return !isNaN(+t) && t.toISOString().startsWith(d); }, "Choose a valid date.");
export const zTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a valid time.");

const fields = z.object({
  title: z.string().trim().min(1, "Give the task a title.").max(200, "Keep the title under 200 characters."),
  description: z.string().max(4000),
  notes: z.string().max(8000),
  category: z.enum(CATEGORY_IDS),
  priority: z.enum(["low", "medium", "high"]),
  date: zDate,
  startTime: zTime.nullable(),
  durationMinutes: z.number().int().min(5, "The duration must be at least 5 minutes.").max(1440, "A task can't be longer than a day."),
  reminderMinutes: z.number().int().min(0).max(10080).nullable(),
  subtasks: z.array(z.object({ title: z.string().trim().min(1).max(200), done: z.boolean().default(false) })).max(50),
  /** Puts the task in the current sprint, or takes a hand-added one out. */
  inSprint: z.boolean(),
});
export const createTaskSchema = fields.partial().required({ title: true, date: true }).extend({
  /** Chosen by the device, so that sending the same new task twice adds it once. */
  id: z.uuid().optional(),
  recurrence: z.object({
    freq: z.enum(["daily", "weekly"]), weekdays: z.array(z.number().int().min(0).max(6)).default([]), until: zDate.nullable().default(null),
  }).nullish(),
});
export const updateTaskSchema = fields.partial().extend({ scope: z.enum(["one", "following"]).default("one") });

type Task = typeof tasks.$inferSelect;
type Series = typeof taskSeries.$inferSelect;
type Template = Pick<Task, "title" | "description" | "notes" | "category" | "priority" | "startTime" | "durationMinutes" | "reminderMinutes"> & { subtasks: string[] };

export const localToday = (user: Pick<User, "timezone">) => zoned(user.timezone).date;

function fireTime(t: Task, tz: string) {
  if (t.reminderMinutes === null || t.completedAt || t.spilledAt) return null;
  const at = new Date(toInstant(t.date, t.startTime ?? "09:00", tz).getTime() - t.reminderMinutes * 60_000);
  return at > new Date() ? at : null;
}

/** Makes stored reminders match their tasks. */
export async function syncReminders(db: DB, user: Pick<User, "id" | "timezone">, list: Task[]) {
  if (!list.length) return;
  await db.delete(reminders).where(inArray(reminders.taskId, list.map((t) => t.id)));
  const rows = list.flatMap((t) => { const fireAt = fireTime(t, user.timezone); return fireAt ? [{ userId: user.id, taskId: t.id, fireAt }] : []; });
  if (rows.length) await db.insert(reminders).values(rows).onConflictDoNothing();
}
export async function resyncAllReminders(user: Pick<User, "id" | "timezone">) {
  const db = await getDb();
  const list = await db.select().from(tasks).where(and(eq(tasks.userId, user.id), gte(tasks.date, addDays(zoned(user.timezone).date, -1)), isNull(tasks.completedAt)));
  await syncReminders(db, user, list);
}

// ---- Recurrence ---------------------------------------------------------------------------

const MAX_AHEAD = 366;
/** Creates occurrences up to `through`. Never revisits earlier dates, so deleted ones stay deleted. */
async function extendSeries(db: DB, user: User, s: Series, through: string) {
  const cap = addDays(localToday(user), MAX_AHEAD);
  let end = through < cap ? through : cap;
  if (s.until && s.until < end) end = s.until;
  if (end <= s.generatedThrough) return;
  const { subtasks: subs, ...template } = s.template as Template;
  const dates: string[] = [];
  for (let d = addDays(s.generatedThrough, 1); d <= end; d = addDays(d, 1)) {
    if (s.freq === "daily" || (s.weekdays.length ? s.weekdays : [weekday(s.startDate)]).includes(weekday(d))) dates.push(d);
  }
  await db.update(taskSeries).set({ generatedThrough: end }).where(eq(taskSeries.id, s.id));
  if (!dates.length) return;
  const made = await db.insert(tasks).values(dates.map((date) => ({ ...template, date, userId: user.id, seriesId: s.id }))).onConflictDoNothing().returning();
  if (subs.length && made.length) await db.insert(subtasks).values(made.flatMap((t) => subs.map((title, position) => ({ taskId: t.id, title, position }))));
  await syncReminders(db, user, made);
}

// ---- Reading ------------------------------------------------------------------------------

export async function withSubtasks(list: Task[]) {
  if (!list.length) return [];
  const db = await getDb();
  const subs = await db.select().from(subtasks).where(inArray(subtasks.taskId, list.map((t) => t.id))).orderBy(asc(subtasks.position));
  const by = Map.groupBy(subs, (s) => s.taskId);
  const spent = await spentOn(db, list.map((t) => t.id));
  return list.map((t) => ({ ...t, spentSeconds: spent.get(t.id) ?? 0, subtasks: (by.get(t.id) ?? []).map(({ id, title, done }) => ({ id, title, done })) }));
}
export type TaskView = Awaited<ReturnType<typeof withSubtasks>>[number];

export async function listTasks(user: User, from: string, to: string) {
  const db = await getDb();
  const behind = await db.select().from(taskSeries).where(and(eq(taskSeries.userId, user.id), lt(taskSeries.generatedThrough, to)));
  for (const s of behind) await extendSeries(db, user, s, to);
  return withSubtasks(await db.select().from(tasks)
    .where(and(eq(tasks.userId, user.id), gte(tasks.date, from), lte(tasks.date, to), isNull(tasks.spilledAt)))
    .orderBy(asc(tasks.date), sql`${tasks.startTime} asc nulls last`, asc(tasks.createdAt), asc(tasks.id)));
}

export async function getTask(user: User, id: string) {
  const [t] = await (await getDb()).select().from(tasks).where(and(eq(tasks.id, id), eq(tasks.userId, user.id)));
  if (!t) throw notFound("Task");
  return t;
}
export const viewTask = async (user: User, id: string) => (await withSubtasks([await getTask(user, id)]))[0];

// ---- Writing ------------------------------------------------------------------------------

export async function createTask(user: User, input: z.infer<typeof createTaskSchema>) {
  const db = await getDb();
  const { recurrence, subtasks: subs = [], inSprint, id, ...rest } = input;
  if (recurrence && inSprint) throw new HttpError(400, NO_REPEATS);
  const base = {
    title: rest.title, description: rest.description ?? "", notes: rest.notes ?? "", category: rest.category ?? "misc",
    priority: rest.priority ?? "medium", startTime: rest.startTime ?? null, durationMinutes: rest.durationMinutes ?? 30,
    reminderMinutes: rest.reminderMinutes === undefined ? (rest.startTime ? user.notificationPrefs.defaultReminder : null) : rest.reminderMinutes,
  } as const;
  return db.transaction(async (tx) => {
    if (recurrence) {
      const template: Template = { ...base, subtasks: subs.map((s) => s.title) };
      const [s] = await tx.insert(taskSeries).values({
        userId: user.id, freq: recurrence.freq, weekdays: recurrence.weekdays, until: recurrence.until,
        startDate: input.date, generatedThrough: addDays(input.date, -1), template,
      }).returning();
      await extendSeries(tx as unknown as DB, user, s, addDays(input.date > localToday(user) ? input.date : localToday(user), 60));
      const [first] = await tx.select().from(tasks).where(eq(tasks.seriesId, s.id)).orderBy(asc(tasks.date)).limit(1);
      if (!first) throw notFound("A date matching that repeat pattern was");
      return first;
    }
    let [t] = await tx.insert(tasks).values({ ...base, id, date: input.date, userId: user.id }).onConflictDoNothing().returning();
    if (!t) {
      const [sent] = await tx.select().from(tasks).where(and(eq(tasks.id, id!), eq(tasks.userId, user.id)));
      if (!sent) throw notFound("Task");
      return sent;
    }
    if (inSprint) t = await joinSprint(tx as unknown as DB, t);
    if (subs.length) await tx.insert(subtasks).values(subs.map((s, position) => ({ ...s, taskId: t.id, position })));
    await syncReminders(tx as unknown as DB, user, [t]);
    return t;
  });
}

export const touchSprint = (db: DB, sprintId: string | null) =>
  sprintId ? db.update(sprints).set({ revision: sql`${sprints.revision} + 1` }).where(eq(sprints.id, sprintId)) : null;

const NO_REPEATS = "Repeating tasks can't be part of a sprint. Turn off the repeat first.";
/** Adds a task to the current sprint on the day it already has. Replanning leaves it there. */
async function joinSprint(tx: DB, t: Task) {
  if (t.seriesId) throw new HttpError(400, NO_REPEATS);
  const [s] = await tx.select().from(sprints).where(and(eq(sprints.userId, t.userId), eq(sprints.status, "active"))).orderBy(desc(sprints.createdAt)).limit(1).for("update");
  if (!s) throw new HttpError(409, "You have no sprint right now. Start one first.");
  const end = addDays(s.startDate, s.days - 1);
  if (t.date < s.startDate || t.date > end) throw new HttpError(400, `Your sprint runs from ${formatDate(s.startDate)} to ${formatDate(end)}. Choose a date in between.`);
  const key = manualKey(t.id);
  const [last] = await tx.select({ position: sprintItems.position }).from(sprintItems).where(eq(sprintItems.sprintId, s.id)).orderBy(desc(sprintItems.position)).limit(1);
  await tx.insert(sprintItems).values({ sprintId: s.id, key, kind: "single", position: (last?.position ?? -1) + 1, ...itemFields(t) });
  await touchSprint(tx, s.id);
  const [joined] = await tx.update(tasks).set({ sprintId: s.id, sprintItemKey: key, units: 1, locked: true }).where(eq(tasks.id, t.id)).returning();
  return joined;
}
async function leaveSprint(tx: DB, t: Task) {
  await tx.delete(sprintItems).where(and(eq(sprintItems.sprintId, t.sprintId!), eq(sprintItems.key, t.sprintItemKey!)));
  await touchSprint(tx, t.sprintId);
  const [left] = await tx.update(tasks).set({ sprintId: null, sprintItemKey: null, block: null, units: null, locked: false }).where(eq(tasks.id, t.id)).returning();
  return left;
}
const itemFields = (t: Task) => ({ title: t.title, longTitle: t.title, category: t.category, priority: t.priority, minutesPerUnit: t.durationMinutes });

export async function updateTask(user: User, id: string, input: z.infer<typeof updateTaskSchema>) {
  const db = await getDb();
  const task = await getTask(user, id);
  const { scope, subtasks: subs, inSprint, ...patch } = input;
  const all = scope === "following" && !!task.seriesId;
  return db.transaction(async (raw) => {
    const tx = raw as unknown as DB;
    let targets = [task];
    if (all) {
      targets = await tx.select().from(tasks).where(and(eq(tasks.seriesId, task.seriesId!), gte(tasks.date, task.date), isNull(tasks.completedAt)));
      delete patch.date; // Moving a whole series would collide with its own pattern.
      const [s] = await tx.select().from(taskSeries).where(eq(taskSeries.id, task.seriesId!));
      await tx.update(taskSeries).set({ template: { ...(s.template as Template), ...patch, ...(subs ? { subtasks: subs.map((x) => x.title) } : {}) } }).where(eq(taskSeries.id, s.id));
    }
    const ids = targets.map((t) => t.id);
    if (patch.date && patch.date !== task.date && task.seriesId) {
      // A moved occurrence leaves the series, so it can share a day with another one.
      await tx.update(tasks).set({ seriesId: null }).where(eq(tasks.id, id));
    }
    const set = { ...patch, ...(task.sprintId ? { locked: true } : {}) };
    const updated = Object.keys(set).length && ids.length ? await tx.update(tasks).set(set).where(inArray(tasks.id, ids)).returning() : targets;
    if (subs && ids.length) {
      await tx.delete(subtasks).where(inArray(subtasks.taskId, ids));
      if (subs.length) await tx.insert(subtasks).values(ids.flatMap((taskId) => subs.map((s, position) => ({ title: s.title, done: taskId === id && s.done, taskId, position }))));
    }
    await syncReminders(tx, user, updated);
    await touchSprint(tx, task.sprintId);
    const now = updated.find((t) => t.id === id) ?? task;
    if (inSprint && !now.sprintId) return joinSprint(tx, now);
    if (!isManual(now.sprintItemKey)) return now;
    if (inSprint === false) return leaveSprint(tx, now);
    await tx.update(sprintItems).set(itemFields(now)).where(and(eq(sprintItems.sprintId, now.sprintId!), eq(sprintItems.key, now.sprintItemKey!)));
    return now;
  });
}

export async function completeTask(user: User, id: string, done: boolean, at = new Date()) {
  const db = await getDb();
  const task = await getTask(user, id);
  if (!!task.completedAt === done) return task;
  return db.transaction(async (raw) => {
    const tx = raw as unknown as DB;
    const [t] = await tx.update(tasks).set({ completedAt: done ? at : null }).where(eq(tasks.id, id)).returning();
    if (done) {
      await stopFocus(tx, user.id, at, id);
      const planned = t.sprintItemKey && !isManual(t.sprintItemKey) ? { paceKey: paceKey(t.sprintItemKey), units: t.units ?? 1 } : {};
      await tx.insert(completions).values({
        userId: user.id, taskId: id, title: t.title, category: t.category, minutes: t.durationMinutes, localDate: zoned(user.timezone, at).date, ...planned,
      }).onConflictDoNothing();
      await recordActual(tx, id);
    } else await tx.delete(completions).where(and(eq(completions.userId, user.id), eq(completions.taskId, id)));
    await syncReminders(tx, user, [t]);
    await touchSprint(tx, t.sprintId);
    return t;
  });
}

export async function deleteTask(user: User, id: string, scope: "one" | "following") {
  const db = await getDb();
  const task = await getTask(user, id);
  await db.transaction(async (raw) => {
    const tx = raw as unknown as DB;
    if (scope === "following" && task.seriesId) {
      await tx.update(taskSeries).set({ until: addDays(task.date, -1) }).where(eq(taskSeries.id, task.seriesId));
      await tx.delete(tasks).where(and(eq(tasks.seriesId, task.seriesId), gte(tasks.date, task.date)));
      return;
    }
    await tx.delete(tasks).where(eq(tasks.id, id));
    if (task.sprintId && task.sprintItemKey) {
      // Deleting sprint work takes it out of the main task too; otherwise the next rebalance would bring it back.
      const where = and(eq(sprintItems.sprintId, task.sprintId), eq(sprintItems.key, task.sprintItemKey));
      const [item] = await tx.select().from(sprintItems).where(where);
      if (item?.kind === "range") {
        const segments = subtract(item.segments!, task.segments ?? []);
        await (size(segments) ? tx.update(sprintItems).set({ segments }).where(where) : tx.delete(sprintItems).where(where));
      } else if (item?.kind === "count") {
        const count = item.count! - (task.units ?? 0);
        await (count > 0 ? tx.update(sprintItems).set({ count }).where(where) : tx.delete(sprintItems).where(where));
      } else if (item) {
        const [left] = await tx.select({ id: tasks.id }).from(tasks).where(and(eq(tasks.sprintId, task.sprintId), eq(tasks.sprintItemKey, task.sprintItemKey))).limit(1);
        if (!left) await tx.delete(sprintItems).where(where);
      }
      await touchSprint(tx, task.sprintId);
    }
  });
}

export async function duplicateTask(user: User, id: string) {
  const t = await viewTask(user, id);
  return createTask(user, {
    title: t.title, description: t.description, notes: t.notes, category: t.category as (typeof CATEGORY_IDS)[number], priority: t.priority,
    date: t.date, startTime: t.startTime, durationMinutes: t.durationMinutes, reminderMinutes: t.reminderMinutes,
    subtasks: t.subtasks.map((s) => ({ title: s.title, done: false })),
  });
}

// ---- Streaks ------------------------------------------------------------------------------

/** Consecutive days ending today, or yesterday if nothing is done yet today. */
export function streakFrom(days: Set<string>, today: string) {
  let d = days.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (days.has(d)) { n++; d = addDays(d, -1); }
  return n;
}
export async function completionDays(userId: string, since: string) {
  return (await getDb()).select({ date: completions.localDate, count: sql<number>`count(*)::int`, minutes: sql<number>`sum(${completions.minutes})::int` })
    .from(completions).where(and(eq(completions.userId, userId), gte(completions.localDate, since))).groupBy(completions.localDate);
}
