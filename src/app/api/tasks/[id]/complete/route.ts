import { z } from "zod";
import { api } from "@/server/http";
import { completeTask } from "@/server/tasks";
export const POST = api(z.object({ done: z.boolean() }), async ({ user, params, body }) => completeTask(user, params.id, body.done));
