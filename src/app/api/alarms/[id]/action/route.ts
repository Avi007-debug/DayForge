import { z } from "zod";
import { fireAlarm, getAlarm, stopAlarm } from "@/server/alarms";
import { api } from "@/server/http";
export const POST = api(z.object({ action: z.enum(["fire", "snooze", "dismiss"]) }), async ({ user, params, body }) => {
  const a = await getAlarm(user, params.id);
  // The open app fires alarms on the second; the scheduler covers every other case.
  if (body.action === "fire") { if (a.enabled && a.nextFireAt && a.nextFireAt.getTime() <= Date.now() + 1500) await fireAlarm(a); }
  else await stopAlarm(a, body.action === "snooze");
});
