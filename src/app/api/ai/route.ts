import { z } from "zod";
import { aiConfigs, getDb } from "@/db";
import { PROVIDER_IDS, type ProviderId } from "@/lib/types";
import { aiConfig, clearCoolOff, keyFor, ollamaPossible } from "@/server/ai";
import { recommendModels } from "@/server/ai/providers";
import { encrypt } from "@/server/crypto";
import { api } from "@/server/http";

/** Keys never leave the server: the client learns only whether one is saved. */
async function view(userId: string) {
  const c = await aiConfig(userId);
  return {
    enabled: c.enabled, order: c.order, ollama: ollamaPossible(), models: c.models, recommended: recommendModels(),
    keys: Object.fromEntries(PROVIDER_IDS.map((id) => [id, c.keys[id] ? "own" : keyFor(c, id) ? "app" : "none"])) as Record<ProviderId, "own" | "app" | "none">,
  };
}
export type AiSettings = Awaited<ReturnType<typeof view>>;
export const GET = api(null, async ({ user }) => view(user.id));

const id = z.enum(PROVIDER_IDS);
export const PATCH = api(z.object({
  enabled: z.boolean(),
  order: z.array(id).length(PROVIDER_IDS.length).refine((o) => new Set(o).size === o.length),
  models: z.partialRecord(id, z.string().trim().max(120)),
  /** null removes a key. */
  key: z.object({ provider: z.enum(["gemini", "groq", "openrouter"]), value: z.string().trim().min(8, "That key looks too short.").max(400).nullable() }),
}).partial(), async ({ user, body }) => {
  const c = await aiConfig(user.id);
  const keys = { ...c.keys };
  if (body.key) { if (body.key.value) keys[body.key.provider] = encrypt(body.key.value); else delete keys[body.key.provider]; }
  const models = Object.fromEntries(Object.entries({ ...c.models, ...body.models }).filter(([, v]) => v));
  const next = { enabled: body.enabled ?? c.enabled, order: body.order ?? c.order, models, keys };
  await (await getDb()).insert(aiConfigs).values({ userId: user.id, ...next }).onConflictDoUpdate({ target: aiConfigs.userId, set: next });
  clearCoolOff(user.id);
  return view(user.id);
});
