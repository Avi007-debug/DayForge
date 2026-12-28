import { eq } from "drizzle-orm";
import { getDb, groups } from "@/db";
import { groupSchema, groupView, membership } from "@/server/groups";
import { api } from "@/server/http";
export type GroupView = Awaited<ReturnType<typeof groupView>>;
export const GET = api(null, async ({ user, params }) => groupView(user, params.id));
export const PATCH = api(groupSchema, async ({ user, params, body }) => { await membership(user, params.id, "admin"); await (await getDb()).update(groups).set(body).where(eq(groups.id, params.id)); });
export const DELETE = api(null, async ({ user, params }) => { await membership(user, params.id, "owner"); await (await getDb()).delete(groups).where(eq(groups.id, params.id)); });
