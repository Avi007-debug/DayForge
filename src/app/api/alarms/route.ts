import { asc, eq } from "drizzle-orm";
import { alarms, getDb } from "@/db";
import { alarmSchema, checkPhone, nextOccurrence } from "@/server/alarms";
import { api } from "@/server/http";
export const GET = api(null, async ({ user }) => ({ alarms: await (await getDb()).select().from(alarms).where(eq(alarms.userId, user.id)).orderBy(asc(alarms.time)) }));
export const POST = api(alarmSchema, async ({ user, body }) => {
  checkPhone(user, body.phoneCall);
  const [a] = await (await getDb()).insert(alarms).values({ ...body, userId: user.id, nextFireAt: body.enabled ? nextOccurrence(body.time, body.repeat, user.timezone) : null }).returning();
  return a;
});
