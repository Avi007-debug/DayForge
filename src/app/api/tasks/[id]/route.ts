import { api } from "@/server/http";
import { deleteTask, updateTask, updateTaskSchema, viewTask } from "@/server/tasks";
export const GET = api(null, async ({ user, params }) => viewTask(user, params.id));
export const PATCH = api(updateTaskSchema, async ({ user, params, body }) => updateTask(user, params.id, body));
export const DELETE = api(null, async ({ user, params, query }) => { await deleteTask(user, params.id, query.get("scope") === "following" ? "following" : "one"); });
