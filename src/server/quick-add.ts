import * as chrono from "chrono-node";
import { fromMinutes } from "@/lib/dates";
import type { Category, Priority } from "@/lib/types";
import { guessCategory } from "./planner/vocabulary";

/** "Complete 5 CSES questions tomorrow at 7 PM for 1h !high" to task fields. */
export function parseQuickAdd(input: string, now: { date: string; time: string }) {
  let text = ` ${input.trim()} `;
  let durationMinutes: number | undefined;
  let priority: Priority | undefined;
  let recurrence: { freq: "daily" | "weekly"; weekdays: number[]; until: null } | undefined;

  text = text.replace(/\sfor\s+(\d+(?:\.\d+)?)\s*(h|hrs?|hours?|m|mins?|minutes?)\b/i, (_, n, u) => {
    durationMinutes = Math.min(1440, Math.max(5, Math.round(Number(n) * (/^h/i.test(u) ? 60 : 1)))); return " ";
  });
  text = text.replace(/\s!?(high|low|medium) priority\b|\s!(high|low|medium)\b/i, (_, a, b) => { priority = (a ?? b).toLowerCase(); return " "; });
  text = text.replace(/\b(every ?day|daily)\b/i, () => { recurrence = { freq: "daily", weekdays: [], until: null }; return " "; });
  text = text.replace(/\bevery\s+((?:sun|mon|tue|wed|thu|fri|sat)[a-z]*)\b/i, (_, d: string) => {
    const w = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"].indexOf(d.slice(0, 3).toLowerCase());
    recurrence = { freq: "weekly", weekdays: [w], until: null };
    return ` ${d} `;
  });

  const [y, m, d] = now.date.split("-").map(Number);
  const ref = new Date(y, m - 1, d, Number(now.time.slice(0, 2)), Number(now.time.slice(3)));
  let date = now.date;
  let startTime: string | null = null;
  const hit = chrono.en.GB.parse(text, ref, { forwardDate: true })[0];
  if (hit) {
    const p = (v: number | null, n = 2) => String(v).padStart(n, "0");
    date = `${hit.start.get("year")}-${p(hit.start.get("month"))}-${p(hit.start.get("day"))}`;
    if (hit.start.isCertain("hour")) {
      startTime = `${p(hit.start.get("hour"))}:${p(hit.start.get("minute"))}`;
      if (hit.end?.isCertain("hour")) {
        const mins = (hit.end.date().getTime() - hit.start.date().getTime()) / 60_000;
        if (mins >= 5 && mins <= 1440) durationMinutes ??= mins;
      }
    }
    text = text.slice(0, hit.index) + " " + text.slice(hit.index + hit.text.length);
  }
  const title = text.replace(/\s+/g, " ").replace(/[\s.,;]+$/, "").replace(/\s+(on|at|by|in)$/i, "").trim() || input.trim();
  return { title: title[0].toUpperCase() + title.slice(1), date, startTime: startTime && fromMinutes(Number(startTime.slice(0, 2)) * 60 + Number(startTime.slice(3))), durationMinutes, priority, recurrence, category: guessCategory(title) as Category };
}
