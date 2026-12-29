import { describe, expect, it } from "vitest";
import { addDays, weekday } from "@/lib/dates";
import { interpretWithRules } from "@/server/planner/interpret";
import { applyOps, mergeSpillover } from "@/server/planner/items";
import { mainLabel, planToText } from "@/server/planner/labels";
import { lightestDay, manualKey } from "@/server/planner/manual";
import { applyPace, learnPace, statedMinutes } from "@/server/planner/pace";
import { defaultBlocks, schedule, type FixedTask } from "@/server/planner/schedule";
import { size } from "@/server/planner/segments";
import { spread } from "@/server/planner/spread";
import type { PlanItem, PlanTask } from "@/server/planner/types";

const today = "2026-12-28"; // a Monday
const base = { dailyLimitMinutes: 180, offWeekdays: [] as number[], offDates: [] as string[] };

function plan(prompt: string, prev: PlanItem[] = [], fixed: FixedTask[] = [], opts: Partial<{ today: string; blocks: number; days: number }> = {}) {
  const i = interpretWithRules(prompt, today);
  const { items, changes, warnings } = applyOps(prev, i);
  const days = i.days ?? opts.days ?? 14;
  const s = schedule({
    items, startDate: today, days, blockCount: i.blocks ?? opts.blocks ?? defaultBlocks(days), today: opts.today ?? today, fixed,
    constraints: { ...base, dailyLimitMinutes: i.dailyLimitMinutes ?? 180, offWeekdays: i.offWeekdays ?? [], offDates: i.offDates ?? [] },
  });
  return { ...s, items, changes, warnings: [...warnings, ...s.warnings] };
}
const minutesByDay = (tasks: PlanTask[]) => {
  const m = new Map<string, number>();
  for (const t of tasks) m.set(t.date, (m.get(t.date) ?? 0) + t.minutes);
  return m;
};

describe("the brief's examples", () => {
  it.each([
    "Give me a sprint plan:\nCSES 1-15 questions\nSystem Design 31-40\n2 VC",
    "eg Cses 1-15 qs\nSystem 31-40\n2VC".replace("eg ", ""),
    "CSES 1-15 questions, System Design 31-40 and 2 VC",
    "CSES 1-15 questions System Design 31-40 2 VC",
  ])("plans CSES, System Design and VC: %j", (prompt) => {
    expect(planToText(plan(prompt))).toBe(`This Sprint

Spillover:
- None

Main Task:
CSES — 1–15 Qs
System Design — 31–40
2 VC

Subtask 1:
CSES — 1–4
System Design — 31–33

Subtask 2:
CSES — 5–8
System Design — 34–36
1 VC

Subtask 3:
CSES — 9–12
System Design — 37–38

Subtask 4:
CSES — 13–15
System Design — 39–40
1 VC`);
  });

  it.each(["Add 32 binary search questions and 2 VC also.", "32 binary search\n2 vc also"])("adds details to a sprint: %j", (more) => {
    const first = plan("sprint plan\n dsa binary revision\nsystem design 1-4");
    expect(planToText(first)).toContain("Main Task:\nDSA — Binary Search Revision\nSystem Design — 1–4\n\nSubtask 1:\nBinary Search Revision\nSystem Design — 1\n");
    expect(planToText(plan(more, first.items))).toBe(`This Sprint

Spillover:
- None

Main Task:
DSA — Binary Search Revision (32 Qs)
System Design — 1–4
2 VC

Subtask 1:
Binary Search — 8 Qs
System Design — 1

Subtask 2:
Binary Search — 8 Qs
System Design — 2
1 VC

Subtask 3:
Binary Search — 8 Qs
System Design — 3

Subtask 4:
Binary Search — 8 Qs
System Design — 4
1 VC`);
  });
});

describe("interpreting", () => {
  const labels = (p: string) => plan(p).items.map(mainLabel);
  it("reads list and range variations", () => {
    expect(labels("CSES 1-5, 8-10")).toEqual(["CSES — 1–5, 8–10 Qs"]);
    expect(labels("leetcode 20\nSD 3 to 9")).toEqual(["LeetCode (20 Qs)", "System Design — 3–9"]);
    expect(labels("DBMS chapters 1-5 and 3 video lectures")).toEqual(["DBMS — 1–5 chapters", "3 VC"]);
    expect(labels("- Submit resume\n- Build portfolio website")).toEqual(["Submit Resume", "Build Portfolio Website"]);
  });
  it("reads limits, off days, length and split", () => {
    const i = interpretWithRules("CSES 1-20 in 3 weeks, max 2 hours a day, no weekends, 5 subtasks", today);
    expect(i).toMatchObject({ days: 21, dailyLimitMinutes: 120, offWeekdays: [0, 6], blocks: 5 });
    expect(i.ops).toHaveLength(1);
    expect(interpretWithRules("CSES 1-4\nskip 1 Jan", today).offDates).toEqual(["2027-01-01"]);
  });
  it("reads deadlines and dependencies", () => {
    const i = interpretWithRules("Submit DBMS assignment by Friday\nGraphs revision after CSES\nCSES 1-8", today);
    expect(i.ops[0].deadline).toBe("2027-01-01");
    expect(i.ops[1].after).toBe("CSES");
  });
});

describe("distribution rules", () => {
  it("covers every number exactly once for many shapes", () => {
    for (const n of [1, 2, 3, 5, 7, 15, 31, 100]) for (const days of [1, 3, 7, 14, 30]) {
      const p = plan(`CSES 11-${10 + n}\n${n} VC\n${n} graph questions`, [], [], { days });
      const nums = p.tasks.filter((t) => t.itemKey === "cses").flatMap((t) => t.segments!.flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a + i)));
      expect(nums).toEqual(Array.from({ length: n }, (_, i) => 11 + i));
      expect(p.tasks.filter((t) => t.itemKey === "vc").reduce((s, t) => s + t.units!, 0)).toBe(n);
    }
  });
  it("spreads each subtask evenly over its days", () => {
    for (const prompt of ["CSES 1-15\nSystem Design 31-40\n2 VC", "CSES 1-40\nSystem Design 1-10\nGraphs revision\n4 VC", "32 binary search\nSubmit resume", "CSES 1-40\nmax 2 hours a day\nno weekends"]) for (const days of [7, 14, 21]) {
      const p = plan(prompt, [], [], { days });
      const load = minutesByDay(p.tasks);
      for (const b of p.blocks) {
        const mine = p.tasks.filter((t) => t.block === b.index);
        const sizes = mine.flatMap((t) => Array<number>(t.units ?? 1).fill(t.minutes / (t.units ?? 1)));
        const dates = Array.from({ length: 21 }, (_, i) => addDays(b.from, i)).filter((d) => d <= b.to && !(prompt.includes("weekends") && [0, 6].includes(weekday(d))));
        const loads = dates.map((d) => load.get(d) ?? 0);
        // Never further apart than one piece of work, so no day is empty while another has two.
        expect(Math.max(...loads) - Math.min(...loads)).toBeLessThanOrEqual(Math.max(...sizes));
      }
    }
  });
  it("gives a subtask that is partly over a smaller share", () => {
    const start = plan("CSES 1-40");
    const p = plan("", start.items, [], { today: "2026-12-31" }); // Only the last of subtask 1's four days is left.
    const loads = [...minutesByDay(p.tasks).values()];
    expect(Math.max(...loads) - Math.min(...loads)).toBeLessThanOrEqual(60);
  });
  it("keeps to the daily limit and skips off days", () => {
    const p = plan("CSES 1-24\nSystem Design 1-8\nmax 2 hours a day\nno weekends");
    expect(p.warnings).toEqual([]);
    for (const [day, m] of minutesByDay(p.tasks)) {
      expect(m).toBeLessThanOrEqual(120);
      expect([0, 6]).not.toContain(new Date(day).getUTCDay());
    }
  });
  it("warns instead of hiding an impossible load", () => {
    expect(plan("CSES 1-200 in 7 days").warnings.join()).toMatch(/daily limit/);
  });
  it("meets deadlines", () => {
    const p = plan("CSES 1-6 by Friday\nSystem Design 1-8");
    expect(p.tasks.filter((t) => t.itemKey === "cses").every((t) => t.date <= "2027-01-01")).toBe(true);
  });
  it("finishes a prerequisite before what depends on it", () => {
    for (const days of [2, 7, 14]) {
      const p = plan("System Design 1-6 after CSES\nCSES 1-8\nGraphs revision after System Design", [], [], { days });
      const dates = (k: string) => p.tasks.filter((t) => t.itemKey === k).map((t) => t.date).sort();
      expect(dates("cses").at(-1)! <= dates("system-design")[0]).toBe(true);
      expect(dates("system-design").at(-1)! <= dates("graphs")[0]).toBe(true);
    }
  });
});

describe("updating a sprint", () => {
  const start = plan("CSES 1-15\n2 VC");
  const done = start.tasks.filter((t) => t.block === 1);
  const fixed: FixedTask[] = done.map((t, i) => ({ id: `t${i}`, itemKey: t.itemKey, title: t.title, date: t.date, minutes: t.minutes, segments: t.segments, units: t.units, completed: true }));

  it("keeps completed tasks and rebalances the rest from today on", () => {
    const p = plan("add CSES 16-25", start.items, fixed, { today: "2027-01-02" });
    expect(p.tasks.filter((t) => t.completed).map((t) => t.existingId)).toEqual(fixed.map((f) => f.id));
    const fresh = p.tasks.filter((t) => !t.existingId);
    expect(fresh.every((t) => t.date >= "2027-01-02")).toBe(true);
    expect(size(p.tasks.filter((t) => t.itemKey === "cses").flatMap((t) => t.segments!))).toBe(25);
  });
  it("does not duplicate overlapping numbers", () => {
    const p = plan("add CSES 10-20", start.items);
    expect(mainLabel(p.items[0])).toBe("CSES — 1–20 Qs");
    expect(p.warnings.join()).toMatch(/6 of the CSES/);
  });
  it("sums, sets and removes", () => {
    expect(mainLabel(plan("add 3 VC", start.items).items[1])).toBe("5 VC");
    expect(mainLabel(plan("change VC to 3", start.items).items[1])).toBe("3 VC");
    expect(plan("remove VC", start.items).items.map((i) => i.key)).toEqual(["cses"]);
    expect(mainLabel(plan("add 5 more CSES questions", start.items).items[0])).toBe("CSES — 1–20 Qs");
  });
  it("never plans fewer than what is already done", () => {
    const vc: FixedTask[] = [{ id: "a", itemKey: "vc", title: "2 VC", date: today, minutes: 120, segments: null, units: 2, completed: true }];
    const p = plan("change VC to 1", start.items, vc);
    expect(mainLabel(p.items[1])).toBe("2 VC");
  });
  it("leaves tasks added by hand alone, and removes them by name", () => {
    const own: PlanItem = { key: manualKey("a"), title: "Solve 5 CSES questions", longTitle: "Solve 5 CSES questions", category: "dsa", kind: "single", segments: null, count: null, unit: null, minutesPerUnit: 60, priority: "medium", deadline: null, dependsOn: null, spillover: false };
    const kept: FixedTask = { id: "a", itemKey: own.key, title: own.title, date: "2026-12-30", minutes: 60, segments: null, units: 1, completed: false };
    const p = plan("add CSES 1-10", [own], [kept]);
    expect(p.items.map(mainLabel)).toEqual(["Solve 5 CSES questions", "CSES — 1–10 Qs"]);
    expect(p.tasks.filter((t) => t.itemKey === own.key)).toMatchObject([{ existingId: "a", date: "2026-12-30" }]);
    const buy = { ...own, title: "Buy milk", longTitle: "Buy milk" };
    expect(plan("remove buy milk", [buy, ...start.items]).items.map((i) => i.key)).toEqual(["cses", "vc"]);
  });
  it("finds the lightest day that isn't a day off", () => {
    const s = { startDate: today, days: 5, constraints: { ...base, offWeekdays: [3] }, tasks: [{ date: "2026-12-28", minutes: 30 }, { date: "2026-12-29", minutes: 60 }, { date: "2026-12-31", minutes: 20 }, { date: "2027-01-01", minutes: 90 }] };
    expect(lightestDay(s, today)).toBe("2026-12-31");
    expect(lightestDay(s, "2027-01-02")).toBeNull();
  });
  it("refuses when no days are left", () => {
    expect(() => plan("add 2 VC", start.items, [], { today: "2027-02-01" })).toThrow(/no days left/);
  });
});

describe("learning from the focus timer", () => {
  it("uses the middle pace once there is enough timed work", () => {
    const rows = [{ key: "cses", units: 2, minutes: 84 }, { key: "cses", units: 1, minutes: 38 }, { key: "cses", units: 1, minutes: 240 }, { key: "vc", units: 5, minutes: 300 }, { key: "dbms", units: 1, minutes: 50 }, { key: "dbms", units: 1, minutes: 50 }];
    expect([...learnPace(rows)]).toEqual([["cses", 40]]);
  });
  it("changes new items only, and never a time the person gave", () => {
    const items = () => applyOps([], interpretWithRules("CSES 1-4\n2 VC", today)).items;
    const pace = new Map([["cses", 45], ["vc", 60]]);
    const a = items();
    expect(applyPace(a, () => true, pace, "CSES 1-4")).toEqual(["CSES is planned at 45 min each instead of 30, based on your focus timer."]);
    expect(a[0].minutesPerUnit).toBe(45);
    expect(applyPace(items(), () => true, pace, "CSES 1-4, 30 min each")).toEqual([]);
    expect(applyPace(items(), () => false, pace, "CSES 1-4")).toEqual([]);
    expect(statedMinutes("1 hour per video, max 30 min a day", 60) && !statedMinutes("max 30 min a day", 30)).toBe(true);
  });
});

it("spreads missed tasks over the lightest days, important ones first", () => {
  const days = ["2026-12-28", "2026-12-29", "2026-12-30"];
  const load = new Map([["2026-12-28", 60], ["2026-12-29", 0]]);
  const at = spread([{ id: "low", minutes: 30, priority: "low", days }, { id: "big", minutes: 60, priority: "medium", days }, { id: "top", minutes: 30, priority: "high", days }, { id: "tied", minutes: 30, priority: "low", days: days.slice(0, 1) }], load);
  expect(Object.fromEntries(at)).toEqual({ top: "2026-12-29", big: "2026-12-30", low: "2026-12-29", tied: "2026-12-28" });
});

it("keeps spillover separate and out of the new range", () => {
  const old = plan("CSES 1-15").items;
  const next = plan("CSES 14-30").items;
  const merged = mergeSpillover(next, [{ ...old[0], segments: [[12, 15]] }]);
  expect(merged.map(mainLabel)).toEqual(["CSES — 12–13 Qs", "CSES — 14–30 Qs"]);
  expect(merged[0].spillover).toBe(true);
});
