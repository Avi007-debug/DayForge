import { z } from "zod";
import { findInvite, joinGroup } from "@/server/groups";
import { api } from "@/server/http";
export const GET = api(null, async ({ query }) => findInvite(query.get("code") ?? ""));
export const POST = api(z.object({ code: z.string().max(60) }), async ({ user, body }) => joinGroup(user, body.code));
