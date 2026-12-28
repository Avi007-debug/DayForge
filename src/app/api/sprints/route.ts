import { desc, eq } from "drizzle-orm";
import { getDb, sprints } from "@/db";
import { api } from "@/server/http";
import { sprintView } from "@/server/sprints";

async function list(userId: string) {
  const rows = await (await getDb()).select().from(sprints).where(eq(sprints.userId, userId)).orderBy(desc(sprints.createdAt)).limit(20);
  const views = await Promise.all(rows.map(sprintView));
  return { active: views.find((v) => v.status === "active") ?? null, past: views.filter((v) => v.status === "closed") };
}
export type SprintList = Awaited<ReturnType<typeof list>>;
export const GET = api(null, async ({ user }) => list(user.id));
