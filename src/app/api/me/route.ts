import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, users } from "@/db";
import { isTimezone } from "@/lib/dates";
import { formatCtc } from "@/lib/ctc";
import { rescheduleAlarms } from "@/server/alarms";
import { endOtherSessions, endSession, type User } from "@/server/auth";
import { hashPassword, verifyPassword } from "@/server/crypto";
import { api, HttpError } from "@/server/http";
import { pushReady } from "@/server/notify";
import { phoneReady } from "@/server/phone";
import { resyncAllReminders, zTime } from "@/server/tasks";

const profile = (u: User) => ({
  id: u.id, email: u.email, name: u.name, timezone: u.timezone, targetCtc: u.targetCtc, careerGoal: u.careerGoal, onboarded: !!u.onboardedAt, theme: u.theme,
  sprintDays: u.sprintDays, dailyLimitMinutes: u.dailyLimitMinutes, offWeekdays: u.offWeekdays, calendarView: u.calendarView, weekStart: u.weekStart,
  shareProgress: u.shareProgress, quotePrefs: u.quotePrefs, notificationPrefs: u.notificationPrefs, alarmPrefs: u.alarmPrefs,
  hasPassword: !!u.passwordHash, phone: u.phone, phoneVerified: !!u.phoneVerifiedAt && !!u.phoneConsentAt, phoneAvailable: phoneReady(),
  pushAvailable: pushReady(), vapidPublicKey: process.env.VAPID_PUBLIC_KEY ?? null,
});
export type Me = ReturnType<typeof profile>;
export const GET = api(null, async ({ user }) => profile(user));

const patch = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(60),
  timezone: z.string().refine(isTimezone, "Choose a valid timezone."),
  targetCtc: z.string().trim().min(1, "Enter a target package.").max(40).transform(formatCtc).nullable(),
  careerGoal: z.string().trim().max(160).nullable(),
  onboarded: z.literal(true),
  theme: z.enum(["light", "dark", "system"]),
  sprintDays: z.number().int().min(1, "A sprint needs at least one day.").max(180),
  dailyLimitMinutes: z.number().int().min(15).max(1440),
  offWeekdays: z.array(z.number().int().min(0).max(6)).max(6, "Leave at least one day free for work."),
  calendarView: z.enum(["day", "week", "month", "agenda"]),
  weekStart: z.union([z.literal(0), z.literal(1)]),
  shareProgress: z.boolean(),
  quotePrefs: z.object({ enabled: z.boolean(), tone: z.enum(["steady", "direct", "warm", "playful"]), times: z.array(zTime).max(12).transform((t) => [...new Set(t)].sort()) }),
  notificationPrefs: z.object({ push: z.boolean(), tasks: z.boolean(), groups: z.boolean(), defaultReminder: z.number().int().min(0).max(1440).nullable() }),
  alarmPrefs: z.object({ sound: z.enum(["anvil", "bell", "pulse", "rise"]), volume: z.number().int().min(10).max(100), snoozeMinutes: z.number().int().min(1).max(60) }),
  password: z.object({ current: z.string().max(200), next: z.string().min(8, "Use at least 8 characters.").max(200) }),
}).partial();

export const PATCH = api(patch, async ({ user, body }) => {
  const { onboarded, password, ...set } = body;
  const db = await getDb();
  let passwordHash: string | undefined;
  if (password) {
    if (user.passwordHash && !(await verifyPassword(password.current, user.passwordHash))) throw new HttpError(400, "Your current password is incorrect.");
    passwordHash = await hashPassword(password.next);
  }
  const [u] = await db.update(users).set({ ...set, ...(passwordHash ? { passwordHash } : {}), ...(onboarded ? { onboardedAt: new Date() } : {}), timezone: set.timezone ?? user.timezone }).where(eq(users.id, user.id)).returning();
  if (password) await endOtherSessions(user.id);
  if (u.timezone !== user.timezone) { await resyncAllReminders(u); await rescheduleAlarms(u); }
  return profile(u);
});

export const DELETE = api(z.object({ confirm: z.string() }), async ({ user, body }) => {
  if (body.confirm.trim().toLowerCase() !== user.email) throw new HttpError(400, "Type your email address exactly to confirm.");
  const db = await getDb();
  const { groupMembers, groups } = await import("@/db");
  const owned = await db.select().from(groupMembers).where(eq(groupMembers.userId, user.id));
  for (const m of owned.filter((x) => x.role === "owner")) {
    // Groups pass to the longest-standing admin, or member; empty ones go.
    const others = (await db.select().from(groupMembers).where(eq(groupMembers.groupId, m.groupId))).filter((x) => x.userId !== user.id)
      .sort((a, b) => Number(b.role === "admin") - Number(a.role === "admin") || +a.joinedAt - +b.joinedAt);
    if (!others[0]) await db.delete(groups).where(eq(groups.id, m.groupId));
    else { const { and } = await import("drizzle-orm"); await db.update(groupMembers).set({ role: "owner" }).where(and(eq(groupMembers.groupId, m.groupId), eq(groupMembers.userId, others[0].userId))); }
  }
  await endSession();
  await db.delete(users).where(eq(users.id, user.id));
});
