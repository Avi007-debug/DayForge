import { PROVIDER_IDS, type ProviderId } from "@/lib/types";
import { aiConfig, clearCoolOff, keyFor } from "@/server/ai";
import { AiError, PROVIDERS, type ModelInfo } from "@/server/ai/providers";
import { api, notFound } from "@/server/http";

export interface Health { ok: boolean; error?: string; models: ModelInfo[] }
export const GET = api(null, async ({ user, params }): Promise<Health> => {
  const id = params.provider as ProviderId;
  if (!PROVIDER_IDS.includes(id)) throw notFound("Provider");
  const key = keyFor(await aiConfig(user.id), id);
  if (id !== "ollama" && !key) return { ok: false, error: "No API key saved", models: [] };
  try {
    const models = await PROVIDERS[id].models(key);
    clearCoolOff(user.id);
    return models.length ? { ok: true, models } : { ok: false, error: id === "ollama" ? "Ollama is running but has no chat models" : "No usable models", models };
  } catch (e) {
    const reason = e instanceof AiError ? e.message : "Unexpected response";
    return { ok: false, error: id === "ollama" && reason === "Could not connect" ? "Ollama isn't running on the app's machine" : reason, models: [] };
  }
});
