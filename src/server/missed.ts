import "server-only";
import { and, asc, eq, exists, gte, inArray, isNull, lt } from "drizzle-orm";
import { z } from "zod";
import { getDb, sprints, tasks, users, type DB } from "@/db";
import { addDays, toMinutes, weekday, zoned } from "@/lib/dates";
import { plural } from "@/lib/utils";
import { allow, type User } from "./auth";
import { notify } from "./notify";
import { spread } from "./planner/spread";
import { deleteTask, listTasks, localToday, syncReminders, touchSprint } from "./tasks";

const LOOK_BACK = 14;
/** Unfinished one-time tasks from the last two weeks. A missed repeat isn't carried over: the next one is already planned. */
const missedBefore = (today: string) => and(
  gte(tasks.date, addDays(today, -LOOK_BACK)), lt(tasks.date, today), isNull(tasks.completedAt), isNull(tasks.spilledAt), isNull(tasks.seriesId));
export async function missedTasks(user: User) {
  return (await getDb()).select().from(tasks).where(and(eq(tasks.userId, user.id), missedBefore(localToday(user)))).orderBy(asc(tasks.date), asc(tasks.createdAt));
}

export const missedSchema = z.object({ action: z.enum(["today", "spread", "drop"]), ids: z.array(z.uuid()).min(1, "Choose at least one task.").max(500) });
/** Deals with missed tasks together. Sprint tasks stay free to be replanned, unlike ones moved by hand. */
export async function settleMissed(user: User, { action, ids }: z.infer<typeof missedSchema>) {
  const list = (await missedTasks(user)).filter((t) => ids.includes(t.id));
  if (action === "drop") {
    for (const t of list) await deleteTask(user, t.id, "one");
    return { count: list.length };
  }
  const today = localToday(user);
  let days = new Map(list.map((t) => [t.id, today]));
  const db = await getDb();
  if (action === "spread" && list.length) {
    const sprintIds = [...new Set(list.flatMap((t) => t.sprintId ?? []))];
    const own = new Map((sprintIds.length ? await db.select().from(sprints).where(inArray(sprints.id, sprintIds)) : []).map((s) => [s.id, s]));
    const week = addDays(today, 6);
    const ends = new Map(list.map((t) => { const s = own.get(t.sprintId ?? ""); const end = s ? addDays(s.startDate, s.days - 1) : week; return [t.id, end < today ? week : end]; }));
    const last = [...ends.values()].reduce((a, b) => (a > b ? a : b));
    const load = new Map<string, number>();
    for (const t of await listTasks(user, today, last)) if (!t.completedAt) load.set(t.date, (load.get(t.date) ?? 0) + t.durationMinutes);
    const window = Array.from({ length: 180 }, (_, i) => addDays(today, i)).filter((d) => d <= last);
    days = spread(list.map((t) => {
      const c = own.get(t.sprintId ?? "")?.constraints;
      const open = window.filter((d) => d <= ends.get(t.id)!);
      const free = open.filter((d) => !(c?.offWeekdays ?? user.offWeekdays).includes(weekday(d)) && !c?.offDates.includes(d));
      return { id: t.id, minutes: t.durationMinutes, priority: t.priority, days: free.length ? free : open };
    }), load);
  }
  await db.transaction(async (raw) => {
    const tx = raw as unknown as DB;
    for (const [date, group] of Map.groupBy(list, (t) => days.get(t.id)!)) {
      const moved = await tx.update(tasks).set({ date }).where(inArray(tasks.id, group.map((t) => t.id))).returning();
      await syncReminders(tx, user, moved);
    }
    for (const id of new Set(list.map((t) => t.sprintId))) await touchSprint(tx, id);
  });
  return { count: list.length };
}

export const MISSED_URL = "/?missed=1";
const MORNING = toMinutes("08:00");
/** One message at 8 in the morning when earlier work is unfinished. */
export async function morningMissed() {
  const db = await getDb();
  const awake = (await db.selectDistinct({ timezone: users.timezone }).from(users)).map((u) => u.timezone)
    .filter((tz) => { const late = toMinutes(zoned(tz).time) - MORNING; return late >= 0 && late <= 15; });
  let sent = 0;
  for (const tz of awake) {
    const today = zoned(tz).date;
    const list = await db.select({ id: users.id }).from(users)
      .where(and(eq(users.timezone, tz), exists(db.select().from(tasks).where(and(eq(tasks.userId, users.id), missedBefore(today))))));
    for (const u of list) {
      if (!(await allow(`missed:${u.id}:${today}`, 1, 86_400))) continue;
      const n = await db.$count(tasks, and(eq(tasks.userId, u.id), missedBefore(today)));
      await notify(u.id, { kind: "task", title: `${plural(n, "task")} left from earlier`, body: "Move them to today, spread them out or drop them.", url: MISSED_URL, tag: "missed" });
      sent++;
    }
  }
  return sent;
}
