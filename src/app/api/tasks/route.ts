import { addDays, diffDays, toInstant } from "@/lib/dates";
import { sharedTasksBetween } from "@/server/groups";
import { api, HttpError } from "@/server/http";
import { createTask, createTaskSchema, listTasks, zDate } from "@/server/tasks";

export const GET = api(null, async ({ user, query }) => {
  const from = zDate.parse(query.get("from")); const to = zDate.parse(query.get("to"));
  if (diffDays(to, from) < 0 || diffDays(to, from) > 100) throw new HttpError(400, "Ask for at most 100 days at a time.");
  return { tasks: await listTasks(user, from, to), shared: await sharedTasksBetween(user, toInstant(from, "00:00", user.timezone), toInstant(addDays(to, 1), "00:00", user.timezone)) };
});
export const POST = api(createTaskSchema, async ({ user, body }) => createTask(user, body));
