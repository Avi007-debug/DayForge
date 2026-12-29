import { addDays, weekday } from "@/lib/dates";
import type { SprintConstraints } from "@/lib/types";

/** Tasks a person put in the sprint themselves. Each has an item of its own, found by this key. */
export const manualKey = (taskId: string) => `manual-${taskId}`;
export const isManual = (key: string | null | undefined) => /^(spill-)?manual-/.test(key ?? "");

/** The day from `from` on with the least planned work, skipping days off. Null once the sprint is over. */
export function lightestDay(s: { startDate: string; days: number; constraints: SprintConstraints; tasks: { date: string; minutes: number }[] }, from: string) {
  const load = new Map<string, number>();
  for (const t of s.tasks) load.set(t.date, (load.get(t.date) ?? 0) + t.minutes);
  const days = Array.from({ length: s.days }, (_, i) => addDays(s.startDate, i)).filter((d) => d >= from);
  const working = days.filter((d) => !s.constraints.offWeekdays.includes(weekday(d)) && !s.constraints.offDates.includes(d));
  return (working.length ? working : days).reduce<string | null>((best, d) => (best === null || (load.get(d) ?? 0) < (load.get(best) ?? 0) ? d : best), null);
}
