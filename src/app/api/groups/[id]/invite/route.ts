import { eq } from "drizzle-orm";
import { getDb, groups } from "@/db";
import { membership, newInvite } from "@/server/groups";
import { api } from "@/server/http";
/** Replaces the invite link; the old one stops working. */
export const POST = api(null, async ({ user, params }) => { await membership(user, params.id, "admin"); await (await getDb()).update(groups).set({ inviteCode: newInvite() }).where(eq(groups.id, params.id)); });
