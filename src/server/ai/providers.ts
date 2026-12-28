import "server-only";
import os from "node:os";
import type { ProviderId } from "@/lib/types";

export class AiError extends Error {
  constructor(message: string, public retryable = false, public retryAfterMs?: number) { super(message); }
}
export interface ModelInfo { id: string; note?: string; fits?: boolean }
export interface GenerateInput { system: string; prompt: string; schema?: object; model?: string; temperature?: number }
export interface Provider {
  id: ProviderId;
  /** Lists models, which doubles as the health check. */
  models(key?: string): Promise<ModelInfo[]>;
  generate(input: GenerateInput, key?: string): Promise<{ text: string; model: string }>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** JSON over HTTP with a timeout, and retries for rate limits and server faults. Never puts keys in errors. */
async function call<T>(url: string, init: RequestInit & { json?: unknown }, timeoutMs: number, attempts = 2): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      let res: Response;
      try {
        res = await fetch(url, {
          ...init,
          method: init.json ? "POST" : "GET",
          headers: { "content-type": "application/json", ...init.headers },
          body: init.json ? JSON.stringify(init.json) : undefined,
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (e) {
        const timedOut = (e as Error).name === "TimeoutError";
        throw new AiError(timedOut ? "Timed out" : "Could not connect", !timedOut);
      }
      if (res.ok) return (await res.json()) as T;
      const after = Number(res.headers.get("retry-after")) * 1000 || undefined;
      if (res.status === 429) throw new AiError("Rate limit reached", true, after);
      if (res.status === 401 || res.status === 403) throw new AiError("The API key was rejected");
      if (res.status === 400 && /api key/i.test(await res.text())) throw new AiError("The API key was rejected");
      if (res.status === 404) throw new AiError("Model not found");
      throw new AiError(`Provider returned ${res.status}`, res.status >= 500);
    } catch (e) {
      if (!(e instanceof AiError)) throw new AiError("Unreadable response");
      const wait = e.retryAfterMs ?? 400 * 2 ** (attempt - 1);
      // A long wait means it is faster to move on to the next provider.
      if (!e.retryable || attempt >= attempts || wait > 4000) throw e;
      await sleep(wait);
    }
  }
}

const nonEmpty = (text: string | undefined | null) => {
  if (!text?.trim()) throw new AiError("Empty response");
  return text;
};
/** Picks the first installed model matching a preference, in order; otherwise the first listed. */
const prefer = (models: ModelInfo[], order: RegExp[]) => {
  for (const re of order) { const hit = models.find((m) => re.test(m.id)); if (hit) return hit.id; }
  if (!models[0]) throw new AiError("No usable models");
  return models[0].id;
};

// ---- Ollama -------------------------------------------------------------------------------

interface OllamaTag { name: string; size: number; details?: { parameter_size?: string; family?: string; parent_model?: string } }
const ollamaUrl = () => (process.env.OLLAMA_URL || "http://127.0.0.1:11434").replace(/\/$/, "");

/** Memory a model may use. Apple silicon shares RAM with the GPU, so total RAM is the useful figure on both. */
export const modelBudget = () => os.totalmem() * 0.6;

const RECOMMENDED = [
  { minRam: 32, id: "gemma3:27b", size: "17 GB" }, { minRam: 24, id: "qwen3:14b", size: "9 GB" },
  { minRam: 16, id: "qwen3:8b", size: "5 GB" }, { minRam: 12, id: "gemma3:4b", size: "3 GB" },
  { minRam: 8, id: "llama3.2:3b", size: "2 GB" }, { minRam: 0, id: "llama3.2:1b", size: "1.3 GB" },
];
export function recommendModels() {
  const ram = Math.round(os.totalmem() / 2 ** 30);
  return { ramGb: ram, models: RECOMMENDED.filter((m) => ram >= m.minRam).slice(0, 2).map(({ id, size }) => ({ id, size })) };
}

/** Drops what Ollama can't turn into a grammar: `items: false` on tuples, and patterns such as \d. Replies are validated in full afterwards. */
const ollamaSchema = (schema?: object) => schema && JSON.parse(JSON.stringify(schema, (k, v) => ((k === "items" && v === false) || (k === "pattern" && typeof v === "string") ? undefined : v)));

export const ollama: Provider = {
  id: "ollama",
  async models() {
    const { models } = await call<{ models: OllamaTag[] }>(`${ollamaUrl()}/api/tags`, {}, 1500, 1);
    const chat = await Promise.all(models.map(async (m) => {
      const info = await call<{ capabilities?: string[] }>(`${ollamaUrl()}/api/show`, { json: { model: m.name } }, 2500, 1).catch(() => null);
      const can = info?.capabilities;
      return (can ? can.includes("completion") : !/embed|bge|minilm/i.test(m.name)) ? m : null;
    }));
    // Loaded weights need roughly 20% more than the file for context.
    const fits = (m: OllamaTag) => m.size * 1.2 <= modelBudget();
    // A model built from another carries its own instructions, so plain models come first.
    const custom = (m: OllamaTag) => Number(!!m.details?.parent_model);
    return chat.filter((m): m is OllamaTag => !!m)
      .sort((a, b) => Number(fits(b)) - Number(fits(a)) || custom(a) - custom(b) || (fits(a) ? b.size - a.size : a.size - b.size))
      .map((m) => ({ id: m.name, fits: fits(m), note: [m.details?.parameter_size, `${(m.size / 1e9).toFixed(1)} GB`].filter(Boolean).join(", ") }));
  },
  async generate(input) {
    const model = input.model || prefer(await this.models(), []);
    const r = await call<{ message?: { content?: string } }>(`${ollamaUrl()}/api/chat`, {
      json: {
        model, stream: false, think: false, format: ollamaSchema(input.schema), options: { temperature: input.temperature ?? 0 },
        messages: [{ role: "system", content: input.system }, { role: "user", content: input.prompt }],
      },
    }, 120_000, 1);
    return { text: nonEmpty(r.message?.content), model };
  },
};

// ---- Gemini -------------------------------------------------------------------------------

const geminiUrl = () => process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com/v1beta";
export const gemini: Provider = {
  id: "gemini",
  async models(key) {
    const r = await call<{ models: { name: string; displayName?: string; supportedGenerationMethods?: string[] }[] }>(
      `${geminiUrl()}/models?pageSize=200`, { headers: { "x-goog-api-key": key! } }, 6000, 1);
    return r.models.filter((m) => m.supportedGenerationMethods?.includes("generateContent") && !/image|tts|audio|embed|live|robotics|computer|banana|lyria|transcribe|research|antigravity|aqa|omni|genie|decision/i.test(m.name))
      .map((m) => ({ id: m.name.replace("models/", ""), note: m.displayName }));
  },
  async generate(input, key) {
    if (!input.model) {
      const models = await this.models(key);
      const main = prefer(models, [/^gemini-flash-latest$/, /flash(?!.*lite)/, /flash/, /^gemini/]);
      const spare = prefer(models, [/^gemini-flash-lite-latest$/, /flash.*lite/, /flash/, /^gemini/]);
      try { return await this.generate({ ...input, model: main }, key); } catch (e) {
        // Overload and rate limits apply per model, so a second one often still answers.
        if (!(e instanceof AiError && e.retryable) || spare === main) throw e;
        return this.generate({ ...input, model: spare }, key);
      }
    }
    const model = input.model;
    const r = await call<{ candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] }>(
      `${geminiUrl()}/models/${encodeURIComponent(model)}:generateContent`,
      {
        headers: { "x-goog-api-key": key! },
        json: {
          systemInstruction: { parts: [{ text: input.system }] },
          contents: [{ role: "user", parts: [{ text: input.prompt }] }],
          generationConfig: { temperature: input.temperature ?? 0, ...(input.schema ? { responseMimeType: "application/json" } : {}) },
        },
      }, 25_000);
    return { text: nonEmpty(r.candidates?.[0]?.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? "").join("")), model };
  },
};

// ---- OpenAI-compatible: Groq and OpenRouter ------------------------------------------------

function openAiCompatible(id: "groq" | "openrouter", base: () => string, order: RegExp[]): Provider {
  const auth = (key?: string) => ({ authorization: `Bearer ${key}` });
  return {
    id,
    async models(key) {
      // OpenRouter's model list is public, so check the key separately.
      if (id === "openrouter") await call(`${base()}/key`, { headers: auth(key) }, 6000, 1);
      const r = await call<{ data: { id: string; name?: string }[] }>(`${base()}/models`, { headers: auth(key) }, 6000, 1);
      return r.data.filter((m) => !/whisper|tts|guard|embed|orpheus/i.test(m.id)).map((m) => ({ id: m.id, note: m.name }));
    },
    async generate(input, key) {
      const model = input.model || (id === "openrouter" ? "openrouter/auto" : prefer(await this.models(key), order));
      const r = await call<{ choices?: { message?: { content?: string } }[] }>(`${base()}/chat/completions`, {
        headers: auth(key),
        json: {
          model, temperature: input.temperature ?? 0,
          ...(input.schema ? { response_format: { type: "json_object" } } : {}),
          messages: [{ role: "system", content: input.system }, { role: "user", content: input.prompt }],
        },
      }, 25_000);
      return { text: nonEmpty(r.choices?.[0]?.message?.content), model };
    },
  };
}
export const groq = openAiCompatible("groq", () => process.env.GROQ_BASE_URL || "https://api.groq.com/openai/v1", [/gpt-oss-120b/, /llama.*70b/, /gpt-oss/, /versatile/, /llama/]);
export const openrouter = openAiCompatible("openrouter", () => process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1", []);

export const PROVIDERS: Record<ProviderId, Provider> = { ollama, gemini, groq, openrouter };
