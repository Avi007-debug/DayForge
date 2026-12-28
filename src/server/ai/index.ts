import "server-only";
import { eq } from "drizzle-orm";
import type { z } from "zod";
import { aiConfigs, getDb } from "@/db";
import { PROVIDER_IDS, PROVIDER_LABEL, type ProviderId } from "@/lib/types";
import { decrypt } from "../crypto";
import { AiError, PROVIDERS, type GenerateInput } from "./providers";

const APP_KEYS: Partial<Record<ProviderId, () => string | undefined>> = {
  gemini: () => process.env.GEMINI_API_KEY, groq: () => process.env.GROQ_API_KEY, openrouter: () => process.env.OPENROUTER_API_KEY,
};

/** A hosted copy can't reach Ollama on someone's laptop, unless it is pointed at a reachable address. */
export const ollamaPossible = () => !process.env.VERCEL || !!process.env.OLLAMA_URL;

export async function aiConfig(userId: string) {
  const db = await getDb();
  const [row] = await db.select().from(aiConfigs).where(eq(aiConfigs.userId, userId));
  return row ?? { userId, enabled: true, order: [...PROVIDER_IDS], models: {}, keys: {} };
}
type Config = Awaited<ReturnType<typeof aiConfig>>;

export function keyFor(config: Config, id: ProviderId): string | undefined {
  const own = config.keys[id];
  if (own) { try { return decrypt(own); } catch { /* APP_SECRET changed: treat as missing. */ } }
  return APP_KEYS[id]?.() || undefined;
}

// After a failure a provider is skipped briefly, so one that is down doesn't slow every request.
const coolOff = new Map<string, number>();
export const clearCoolOff = (userId: string) => { for (const k of coolOff.keys()) if (k.startsWith(userId)) coolOff.delete(k); };

export interface Attempt { provider: ProviderId; error: string }

/** Tries providers in the user's order. Returns null when none succeeds; callers then use local logic. */
export async function generate<T>(
  userId: string, input: GenerateInput, parse: (text: string) => T,
): Promise<{ value: T | null; source: string; attempts: Attempt[] }> {
  const config = await aiConfig(userId);
  const attempts: Attempt[] = [];
  if (config.enabled) {
    for (const id of config.order) {
      const key = keyFor(config, id);
      if (id === "ollama" ? !ollamaPossible() : !key) continue;
      const slot = `${userId}:${id}`;
      if ((coolOff.get(slot) ?? 0) > Date.now()) continue;
      try {
        const { text, model } = await PROVIDERS[id].generate({ ...input, model: config.models[id] }, key);
        return { value: parse(text), source: `${PROVIDER_LABEL[id]} (${model})`, attempts };
      } catch (e) {
        const known = e instanceof AiError;
        attempts.push({ provider: id, error: known ? e.message : "Gave an answer that didn't match your request" });
        if (known) coolOff.set(slot, Date.now() + 30_000);
      }
    }
  }
  return { value: null, source: PROVIDER_LABEL.rules, attempts };
}

/** Reads JSON out of a model reply, tolerating code fences and thinking text, then validates it. */
export function parseJson<T>(schema: z.ZodType<T>) {
  return (text: string): T => {
    const body = text.replace(/<think>[\s\S]*?<\/think>/g, "");
    return schema.parse(JSON.parse(body.slice(body.indexOf("{"), body.lastIndexOf("}") + 1)));
  };
}
