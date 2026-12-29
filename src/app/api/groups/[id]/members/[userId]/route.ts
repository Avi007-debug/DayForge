import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, groupMembers } from "@/db";
import { log, membership, sharedWork } from "@/server/groups";
import { api, HttpError, notFound } from "@/server/http";

async function target(groupId: string, userId: string) {
  const [m] = await (await getDb()).select().from(groupMembers).where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId)));
  if (!m) throw notFound("Member");
  return m;
}
const row = (g: string, u: string) => and(eq(groupMembers.groupId, g), eq(groupMembers.userId, u));

export type SharedWork = Awaited<ReturnType<typeof sharedWork>>;
/** The tasks and sprint this member chose to show the group. */
export const GET = api(null, async ({ user, params }) => sharedWork(user, params.id, params.userId));
export const PATCH = api(z.object({ role: z.enum(["owner", "admin", "member"]), notifyCompletions: z.boolean(), notifyReminders: z.boolean(), shareTasks: z.boolean(), shareSprint: z.boolean(), shareWeek: z.boolean() }).partial(), async ({ user, params, body }) => {
  const { role, ...prefs } = body;
  const db = await getDb();
  await membership(user, params.id);
  if (Object.keys(prefs).length) {
    if (params.userId !== user.id) throw new HttpError(403, "You can only change your own settings.");
    await db.update(groupMembers).set(prefs).where(row(params.id, user.id));
  }
  if (role) {
    await membership(user, params.id, "owner");
    if (params.userId === user.id) throw new HttpError(400, "Make someone else the owner instead.");
    await target(params.id, params.userId);
    await db.transaction(async (tx) => {
      await tx.update(groupMembers).set({ role }).where(row(params.id, params.userId));
      if (role === "owner") await tx.update(groupMembers).set({ role: "admin" }).where(row(params.id, user.id));
    });
  }
});
/** Leave, or remove someone else. */
export const DELETE = api(null, async ({ user, params }) => {
  const self = params.userId === user.id;
  const me = await membership(user, params.id, self ? "member" : "admin");
  const them = await target(params.id, params.userId);
  if (self && me.role === "owner") throw new HttpError(409, "Make someone else the owner before you leave, or delete the group.");
  if (!self && (them.role === "owner" || (them.role === "admin" && me.role !== "owner"))) throw new HttpError(403, "Only the owner can remove an admin.");
  await log(params.id, params.userId, self ? "left the group" : "was removed from the group");
  await (await getDb()).delete(groupMembers).where(row(params.id, params.userId));
});
