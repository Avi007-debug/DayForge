import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, subtasks } from "@/db";
import { api, notFound } from "@/server/http";
import { getTask } from "@/server/tasks";
export const PATCH = api(z.object({ done: z.boolean() }), async ({ user, params, body }) => {
  await getTask(user, params.id);
  const [s] = await (await getDb()).update(subtasks).set(body).where(and(eq(subtasks.id, params.subtaskId), eq(subtasks.taskId, params.id))).returning();
  if (!s) throw notFound("Subtask");
});
