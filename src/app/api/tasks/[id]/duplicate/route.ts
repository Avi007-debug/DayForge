import { api } from "@/server/http";
import { duplicateTask } from "@/server/tasks";
export const POST = api(null, async ({ user, params }) => duplicateTask(user, params.id));
