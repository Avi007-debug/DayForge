import { eq } from "drizzle-orm";
import { alarms, getDb } from "@/db";
import { alarmSchema, checkPhone, getAlarm, nextOccurrence } from "@/server/alarms";
import { api } from "@/server/http";
export const PATCH = api(alarmSchema.partial(), async ({ user, params, body }) => {
  const a = { ...(await getAlarm(user, params.id)), ...body };
  checkPhone(user, body.phoneCall);
  const [next] = await (await getDb()).update(alarms).set({ ...body, ringingSince: null, nextFireAt: a.enabled ? nextOccurrence(a.time, a.repeat, user.timezone) : null }).where(eq(alarms.id, a.id)).returning();
  return next;
});
export const DELETE = api(null, async ({ user, params }) => { const a = await getAlarm(user, params.id); await (await getDb()).delete(alarms).where(eq(alarms.id, a.id)); });
