import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, sprints } from "@/db";
import { api } from "@/server/http";
import { ownSprint } from "@/server/sprints";
export const PATCH = api(z.object({ name: z.string().trim().min(1, "Give the sprint a name.").max(80) }), async ({ user, params, body }) => {
  const s = await ownSprint(user, params.id);
  await (await getDb()).update(sprints).set(body).where(eq(sprints.id, s.id));
});
export const DELETE = api(null, async ({ user, params }) => {
  const s = await ownSprint(user, params.id);
  await (await getDb()).delete(sprints).where(eq(sprints.id, s.id));
});
