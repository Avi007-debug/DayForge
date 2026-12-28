import { z } from "zod";
import { fireAlarm, getAlarm, stopAlarm } from "@/server/alarms";
import { api } from "@/server/http";
export const POST = api(z.object({ action: z.enum(["fire", "snooze", "dismiss"]), offline: z.boolean().optional() }), async ({ user, params, body }) => {
  const a = await getAlarm(user, params.id);
  // The open app fires alarms on the second; the scheduler covers every other case.
  if (body.action === "fire") { if (a.enabled && a.nextFireAt && a.nextFireAt.getTime() <= Date.now() + 1500) await fireAlarm(a); }
  // An answer the phone sent late must not switch off an alarm that has since been set for a new time.
  else if (body.offline && !a.ringingSince && a.nextFireAt && a.nextFireAt.getTime() > Date.now()) return;
  else await stopAlarm(a, body.action === "snooze");
});
