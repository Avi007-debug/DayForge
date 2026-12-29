import "server-only";
import { and, asc, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { completions, focusSessions, getDb, tasks } from "@/db";
import { addDays, weekday } from "@/lib/dates";
import type { User } from "./auth";
import { listTasks, localToday } from "./tasks";

const sum = <T,>(list: T[], f: (x: T) => number) => list.reduce((n, x) => n + f(x), 0);
export const weekStartOf = (date: string, first: number) => addDays(date, -((weekday(date) - first + 7) % 7));

/** One week: what was planned, what got done, where the time went. */
export async function weekReview(user: User, date: string) {
  const db = await getDb();
  const today = localToday(user);
  const from = weekStartOf(date, user.weekStart), to = addDays(from, 6), before = addDays(from, -7);
  await listTasks(user, from, to); // Creates any repeats that are due.
  const [planned, finished, focus, history] = await Promise.all([
    db.select({ title: tasks.title, date: tasks.date, minutes: tasks.durationMinutes, completedAt: tasks.completedAt }).from(tasks)
      .where(and(eq(tasks.userId, user.id), gte(tasks.date, before), lte(tasks.date, to), isNull(tasks.spilledAt))).orderBy(asc(tasks.date)),
    db.select().from(completions).where(and(eq(completions.userId, user.id), gte(completions.localDate, from), lte(completions.localDate, to))),
    db.select({ seconds: sql<number>`coalesce(sum(${focusSessions.seconds}), 0)::int` }).from(focusSessions).where(and(eq(focusSessions.userId, user.id), gte(focusSessions.localDate, from), lte(focusSessions.localDate, to))),
    db.select({ date: completions.localDate, count: sql<number>`count(*)::int` }).from(completions)
      .where(and(eq(completions.userId, user.id), gte(completions.localDate, addDays(from, -49)), lte(completions.localDate, to))).groupBy(completions.localDate),
  ]);
  const real = (c: (typeof finished)[number]) => c.actualMinutes ?? c.minutes;
  const mine = planned.filter((t) => t.date >= from), last = planned.filter((t) => t.date < from);
  const share = (list: typeof planned) => (list.length ? Math.round((list.filter((t) => t.completedAt).length / list.length) * 100) : null);

  const byWeekday = Array.from({ length: 7 }, (_, d) => ({ weekday: d, count: sum(history.filter((h) => weekday(h.date) === d), (h) => h.count) }));
  const strongest = byWeekday.reduce((a, b) => (b.count > a.count ? b : a));

  // Planned against measured time, for work that was timed.
  const timed = Map.groupBy(finished.filter((c) => c.actualMinutes), (c) => c.paceKey ?? c.title);
  return {
    from, to, today, firstWeek: from <= weekStartOf(user.createdAt.toISOString().slice(0, 10), user.weekStart),
    planned: { count: mine.length, minutes: sum(mine, (t) => t.minutes) },
    done: { count: mine.filter((t) => t.completedAt).length, percent: share(mine), lastPercent: share(last) },
    finished: { count: finished.length, minutes: sum(finished, real) },
    focusMinutes: Math.round(focus[0].seconds / 60),
    days: Array.from({ length: 7 }, (_, i) => {
      const d = addDays(from, i), list = mine.filter((t) => t.date === d);
      return { date: d, minutes: sum(list, (t) => t.minutes), done: sum(list.filter((t) => t.completedAt), (t) => t.minutes), finished: finished.filter((c) => c.localDate === d).length };
    }),
    categories: [...Map.groupBy(finished, (c) => c.category)].map(([category, list]) => ({ category, count: list.length, minutes: sum(list, real) })).sort((a, b) => b.minutes - a.minutes),
    // A single good day isn't a habit yet.
    strongest: strongest.count >= 5 ? strongest : null,
    pace: [...timed.values()].map((list) => ({ title: list[0].paceKey ? list[0].title.split(" — ")[0] : list[0].title, planned: sum(list, (c) => c.minutes), actual: sum(list, (c) => c.actualMinutes!) })).sort((a, b) => b.actual - a.actual).slice(0, 6),
    missed: mine.filter((t) => !t.completedAt && t.date < today).map(({ title, date: d }) => ({ title, date: d })),
  };
}
