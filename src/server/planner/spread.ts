import type { Priority } from "@/lib/types";

const RANK: Record<Priority, number> = { high: 0, medium: 1, low: 2 };

/** Gives each task a day: important and long ones first, each to the day with the least work so far. `load` is updated. */
export function spread(list: { id: string; minutes: number; priority: Priority; days: string[] }[], load: Map<string, number>) {
  const out = new Map<string, string>();
  for (const t of [...list].sort((a, b) => RANK[a.priority] - RANK[b.priority] || b.minutes - a.minutes)) {
    const day = t.days.reduce((best, d) => ((load.get(d) ?? 0) < (load.get(best) ?? 0) ? d : best));
    out.set(t.id, day);
    load.set(day, (load.get(day) ?? 0) + t.minutes);
  }
  return out;
}
