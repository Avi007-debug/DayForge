import { z } from "zod";
import { getDb } from "@/db";
import { discardFocus, runningFocus, startFocus, stopFocus } from "@/server/focus";
import { api } from "@/server/http";
import { happenedAt, zAt } from "@/server/when";

export type Focus = { running: Awaited<ReturnType<typeof runningFocus>> };
export const GET = api(null, async ({ user }) => ({ running: await runningFocus(user) }));
export const POST = api(z.object({ taskId: z.uuid(), at: zAt }), async ({ user, body }) => startFocus(user, body.taskId, body.at));
/** Stop. */
export const PATCH = api(z.object({ at: zAt }), async ({ user, body }) => { await stopFocus(await getDb(), user.id, happenedAt(body.at, 1)); return { running: null }; });
/** Discard. */
export const DELETE = api(null, async ({ user }) => { await discardFocus(user); return { running: null }; });
