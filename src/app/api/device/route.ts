import { and, asc, eq, gt, inArray, isNull, lte, or } from "drizzle-orm";
import { alarms, getDb, notifications, reminders, tasks } from "@/db";
import { addDays, formatTime } from "@/lib/dates";
import { api } from "@/server/http";
import { listTasks, localToday } from "@/server/tasks";
import { MISSED_URL } from "@/server/missed";

const DAY = 864e5;

/** Everything the Android app schedules on the phone itself. It replaces what it had with this. */
export const GET = api(null, async ({ user }) => {
  const db = await getDb();
  const now = Date.now();
  const today = localToday(user);
  const [alarmRows, taskRows, noticeRows, days] = await Promise.all([
    db.select().from(alarms).where(and(eq(alarms.userId, user.id), eq(alarms.enabled, true))),
    user.notificationPrefs.tasks
      ? db.select({ id: tasks.id, title: tasks.title, startTime: tasks.startTime, fireAt: reminders.fireAt }).from(reminders).innerJoin(tasks, eq(tasks.id, reminders.taskId))
        .where(and(eq(reminders.userId, user.id), isNull(reminders.sentAt), isNull(tasks.completedAt), gt(reminders.fireAt, new Date(now)), lte(reminders.fireAt, new Date(now + 8 * DAY)))).orderBy(asc(reminders.fireAt)).limit(100)
      : [],
    db.select().from(notifications).where(and(eq(notifications.userId, user.id), isNull(notifications.readAt), or(inArray(notifications.kind, ["group", "quote"]), eq(notifications.url, MISSED_URL)), gt(notifications.createdAt, new Date(now - DAY / 4)))).orderBy(asc(notifications.createdAt)).limit(20),
    listTasks(user, today, addDays(today, 3)),
  ]);
  return {
    now, timezone: user.timezone,
    alarms: alarmRows.map((a) => ({
      id: a.id, label: a.label, kind: a.kind, time: a.time, repeat: a.repeat, sound: a.sound, volume: a.volume, snoozeMinutes: a.snoozeMinutes,
      at: a.nextFireAt?.getTime() ?? null, ringing: !!a.ringingSince,
    })),
    tasks: taskRows.map((t) => ({ id: t.id, title: t.title, body: t.startTime ? `Starts at ${formatTime(t.startTime)}` : "On today's list", at: t.fireAt.getTime() })),
    // For the home-screen widget, which also has to be right after midnight without a connection.
    days: days.map((t) => ({ id: t.id, title: t.title, date: t.date, time: t.startTime, done: !!t.completedAt })),
    notices: noticeRows.map((n) => ({ id: n.id, title: n.title, body: n.body, url: n.url, at: n.createdAt.getTime() })),
  };
});
