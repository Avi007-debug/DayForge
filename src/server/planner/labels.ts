import { formatSegments, normalize } from "./segments";
import type { PlanItem, SprintPlan } from "./types";
import type { Segment } from "@/lib/types";
import { KNOWN } from "./vocabulary";

const isBrand = (title: string) => KNOWN.some((k) => k.brand && k.title === title);
const amount = (n: number, unit: string | null) => {
  if (!unit) return `${n}`;
  if (unit === "Qs") return n === 1 ? "1 Q" : `${n} Qs`;
  return `${n} ${n === 1 && unit.endsWith("s") ? unit.slice(0, -1) : unit}`;
};

/** The main-task line, e.g. "DSA — Binary Search Revision (32 Qs)". */
export function mainLabel(i: PlanItem) {
  if (i.kind === "count" && i.unit === i.title) return amount(i.count!, i.unit);
  const name = i.category === "dsa" && i.kind !== "single" && !isBrand(i.title) ? `DSA — ${i.longTitle}` : i.longTitle;
  if (i.kind === "range") return `${name} — ${formatSegments(i.segments!)}${i.unit ? ` ${i.unit}` : ""}`;
  if (i.kind === "count") return `${name} (${amount(i.count!, i.unit)})`;
  return name;
}

/** A portion of an item, e.g. "Binary Search — 8 Qs". */
export function portionLabel(i: PlanItem, segments: Segment[] | null, units: number | null) {
  if (segments?.length) return `${i.title} — ${formatSegments(segments)}`;
  if (i.kind === "count" && units) return i.unit === i.title ? amount(units, i.unit) : `${i.title} — ${amount(units, i.unit)}`;
  return i.longTitle;
}

/** One line per item in a block, merging portions that were split over several days. */
export function blockLines(plan: Pick<SprintPlan, "items" | "tasks">, block: number) {
  return plan.items.flatMap((item) => {
    const mine = plan.tasks.filter((t) => t.itemKey === item.key && t.block === block);
    if (!mine.length) return [];
    const segs = mine.flatMap((t) => t.segments ?? []);
    const units = mine.reduce((n, t) => n + (t.units ?? 0), 0);
    return [{ item, label: portionLabel(item, segs.length ? normalize(segs) : null, units || null), tasks: mine }];
  });
}

export function planToText(plan: Pick<SprintPlan, "items" | "tasks" | "blocks">) {
  const spill = plan.items.filter((i) => i.spillover);
  const main = plan.items.filter((i) => !i.spillover);
  return [
    "This Sprint", "",
    "Spillover:", ...(spill.length ? spill.map((i) => `- ${mainLabel(i)}`) : ["- None"]), "",
    "Main Task:", ...main.map(mainLabel),
    ...plan.blocks.flatMap((b) => ["", `Subtask ${b.index}:`, ...blockLines(plan, b.index).map((l) => l.label)]),
  ].join("\n");
}
