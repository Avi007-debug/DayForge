import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, pushSubscriptions } from "@/db";
import { api, HttpError } from "@/server/http";
import { isPushEndpoint, pushTo } from "@/server/notify";

export const POST = api(z.object({ endpoint: z.string().max(1000).refine(isPushEndpoint, "Unsupported push service."), keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }) }), async ({ user, body }) => {
  const row = { userId: user.id, ...body.keys };
  await (await getDb()).insert(pushSubscriptions).values({ endpoint: body.endpoint, ...row }).onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: row });
});
export const DELETE = api(z.object({ endpoint: z.string() }), async ({ user, body }) => { await (await getDb()).delete(pushSubscriptions).where(and(eq(pushSubscriptions.endpoint, body.endpoint), eq(pushSubscriptions.userId, user.id))); });
/** Sends a test message to every device the user has registered. */
export const PUT = api(null, async ({ user }) => {
  const sent = await pushTo(user.id, { kind: "task", title: "DayForge", body: "Notifications work on this device." });
  if (!sent) throw new HttpError(502, "No device accepted the test. Turn notifications off and on again.");
  return { sent };
});
