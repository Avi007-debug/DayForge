import { api } from "@/server/http";
import { createGroup, groupSchema, listGroups } from "@/server/groups";
export const GET = api(null, async ({ user }) => ({ groups: await listGroups(user) }));
export const POST = api(groupSchema, async ({ user, body }) => createGroup(user, body));
