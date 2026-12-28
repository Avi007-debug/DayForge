import { z } from "zod";
import { api } from "@/server/http";
import { applyDraft } from "@/server/sprints";
export const POST = api(z.object({ draftId: z.uuid(), name: z.string().trim().max(80).optional() }), async ({ user, body }) => applyDraft(user, body.draftId, body.name));
