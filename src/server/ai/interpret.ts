import "server-only";
import { z } from "zod";
import { addDays, weekday } from "@/lib/dates";
import { CATEGORY_IDS } from "@/lib/types";
import { interpretWithRules } from "../planner/interpret";
import { mainLabel } from "../planner/labels";
import type { Interpretation, PlanItem } from "../planner/types";
import { generate, parseJson } from "./index";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const count = z.number().int().min(1).max(5000);
const opSchema = z.object({
  action: z.enum(["add", "set", "remove"]),
  title: z.string().trim().min(1).max(120),
  longTitle: z.string().trim().max(160).nullish(),
  category: z.enum(CATEGORY_IDS).nullish().catch(null),
  kind: z.enum(["range", "count", "topic", "single"]).nullish(),
  segments: z.array(z.tuple([count, count])).max(50).nullish(),
  count: count.nullish(),
  unit: z.string().trim().max(20).nullish(),
  minutesPerUnit: z.number().int().min(5).max(600).nullish().catch(null),
  priority: z.enum(["low", "medium", "high"]).nullish().catch(null),
  deadline: isoDate.nullish().catch(null),
  after: z.string().max(120).nullish(),
}).refine((o) => o.action === "remove" || (o.kind !== "range" || !!o.segments?.length) && (o.kind !== "count" || !!o.count), "Missing amount");

export const interpretationSchema = z.object({
  ops: z.array(opSchema).max(60),
  days: z.number().int().min(1).max(180).nullish(),
  blocks: z.number().int().min(1).max(60).nullish(),
  dailyLimitMinutes: z.number().int().min(15).max(1440).nullish(),
  offWeekdays: z.array(z.number().int().min(0).max(6)).nullish(),
  offDates: z.array(isoDate).nullish(),
});

const numbers = (s: string) => new Set((s.match(/\d+/g) ?? []).map(Number));

/** Rejects an interpretation whose amounts aren't in the prompt, or that lost a range the user typed. */
export function matchesPrompt(i: Interpretation, prompt: string) {
  const typed = numbers(prompt);
  const segs = i.ops.flatMap((o) => o.segments ?? []);
  const invented = segs.flat().some((n) => !typed.has(n)) || i.ops.some((o) => o.count && o.count > 1 && !typed.has(o.count));
  const expected = interpretWithRules(prompt, "2026-01-01").ops.flatMap((o) => o.segments ?? []);
  const lost = expected.some(([a, b]) => !segs.some(([x, y]) => x <= Math.min(a, b) && y >= Math.max(a, b)));
  return !invented && !lost;
}

const SYSTEM = `You turn a person's note about work they want to do into JSON operations on a sprint. You never plan, split or schedule: other software does that.
Reply with one JSON object only:
{"ops":[{"action":"add"|"set"|"remove","title":string,"longTitle":string|null,"category":"dsa"|"system_design"|"academics"|"projects"|"misc","kind":"range"|"count"|"topic"|"single","segments":[[start,end]]|null,"count":int|null,"unit":string|null,"minutesPerUnit":int|null,"priority":"low"|"medium"|"high"|null,"deadline":"YYYY-MM-DD"|null,"after":string|null}],"days":int|null,"blocks":int|null,"dailyLimitMinutes":int|null,"offWeekdays":[0-6, 0=Sunday]|null,"offDates":["YYYY-MM-DD"]|null}
Rules:
- "range": numbered items ("CSES 1-15" -> segments [[1,15]], unit "Qs"). "count": an amount ("32 binary search questions" -> count 32, unit "Qs"). "topic": study repeated across the sprint ("binary search revision"). "single": done once ("submit assignment").
- title is short ("Binary Search"); longTitle keeps words like Revision ("Binary Search Revision"). Expand obvious shorthand: "System" is "System Design", "dsa binary revision" is "Binary Search Revision".
- Video lectures and "VC" have title "VC", unit "VC", kind "count".
- Copy numbers exactly. Never invent an amount. One op for each thing mentioned.
- If the item is already in the sprint, reuse its title. "add" means more of it; "set" means change the total; "remove" means take it out.
- "after": title of the item that must be finished first. Leave settings the note does not mention as null.`;

export interface Interpreted { interpretation: Interpretation; source: string; note: string | null }

export async function interpret(userId: string, prompt: string, today: string, existing: PlanItem[]): Promise<Interpreted> {
  const context = existing.length ? `Current sprint:\n${existing.filter((i) => !i.spillover).map((i) => `- ${mainLabel(i)} (title "${i.title}")`).join("\n")}` : "There is no current sprint.";
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i)).map((d) => `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][weekday(d)]} ${d}`).join(", ");
  const { value, source, attempts } = await generate(
    userId,
    { system: SYSTEM, prompt: `Today and the days after: ${week}\nDates in the note are day first: 05/01/27 is 5 January 2027.\n${context}\n\nNote:\n"""\n${prompt}\n"""`, schema: z.toJSONSchema(interpretationSchema, { unrepresentable: "any" }) },
    (text) => {
      const parsed = parseJson(interpretationSchema)(text);
      if (!parsed.ops.length || !matchesPrompt(parsed, prompt)) throw new Error("mismatch");
      return parsed;
    },
  );
  // Not running Ollama is normal, so it isn't worth a mention on every plan.
  const failed = attempts.filter((a) => !(a.provider === "ollama" && a.error === "Could not connect")).map((a) => `${a.provider}: ${a.error}`).join("; ") || null;
  if (value) return { interpretation: value, source, note: failed };
  return { interpretation: interpretWithRules(prompt, today), source, note: failed };
}
