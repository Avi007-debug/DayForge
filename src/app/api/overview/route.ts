import { and, asc, eq, gte, isNull, lt } from "drizzle-orm";
import { getDb, tasks } from "@/db";
import { addDays, toInstant } from "@/lib/dates";
import { sharedTasksBetween } from "@/server/groups";
import { api } from "@/server/http";
import { activeSprint, sprintView } from "@/server/sprints";
import { completionDays, listTasks, localToday, streakFrom, withSubtasks } from "@/server/tasks";

async function overview(user: Parameters<typeof listTasks>[0]) {
  const today = localToday(user);
  const db = await getDb();
  const list = await listTasks(user, today, today);
  const [overdue, active, days, shared] = await Promise.all([
    db.select().from(tasks).where(and(eq(tasks.userId, user.id), gte(tasks.date, addDays(today, -14)), lt(tasks.date, today), isNull(tasks.completedAt), isNull(tasks.spilledAt), isNull(tasks.seriesId))).orderBy(asc(tasks.date)).then(withSubtasks),
    activeSprint(user.id),
    completionDays(user.id, addDays(today, -365)),
    sharedTasksBetween(user, toInstant(today, "00:00", user.timezone), toInstant(addDays(today, 1), "00:00", user.timezone)),
  ]);
  const view = active && (await sprintView(active));
  return {
    today, tasks: list, overdue, shared, streak: streakFrom(new Set(days.map((d) => d.date)), today),
    sprint: view && {
      id: view.id, name: view.name, startDate: view.startDate, endDate: view.endDate, progress: view.progress, blocks: view.blocks, days: view.days,
      load: Array.from({ length: view.days }, (_, i) => {
        const date = addDays(view.startDate, i);
        const t = view.tasks.filter((x) => x.date === date);
        return { date, minutes: t.reduce((n, x) => n + x.minutes, 0), done: t.reduce((n, x) => n + (x.completedAt ? x.minutes : 0), 0) };
      }),
    },
  };
}
export type Overview = Awaited<ReturnType<typeof overview>>;
export const GET = api(null, async ({ user }) => overview(user));
