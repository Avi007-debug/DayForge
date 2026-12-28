import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, groupTasks } from "@/db";
import { completeShared, editableTask, groupTaskSchema, log } from "@/server/groups";
import { api } from "@/server/http";
/** Marks the shared task done for the caller only. */
export const POST = api(z.object({ done: z.boolean() }), async ({ user, params, body }) => completeShared(user, params.id, params.taskId, body.done));
export const PUT = api(groupTaskSchema, async ({ user, params, body }) => {
  await editableTask(user, params.id, params.taskId);
  await (await getDb()).update(groupTasks).set({ ...body, dueAt: new Date(body.dueAt), remindAt: body.remindAt ? new Date(body.remindAt) : null, remindedAt: null }).where(eq(groupTasks.id, params.taskId));
});
export const DELETE = api(null, async ({ user, params }) => {
  const t = await editableTask(user, params.id, params.taskId);
  await (await getDb()).delete(groupTasks).where(eq(groupTasks.id, t.id));
  await log(params.id, user.id, `removed “${t.title}”`);
});
