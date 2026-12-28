import "server-only";
import { and, eq, gt, isNotNull, lte } from "drizzle-orm";
import { z } from "zod";
import { alarms, getDb, users } from "@/db";
import { addDays, formatTime, toInstant, weekday, zoned } from "@/lib/dates";
import type { User } from "./auth";
import { HttpError, notFound } from "./http";
import { notify, pushTo } from "./notify";
import { phoneReady, placeCall } from "./phone";
import { zTime } from "./tasks";

export const alarmSchema = z.object({
  label: z.string().trim().min(1, "Give it a name.").max(80),
  kind: z.enum(["alarm", "reminder"]),
  time: zTime,
  repeat: z.array(z.number().int().min(0).max(6)).max(7),
  sound: z.enum(["anvil", "bell", "pulse", "rise"]),
  volume: z.number().int().min(10).max(100),
  snoozeMinutes: z.number().int().min(1).max(60),
  phoneCall: z.boolean(),
  enabled: z.boolean(),
});
type Alarm = typeof alarms.$inferSelect;
/** The open app stops ringing after this long too. */
const RING_FOR = 10 * 60_000;

export function nextOccurrence(time: string, repeat: number[], tz: string, now = new Date()) {
  const { date } = zoned(tz, now);
  for (let i = 0; i < 9; i++) {
    const d = addDays(date, i);
    const at = toInstant(d, time, tz);
    if (at > now && (!repeat.length || repeat.includes(weekday(d)))) return at;
  }
  return null;
}
export function checkPhone(user: User, phoneCall?: boolean) {
  if (!phoneCall) return;
  if (!phoneReady()) throw new HttpError(400, "Phone calls aren't set up on this server.");
  if (!user.phoneVerifiedAt || !user.phoneConsentAt) throw new HttpError(400, "Verify your phone number in Settings first.");
}
export async function getAlarm(user: User, id: string) {
  const [a] = await (await getDb()).select().from(alarms).where(and(eq(alarms.id, id), eq(alarms.userId, user.id)));
  if (!a) throw notFound("Alarm");
  return a;
}
export async function rescheduleAlarms(user: Pick<User, "id" | "timezone">) {
  const db = await getDb();
  for (const a of await db.select().from(alarms).where(and(eq(alarms.userId, user.id), eq(alarms.enabled, true)))) {
    await db.update(alarms).set({ nextFireAt: nextOccurrence(a.time, a.repeat, user.timezone) }).where(eq(alarms.id, a.id));
  }
}

/** Fires an alarm once. The guarded update means the open app and the scheduler can both call this safely. */
export async function fireAlarm(a: Alarm) {
  const db = await getDb();
  const [user] = await db.select().from(users).where(eq(users.id, a.userId));
  const next = a.repeat.length ? nextOccurrence(a.time, a.repeat, user.timezone) : null;
  const rings = a.kind === "alarm";
  const [won] = await db.update(alarms)
    .set({ nextFireAt: next, ringingSince: rings ? new Date() : null, enabled: rings || a.repeat.length > 0 })
    .where(and(eq(alarms.id, a.id), eq(alarms.enabled, true), eq(alarms.nextFireAt, a.nextFireAt!))).returning();
  if (!won) return;
  const late = Date.now() - a.nextFireAt!.getTime() > 15 * 60_000;
  await notify(a.userId, {
    kind: "alarm", title: late ? `Missed: ${a.label}` : a.label, body: `${rings ? "Alarm" : "Reminder"} for ${formatTime(a.time)}`,
    url: "/reminders", tag: `alarm-${a.id}`, alarmId: rings ? a.id : undefined,
  });
  if (rings && !late && a.phoneCall && phoneReady() && user.phone && user.phoneVerifiedAt && user.phoneConsentAt) {
    await placeCall(user.phone, `This is your DayForge alarm. ${a.label}.`).catch((e) => console.error("Alarm call failed:", (e as Error).message));
  }
}
export async function fireDueAlarms() {
  const db = await getDb();
  const due = await db.select().from(alarms).where(and(eq(alarms.enabled, true), isNotNull(alarms.nextFireAt), lte(alarms.nextFireAt, new Date()))).limit(200);
  for (const a of due) await fireAlarm(a);
  return due.length;
}
/** Repeats the push for alarms nobody has answered, so a closed app keeps alerting like a phone alarm. Nothing is added to the in-app list. */
export async function ringAgain() {
  const db = await getDb();
  const now = Date.now();
  const rows = await db.select({ a: alarms, prefs: users.notificationPrefs }).from(alarms).innerJoin(users, eq(users.id, alarms.userId))
    .where(and(gt(alarms.ringingSince, new Date(now - RING_FOR)), lte(alarms.ringingSince, new Date(now - 10_000)))).limit(200);
  const due = rows.filter((r) => r.prefs.push);
  await Promise.all(due.map(({ a }) => pushTo(a.userId, {
    kind: "alarm", title: a.label, body: `Still ringing: alarm for ${formatTime(a.time)}`, url: "/reminders", tag: `alarm-${a.id}`, alarmId: a.id, again: true,
  })));
  return due.length;
}
export async function stopAlarm(a: Alarm, snooze: boolean) {
  const set = snooze
    ? { ringingSince: null, enabled: true, nextFireAt: new Date(Date.now() + a.snoozeMinutes * 60_000) }
    : { ringingSince: null, enabled: a.repeat.length > 0 };
  await (await getDb()).update(alarms).set(set).where(eq(alarms.id, a.id));
}
