import { addDays, weekday } from "@/lib/dates";
import type { Segment, SprintConstraints } from "@/lib/types";
import { mainLabel, portionLabel } from "./labels";
import { normalize, size, subtract, take } from "./segments";
import { PlannerError, type PlanBlock, type PlanItem, type PlanTask } from "./types";

/** An existing task that must stay exactly as it is: completed, or edited by hand. */
export interface FixedTask {
  id: string; itemKey: string; title: string; date: string; minutes: number;
  segments: Segment[] | null; units: number | null; completed: boolean;
}
export interface ScheduleInput {
  items: PlanItem[]; startDate: string; days: number; blockCount: number;
  constraints: SprintConstraints; today: string; fixed?: FixedTask[];
}

/** About two subtasks a week: 7 days → 2, 14 → 4, 21 → 6, 30 → 9. */
export const defaultBlocks = (days: number) => Math.max(1, Math.round(days / 3.5));

const chunk = <T,>(list: T[], n: number) => {
  const out: T[][] = [];
  for (let i = 0, at = 0; i < n; i++) {
    const len = Math.floor(list.length / n) + (i < list.length % n ? 1 : 0);
    out.push(list.slice(at, (at += len)));
  }
  return out;
};
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const minBy = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((a, b) => (f(b) < f(a) ? b : a));

/** Splits a sprint's available days into subtask windows. */
export function windowsFor(startDate: string, days: number, blockCount: number, c: SprintConstraints) {
  const available = Array.from({ length: days }, (_, i) => addDays(startDate, i))
    .filter((d) => !c.offWeekdays.includes(weekday(d)) && !c.offDates.includes(d));
  if (!available.length) throw new PlannerError("Every day in this sprint is marked unavailable. Free up at least one day.");
  const chunks = chunk(available, Math.min(Math.max(1, blockCount), available.length));
  const blocks: PlanBlock[] = chunks.map((x, i) => ({ index: i + 1, from: x[0], to: x.at(-1)! }));
  return { available, chunks, blocks };
}
export const blockForDate = (blocks: PlanBlock[], date: string) => (blocks.find((b) => date <= b.to) ?? blocks.at(-1)!).index;

/** Days each item may use inside one block. Items that wait for another item in the same block get the days after it. */
function stageDays<W extends { item: PlanItem }>(list: W[], days: string[], effort: (w: W) => number) {
  const byKey = new Map(list.map((w) => [w.item.key, w]));
  const chain = (w: W): W[] => { const dep = byKey.get(w.item.dependsOn ?? ""); return dep ? [...chain(dep), w] : [w]; };
  const out = new Map(list.map((w) => [w.item.key, days]));
  for (const root of new Set(list.map((w) => chain(w)[0]))) {
    const family = list.filter((w) => chain(w)[0] === root);
    const depth = Math.max(...family.map((w) => chain(w).length));
    if (depth === 1) continue;
    const total = sum(family.map(effort)) || 1;
    for (let l = 1, start = 0, done = 0; l <= depth; l++) {
      const mine = family.filter((w) => chain(w).length === l);
      done += sum(mine.map(effort));
      // With fewer days than steps, neighbouring steps share a day.
      const from = Math.min(start, days.length - 1);
      const end = l === depth ? days.length : Math.max(from + 1, Math.min(days.length - (depth - l), Math.round((done / total) * days.length)));
      for (const w of mine) out.set(w.item.key, days.slice(from, end));
      start = end;
    }
  }
  return out;
}

interface Job { minutes: number; units: number; allowed: string[]; perDay: Map<string, number> }
/** Evens out days: the biggest pieces go first, always to the lightest day, then moves and swaps close what gap is left. */
function level(jobs: Job[], load: Map<string, number>) {
  const put = (j: Job, d: string, n: number) => { j.perDay.set(d, (j.perDay.get(d) ?? 0) + n); load.set(d, load.get(d)! + n * j.minutes); };
  // Pieces with the fewest days to choose from can't make way for the others, so they go before them.
  for (const j of [...jobs].sort((a, b) => a.allowed.length - b.allowed.length || b.minutes - a.minutes)) {
    for (let i = 0; i < j.units; i++) put(j, minBy(j.allowed, (d) => load.get(d)! * 1000 + (j.perDay.get(d) ?? 0)), 1);
  }
  const days = [...new Set(jobs.flatMap((j) => j.allowed))];
  if (days.length < 2) return;
  for (let guard = 0; guard < 500; guard++) {
    let best: { gain: number; run: () => void } | null = null;
    const from = minBy(days, (d) => -load.get(d)!);
    for (const a of jobs) {
      if (!a.perDay.get(from)) continue;
      for (const to of a.allowed) {
        const gap = load.get(from)! - load.get(to)!;
        // Shifting x minutes across a gap helps when 0 < x < gap, and most when x is half of it.
        const consider = (x: number, run: () => void) => { const gain = x * (gap - x); if (x > 0 && gain > (best?.gain ?? 0)) best = { gain, run }; };
        consider(a.minutes, () => { put(a, from, -1); put(a, to, 1); });
        for (const b of jobs) if (b.perDay.get(to) && b.allowed.includes(from)) consider(a.minutes - b.minutes, () => { put(a, from, -1); put(a, to, 1); put(b, to, -1); put(b, from, 1); });
      }
    }
    if (!best) break;
    (best as { run: () => void }).run();
  }
}

/**
 * Distributes items over a sprint. Deterministic, and the only place where work is divided:
 * AI output is never trusted for arithmetic.
 */
export function schedule(input: ScheduleInput) {
  const { items, startDate, days, constraints, today } = input;
  const fixed = input.fixed ?? [];
  const warnings: string[] = [];
  const limit = Math.max(15, constraints.dailyLimitMinutes);

  const { available, chunks, blocks } = windowsFor(startDate, days, input.blockCount, constraints);
  const blockCount = blocks.length;
  if (blockCount < input.blockCount) warnings.push(`Only ${available.length} days are available, so the sprint has ${blockCount} subtasks.`);

  const openDays = chunks.map((c) => c.filter((d) => d >= today));
  const open = blocks.map((b) => b.index).filter((i) => openDays[i - 1].length);

  const dayLoad = new Map(available.map((d) => [d, 0]));
  const blockLoad = new Array<number>(blockCount + 1).fill(0);
  const tasks: PlanTask[] = fixed.map((f) => {
    const block = blockForDate(blocks, f.date);
    dayLoad.set(f.date, (dayLoad.get(f.date) ?? 0) + f.minutes);
    blockLoad[block] += f.minutes;
    return { itemKey: f.itemKey, block, date: f.date, segments: f.segments, units: f.units, minutes: f.minutes, title: f.title, existingId: f.id, completed: f.completed };
  });
  const fixedOf = (key: string) => tasks.filter((t) => t.itemKey === key && t.existingId);

  // What is still to be planned for each item.
  const work = items.map((item) => {
    const mine = fixedOf(item.key);
    const doneUnits = sum(mine.map((t) => (t.segments ? size(t.segments) : t.units ?? 0)));
    let segments: Segment[] | null = null;
    let units = 0;
    if (item.kind === "range") {
      segments = subtract(item.segments!, mine.flatMap((t) => t.segments ?? []));
      units = size(segments);
    } else if (item.kind === "count") {
      if (doneUnits > item.count!) {
        warnings.push(`${item.title}: ${doneUnits} are already done or fixed, so the total stays at ${doneUnits}.`);
        item.count = doneUnits;
      }
      units = item.count! - doneUnits;
    } else if (item.kind === "single") units = mine.length ? 0 : 1;
    return { item, mine, segments, units };
  });
  if (!open.length && work.some((w) => w.units || w.item.kind === "topic")) {
    throw new PlannerError("This sprint has no days left. Start a new one and the unfinished work will carry over as spillover.");
  }

  // Dependencies: each chain gets consecutive windows of blocks, sized by workload.
  const byKey = new Map(work.map((w) => [w.item.key, w]));
  const depth = (key: string): number => {
    const dep = byKey.get(key)?.item.dependsOn;
    return dep && byKey.has(dep) ? depth(dep) + 1 : 0;
  };
  const root = (key: string): string => {
    const dep = byKey.get(key)?.item.dependsOn;
    return dep && byKey.has(dep) ? root(dep) : key;
  };
  const effort = (w: (typeof work)[number]) => (w.item.kind === "topic" ? open.length : w.units) * w.item.minutesPerUnit;
  const windowOf = (w: (typeof work)[number]) => {
    const chain = work.filter((x) => root(x.item.key) === root(w.item.key));
    const levels = Math.max(...chain.map((x) => depth(x.item.key))) + 1;
    if (levels === 1) return open;
    const perLevel = Array.from({ length: levels }, (_, l) => sum(chain.filter((x) => depth(x.item.key) === l).map(effort)));
    const total = sum(perLevel) || 1;
    const at = depth(w.item.key);
    // Boundaries leave every level at least one block when there are enough of them.
    let start = 0, end = 0;
    for (let l = 0, acc = 0; l <= at; l++) {
      acc += perLevel[l];
      start = Math.min(end, open.length - 1);
      const roomAfter = Math.max(0, levels - 1 - l);
      end = Math.min(open.length, Math.max(start + 1, Math.min(open.length - roomAfter, Math.round((acc / total) * open.length))));
    }
    return open.slice(start, at === levels - 1 ? undefined : end);
  };

  // Step 1: how many units of each item go to each block.
  const share = new Map<string, number[]>();
  const usable = (w: (typeof work)[number]) => {
    const cap = w.item.deadline;
    const window = windowOf(w).filter((b) => !cap || openDays[b - 1][0] <= cap);
    if (window.length) return window;
    if (cap && w.units) warnings.push(`${w.item.title} can't meet its ${cap} deadline; it's scheduled as early as possible.`);
    return open.slice(0, 1);
  };
  const isDense = (w: (typeof work)[number]) => w.item.kind === "topic" || (w.item.kind !== "single" && w.units >= usable(w).length);
  const windows = new Map(work.map((w) => [w.item.key, w.units || w.item.kind === "topic" ? usable(w) : []]));

  for (const w of [...work].sort((a, b) => Number(isDense(b)) - Number(isDense(a)))) {
    const alloc = new Array<number>(blockCount + 1).fill(0);
    share.set(w.item.key, alloc);
    const into = windows.get(w.item.key)!;
    if (!into.length) continue;
    const already = (b: number) => sum(w.mine.filter((t) => t.block === b).map((t) => (t.segments ? size(t.segments) : t.units ?? 1)));

    if (w.item.kind === "topic") {
      // One session per subtask, unless one is already there.
      for (const b of into) if (!already(b)) alloc[b] = 1;
    } else if (w.units >= into.length) {
      // Level the item across blocks; earlier blocks take the remainder. A block that has partly passed takes less.
      const ahead = (b: number) => sum(w.mine.filter((t) => t.block === b && t.date >= today).map((t) => (t.segments ? size(t.segments) : t.units ?? 1)));
      const portion = (b: number) => openDays[b - 1].length / chunks[b - 1].length;
      const has = new Map(into.map((b) => [b, ahead(b)]));
      for (let i = 0; i < w.units; i++) {
        const b = minBy(into, (x) => (has.get(x)! + 1) / portion(x));
        has.set(b, has.get(b)! + 1);
        alloc[b]++;
      }
    } else if (w.units) {
      // Fewer units than blocks: space them evenly, choosing the phase that lands on the lightest blocks.
      const stride = into.length / w.units;
      const options: number[][] = [];
      for (let phase = 0; phase < Math.ceil(stride); phase++) {
        const at = Array.from({ length: w.units }, (_, i) => Math.ceil((i + 1) * stride) - 1 - phase);
        if (at[0] >= 0) options.push(at.map((i) => into[i]));
      }
      if (w.item.priority === "high" || w.item.deadline) options.reverse();
      const best = minBy(options, (o) => Math.max(...o.map((b) => blockLoad[b] + already(b) * 1000)) * 1e4 + sum(o.map((b) => blockLoad[b])));
      for (const b of best) alloc[b]++;
    }
    alloc.forEach((n, b) => { blockLoad[b] += n * w.item.minutesPerUnit; });
  }

  // Even shares can overfill a block that has fewer free days. Move units to blocks with room.
  const free = (b: number) => openDays[b - 1].length * limit - blockLoad[b];
  for (const from of open) {
    for (let guard = 0; free(from) < 0 && guard < 1000; guard++) {
      const movable = work.filter((w) => w.item.kind !== "topic" && share.get(w.item.key)![from] > 0)
        .flatMap((w) => windows.get(w.item.key)!.filter((b) => free(b) >= w.item.minutesPerUnit).map((b) => ({ w, b })));
      if (!movable.length) break;
      const { w, b } = minBy(movable, (m) => -free(m.b));
      const alloc = share.get(w.item.key)!;
      alloc[from]--; alloc[b]++;
      blockLoad[from] -= w.item.minutesPerUnit; blockLoad[b] += w.item.minutesPerUnit;
    }
  }

  // Step 2: spread each block's portions over its days, so that every day carries about the same.
  const rank = { high: 0, medium: 1, low: 2 };
  const order = [...work].sort((a, b) =>
    depth(a.item.key) - depth(b.item.key)
    || Number(b.item.spillover) - Number(a.item.spillover)
    || rank[a.item.priority] - rank[b.item.priority]);
  const cursor = new Map(work.map((w) => [w.item.key, w.segments ?? []]));
  const overloaded = new Set<number>();

  for (const block of open) {
    const here = order.filter((w) => share.get(w.item.key)![block]);
    const stages = stageDays(here, openDays[block - 1], (w) => share.get(w.item.key)![block] * w.item.minutesPerUnit);
    const jobs = here.map((w) => {
      let allowed = stages.get(w.item.key)!;
      if (w.item.deadline) {
        const inTime = allowed.filter((d) => d <= w.item.deadline!);
        allowed = inTime.length ? inTime : openDays[block - 1].slice(0, 1);
      }
      if (w.item.dependsOn) {
        const ready = tasks.filter((t) => t.itemKey === w.item.dependsOn).reduce((m, t) => (t.date > m ? t.date : m), "");
        const later = allowed.filter((d) => d >= ready);
        allowed = later.length ? later : openDays[block - 1].slice(-1);
      }
      return { w, minutes: w.item.minutesPerUnit, units: share.get(w.item.key)![block], allowed, perDay: new Map<string, number>() };
    });
    level(jobs, dayLoad);
    for (const { w: { item }, perDay } of jobs) {
      // Number the portions in day order so that ranges always move forward.
      for (const [date, n] of [...perDay].filter(([, n]) => n).sort(([a], [b]) => (a < b ? -1 : 1))) {
        if (dayLoad.get(date)! > limit) overloaded.add(block);
        let segments: Segment[] | null = null;
        if (item.kind === "range") {
          const [mine, rest] = take(cursor.get(item.key)!, n);
          segments = mine;
          cursor.set(item.key, rest);
        }
        const units = item.kind === "topic" ? null : n;
        tasks.push({ itemKey: item.key, block, date, segments, units, minutes: n * item.minutesPerUnit, title: portionLabel(item, segments, units) });
      }
    }
  }
  if (overloaded.size) {
    warnings.push(`Subtask ${[...overloaded].join(", ")} goes over your daily limit of ${limit} minutes. Try a longer sprint, a higher limit or fewer items.`);
  }

  assertComplete(items, tasks);
  tasks.sort((a, b) => a.block - b.block || (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return { blocks, tasks, blockCount, warnings };
}

/** Planned work must equal the original work: nothing skipped, nothing twice. */
export function assertComplete(items: PlanItem[], tasks: PlanTask[]) {
  for (const item of items) {
    const mine = tasks.filter((t) => t.itemKey === item.key);
    if (item.kind === "range") {
      const all = mine.filter((t) => !t.existingId).flatMap((t) => t.segments ?? []);
      const raw = sum(all.map(([a, b]) => b - a + 1));
      const everything = normalize(mine.flatMap((t) => t.segments ?? []));
      if (raw !== size(all) || subtract(item.segments!, everything).length) throw new Error(`Plan does not cover ${mainLabel(item)}`);
    } else if (item.kind === "count" && sum(mine.map((t) => t.units ?? 0)) !== item.count) {
      throw new Error(`Plan does not add up to ${mainLabel(item)}`);
    }
  }
}
