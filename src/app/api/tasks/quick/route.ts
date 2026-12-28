import { z } from "zod";
import { zoned } from "@/lib/dates";
import { api } from "@/server/http";
import { parseQuickAdd } from "@/server/quick-add";
import { createTask, createTaskSchema } from "@/server/tasks";
export const POST = api(z.object({ text: z.string().trim().min(1, "Type a task first.").max(300) }), async ({ user, body }) =>
  createTask(user, createTaskSchema.parse(parseQuickAdd(body.text, zoned(user.timezone)))));
