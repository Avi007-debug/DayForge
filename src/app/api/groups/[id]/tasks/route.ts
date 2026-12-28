import { getDb, groupTasks } from "@/db";
import { groupTaskSchema, log, membership } from "@/server/groups";
import { api } from "@/server/http";
export const POST = api(groupTaskSchema, async ({ user, params, body }) => {
  await membership(user, params.id);
  const [t] = await (await getDb()).insert(groupTasks).values({ ...body, dueAt: new Date(body.dueAt), remindAt: body.remindAt ? new Date(body.remindAt) : null, groupId: params.id, createdBy: user.id }).returning();
  await log(params.id, user.id, `added “${t.title}”`);
  return { id: t.id };
});
