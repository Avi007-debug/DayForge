import { and, desc, eq, isNull } from "drizzle-orm";
import { getDb, notifications } from "@/db";
import { api } from "@/server/http";
export const GET = api(null, async ({ user }) => {
  const db = await getDb();
  const [items, unread] = await Promise.all([
    db.select().from(notifications).where(eq(notifications.userId, user.id)).orderBy(desc(notifications.createdAt)).limit(40),
    db.$count(notifications, and(eq(notifications.userId, user.id), isNull(notifications.readAt))),
  ]);
  return { items, unread };
});
/** Marks everything read. */
export const POST = api(null, async ({ user }) => { await (await getDb()).update(notifications).set({ readAt: new Date() }).where(and(eq(notifications.userId, user.id), isNull(notifications.readAt))); });
export const DELETE = api(null, async ({ user }) => { await (await getDb()).delete(notifications).where(eq(notifications.userId, user.id)); });
