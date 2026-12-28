import "server-only";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { cache } from "react";
import { getDb, rateLimits, sessions, users } from "@/db";
import { DEFAULT_ALARM, DEFAULT_NOTIFICATIONS, DEFAULT_QUOTES } from "@/lib/types";
import { randomToken, sha256 } from "./crypto";

const COOKIE = "df_session";
const DAYS = 30;
export type User = typeof users.$inferSelect;

export const newUserDefaults = {
  quotePrefs: DEFAULT_QUOTES, notificationPrefs: DEFAULT_NOTIFICATIONS, alarmPrefs: DEFAULT_ALARM,
};
export const secureCookies = () => (process.env.APP_URL ?? "").startsWith("https://");

export async function startSession(userId: string) {
  const db = await getDb();
  const token = randomToken();
  const expiresAt = new Date(Date.now() + DAYS * 864e5);
  await db.insert(sessions).values({ id: sha256(token), userId, expiresAt });
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: secureCookies(), path: "/", expires: expiresAt });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await (await getDb()).delete(sessions).where(eq(sessions.id, sha256(token)));
  jar.delete(COOKIE);
}

export async function endOtherSessions(userId: string) {
  const token = (await cookies()).get(COOKIE)?.value ?? "";
  await (await getDb()).delete(sessions).where(and(eq(sessions.userId, userId), sql`${sessions.id} <> ${sha256(token)}`));
}

export const currentUser = cache(async (): Promise<User | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const db = await getDb();
  const [row] = await db.select({ user: users }).from(sessions).innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, sha256(token)), gt(sessions.expiresAt, new Date())));
  return row?.user ?? null;
});

/** Counts an attempt; false once `max` have been made inside the window. Stored in the database so it holds across instances. */
export async function allow(key: string, max: number, windowSeconds: number) {
  const db = await getDb();
  const resetAt = new Date(Date.now() + windowSeconds * 1000).toISOString();
  const [row] = await db.insert(rateLimits).values({ key, count: 1, resetAt: new Date(resetAt) }).onConflictDoUpdate({
    target: rateLimits.key,
    set: {
      count: sql`case when ${rateLimits.resetAt} < now() then 1 else ${rateLimits.count} + 1 end`,
      resetAt: sql`case when ${rateLimits.resetAt} < now() then ${resetAt}::timestamptz else ${rateLimits.resetAt} end`,
    },
  }).returning();
  return row.count <= max;
}
