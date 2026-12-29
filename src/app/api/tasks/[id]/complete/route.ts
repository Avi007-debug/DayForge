import { z } from "zod";
import { api } from "@/server/http";
import { completeTask } from "@/server/tasks";
import { happenedAt, zAt } from "@/server/when";
export const POST = api(z.object({ done: z.boolean(), at: zAt }), async ({ user, params, body }) => completeTask(user, params.id, body.done, happenedAt(body.at)));
