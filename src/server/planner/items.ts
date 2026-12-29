import { size, subtract, union } from "./segments";
import type { Interpretation, Op, PlanItem } from "./types";
import { findKnown, guessCategory, slug } from "./vocabulary";
import { mainLabel } from "./labels";
import { isManual } from "./manual";

/** `op` is given when looking for the item to change, which must not turn a hand-added task into a range or count. */
const find = (items: PlanItem[], title: string, op?: Op) => {
  const key = slug(findKnown(title)?.title ?? title);
  const own = items.filter((i) => !i.spillover && !isManual(i.key));
  return own.find((i) => i.key === key)
    ?? (op?.segments?.length || op?.count ? undefined : items.find((i) => isManual(i.key) && slug(i.title) === slug(title)))
    ?? own.find((i) => i.key.includes(key) || key.includes(i.key));
};

function create(op: Op): PlanItem {
  const known = findKnown(op.title);
  const title = known && op.title.length <= known.title.length + 12 ? known.title : op.title;
  const kind = op.kind ?? (op.segments?.length ? "range" : op.count ? "count" : "topic");
  return {
    key: slug(title), title,
    longTitle: op.longTitle || title,
    category: op.category ?? guessCategory(op.title),
    kind,
    segments: kind === "range" ? union(op.segments ?? [], []) : null,
    count: kind === "count" ? op.count ?? 1 : null,
    unit: title === "VC" ? "VC" : op.unit ?? (kind === "count" ? known?.unit ?? null : null),
    minutesPerUnit: op.minutesPerUnit ?? known?.minutes ?? 45,
    priority: op.priority ?? "medium",
    deadline: op.deadline ?? null,
    dependsOn: null,
    spillover: false,
  };
}

/** Applies operations to a sprint's items. Pure: returns new items plus a readable change list. */
export function applyOps(existing: PlanItem[], interpretation: Interpretation) {
  const items = existing.map((i) => ({ ...i }));
  const changes: string[] = [];
  const warnings: string[] = [];

  for (const op of interpretation.ops) {
    const item = find(items, op.title, op);
    if (op.action === "remove") {
      if (!item) { warnings.push(`"${op.title}" isn't in this sprint, so there was nothing to remove.`); continue; }
      // "Remove CSES 10-15" and "remove 1 VC" take away part of an item.
      const left = item.segments && op.segments?.length ? subtract(item.segments, op.segments) : null;
      if (left?.length) { item.segments = left; changes.push(`Reduced to ${mainLabel(item)}`); }
      else if (item.count && op.count && op.count < item.count) { item.count -= op.count; changes.push(`Reduced to ${mainLabel(item)}`); }
      else { items.splice(items.indexOf(item), 1); changes.push(`Removed ${mainLabel(item)}`); }
      for (const i of items) if (!items.some((x) => x.key === i.dependsOn)) i.dependsOn = null;
      continue;
    }
    if (!item) {
      const made = create(op);
      items.push(made);
      changes.push(`Added ${mainLabel(made)}`);
      continue;
    }

    const before = mainLabel(item);
    if (op.priority) item.priority = op.priority;
    if (op.deadline) item.deadline = op.deadline;
    if (op.minutesPerUnit && op.action === "set") item.minutesPerUnit = op.minutesPerUnit;
    if (op.longTitle && op.longTitle.length > item.longTitle.length && op.longTitle.startsWith(item.title)) item.longTitle = op.longTitle;

    const toCount = (n: number) => {
      item.kind = "count"; item.count = n; item.segments = null;
      item.unit = op.unit ?? item.unit ?? "Qs";
      item.minutesPerUnit = op.minutesPerUnit ?? item.minutesPerUnit;
    };
    if (op.segments?.length) {
      if (item.kind === "range" && op.action === "add") {
        const overlap = size(item.segments!) + size(op.segments) - size(union(item.segments!, op.segments));
        if (overlap) warnings.push(`${overlap} of the ${item.title} numbers were already in the sprint and were not added twice.`);
        item.segments = union(item.segments!, op.segments);
      } else if (item.kind === "count" && op.action === "add") {
        const made = { ...create(op), key: `${item.key}-numbered` };
        const twin = items.find((i) => i.key === made.key);
        if (twin) twin.segments = union(twin.segments!, made.segments!); else items.push(made);
        changes.push(`Added ${mainLabel(made)}`);
        continue;
      } else { item.kind = "range"; item.segments = union(op.segments, []); item.count = null; item.unit = op.unit ?? item.unit; }
    } else if (op.count) {
      if (item.kind === "range" && op.action === "add") {
        const last = item.segments!.at(-1)![1];
        item.segments = union(item.segments!, [[last + 1, last + op.count]]);
      } else if (item.kind === "range") {
        const first = item.segments![0][0];
        item.segments = [[first, first + op.count - 1]];
      } else toCount(op.action === "add" && item.kind === "count" ? item.count! + op.count : op.count);
    }
    const after = mainLabel(item);
    if (after !== before) changes.push(`${before} is now ${after}`);
    else if (!op.deadline && !op.priority && !op.after) warnings.push(`${before} is already in the sprint, so it was not added twice.`);
    else changes.push(`Updated ${after}`);
  }

  for (const op of interpretation.ops) {
    if (!op.after) continue;
    const item = find(items, op.title);
    const target = find(items, op.after);
    if (!item || !target || item === target) { warnings.push(`Couldn't find "${op.after}" to schedule ${op.title} after it.`); continue; }
    let cursor: PlanItem | undefined = target;
    while (cursor && cursor !== item) cursor = items.find((i) => i.key === cursor!.dependsOn);
    if (cursor === item) warnings.push(`${item.title} and ${target.title} depend on each other; that dependency was ignored.`);
    else item.dependsOn = target.key;
  }
  return { items, changes, warnings };
}

/** Leaves spillover alone and drops any of its numbers from the new items' ranges being planned twice. */
export function mergeSpillover(items: PlanItem[], spill: PlanItem[]) {
  const kept: PlanItem[] = [];
  for (const s of spill) {
    const twin = items.find((i) => i.key === s.key);
    if (twin?.segments && s.segments) {
      const segments = subtract(s.segments, twin.segments);
      if (!segments.length) continue;
      kept.push({ ...s, segments });
    } else kept.push(s);
  }
  return [...kept.map((s) => ({ ...s, key: `spill-${s.key.replace(/^spill-/, "")}`, spillover: true, dependsOn: null, deadline: null })), ...items];
}
