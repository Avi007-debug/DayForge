import "server-only";
import { and, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { completions, focusSessions, getDb, tasks, type DB } from "@/db";
import { zoned } from "@/lib/dates";
import type { User } from "./auth";
import { HttpError } from "./http";
import { learnPace } from "./planner/pace";
import { getTask } from "./tasks";
import { happenedAt } from "./when";

/** A timer left on overnight shouldn't count as a night of work. */
export const LONGEST = 4 * 3600;

/** Finished focus time per task, in seconds. */
export async function spentOn(db: DB, taskIds: string[]) {
  if (!taskIds.length) return new Map<string, number>();
  const rows = await db.select({ id: focusSessions.taskId, seconds: sql<number>`sum(${focusSessions.seconds})::int` }).from(focusSessions)
    .where(and(inArray(focusSessions.taskId, taskIds), isNotNull(focusSessions.endedAt))).groupBy(focusSessions.taskId);
  return new Map(rows.map((r) => [r.id!, r.seconds]));
}

/** Copies a finished task's measured time to its history, which outlives the task. */
export async function recordActual(db: DB, taskId: string) {
  const seconds = (await spentOn(db, [taskId])).get(taskId) ?? 0;
  await db.update(completions).set({ actualMinutes: seconds >= 60 ? Math.round(seconds / 60) : null }).where(eq(completions.taskId, taskId));
}

export async function runningFocus(user: User) {
  const db = await getDb();
  const [r] = await db.select({ id: focusSessions.id, startedAt: focusSessions.startedAt, taskId: tasks.id, title: tasks.title, category: tasks.category, plannedMinutes: tasks.durationMinutes })
    .from(focusSessions).innerJoin(tasks, eq(tasks.id, focusSessions.taskId)).where(and(eq(focusSessions.userId, user.id), isNull(focusSessions.endedAt)));
  return r ? { ...r, earlierSeconds: (await spentOn(db, [r.taskId])).get(r.taskId) ?? 0 } : null;
}

/** Ends the running session. With `onlyTask`, leaves a timer on another task alone. */
export async function stopFocus(db: DB, userId: string, at = new Date(), onlyTask?: string) {
  const [s] = await db.update(focusSessions).set({
    endedAt: at, seconds: sql`least(${LONGEST}, greatest(0, extract(epoch from (${at.toISOString()}::timestamptz - ${focusSessions.startedAt}))))::int`,
  }).where(and(eq(focusSessions.userId, userId), isNull(focusSessions.endedAt), onlyTask ? eq(focusSessions.taskId, onlyTask) : undefined)).returning();
  if (s?.taskId) await recordActual(db, s.taskId);
  return s ?? null;
}

export async function startFocus(user: User, taskId: string, at?: string) {
  const task = await getTask(user, taskId);
  if (task.completedAt) throw new HttpError(409, "This task is already done.");
  const startedAt = happenedAt(at, 1);
  await (await getDb()).transaction(async (raw) => {
    const tx = raw as unknown as DB;
    const [now] = await tx.select().from(focusSessions).where(and(eq(focusSessions.userId, user.id), isNull(focusSessions.endedAt)));
    if (now?.taskId === taskId) return;
    await stopFocus(tx, user.id, startedAt);
    // Two taps at once: the second finds one running and changes nothing.
    await tx.insert(focusSessions).values({ userId: user.id, taskId, startedAt, localDate: zoned(user.timezone, startedAt).date }).onConflictDoNothing();
  });
  return { running: await runningFocus(user) };
}

/** Forgets the running session, for a timer started by mistake. */
export async function discardFocus(user: User) {
  await (await getDb()).delete(focusSessions).where(and(eq(focusSessions.userId, user.id), isNull(focusSessions.endedAt)));
}

/** Real minutes per unit for work this person has timed before. */
export async function paceOf(user: User) {
  const rows = await (await getDb()).select({ key: completions.paceKey, units: completions.units, minutes: completions.actualMinutes }).from(completions)
    .where(and(eq(completions.userId, user.id), isNotNull(completions.paceKey), isNotNull(completions.units), isNotNull(completions.actualMinutes))).orderBy(desc(completions.createdAt)).limit(200);
  return learnPace(rows as { key: string; units: number; minutes: number }[]);
}
