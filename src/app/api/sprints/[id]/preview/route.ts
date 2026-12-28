import { allow } from "@/server/auth";
import { api, HttpError } from "@/server/http";
import { preview, previewSchema } from "@/server/sprints";
export const maxDuration = 120;
export const POST = api(previewSchema, async ({ user, params, body }) => {
  if (!(await allow(`plan:${user.id}`, 120, 3600))) throw new HttpError(429, "Too many plans this hour. Try again later.");
  return preview(user, body, params.id);
});
