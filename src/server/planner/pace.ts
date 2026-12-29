import type { PlanItem } from "./types";

/** The item a sprint task belongs to, whichever sprint it is in. */
export const paceKey = (itemKey: string) => itemKey.replace(/^spill-/, "");
export interface Timed { key: string; units: number; minutes: number }

const MIN_TASKS = 2, MIN_UNITS = 3;
/** Minutes per unit from finished, timed work: the middle value, so that one forgotten timer changes nothing. */
export function learnPace(rows: Timed[]) {
  const out = new Map<string, number>();
  for (const [key, all] of Map.groupBy(rows, (r) => r.key)) {
    const list = all.filter((r) => r.units > 0 && r.minutes >= r.units); // Under a minute each was a slip of the finger.
    if (list.length < MIN_TASKS || list.reduce((n, r) => n + r.units, 0) < MIN_UNITS) continue;
    const rates = list.map((r) => r.minutes / r.units).sort((a, b) => a - b);
    const mid = rates.length >> 1;
    const rate = rates.length % 2 ? rates[mid] : (rates[mid - 1] + rates[mid]) / 2;
    out.set(key, Math.min(600, Math.max(5, Math.round(rate / 5) * 5)));
  }
  return out;
}

/** Whether the person gave this time per unit themselves, as in "40 min each". */
export function statedMinutes(prompt: string, minutes: number) {
  return [...prompt.matchAll(/(\d+(?:\.\d+)?)\s*(m|mins?|minutes?|h|hrs?|hours?)\s*(?:each|per\b|an?\s+(?:question|problem|video|lecture|topic|chapter|page))/gi)]
    .some(([, n, u]) => Number(n) * (/^h/i.test(u) ? 60 : 1) === minutes);
}

/** Uses the learned pace for items that are new to the sprint. Returns a line for each one changed. */
export function applyPace(items: PlanItem[], isNew: (i: PlanItem) => boolean, pace: Map<string, number>, prompt: string) {
  return items.flatMap((i) => {
    const learned = pace.get(i.key);
    if (!learned || !isNew(i) || learned === i.minutesPerUnit || statedMinutes(prompt, i.minutesPerUnit)) return [];
    const usual = i.minutesPerUnit;
    i.minutesPerUnit = learned;
    return [`${i.title} is planned at ${learned} min each instead of ${usual}, based on your focus timer.`];
  });
}
