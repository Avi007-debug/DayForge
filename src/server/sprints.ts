import "server-only";
import { and, asc, desc, eq, inArray, isNull, lt } from "drizzle-orm";
import { z } from "zod";
import { getDb, sprintDrafts, sprintItems, sprints, subtasks, tasks, type DB } from "@/db";
import { addDays, formatDate } from "@/lib/dates";
import { PROVIDER_LABEL } from "@/lib/types";
import { interpret, type Interpreted } from "./ai/interpret";
import type { User } from "./auth";
import { paceOf } from "./focus";
import { HttpError, notFound } from "./http";
import { applyOps, mergeSpillover } from "./planner/items";
import { mainLabel } from "./planner/labels";
import { isManual } from "./planner/manual";
import { applyPace } from "./planner/pace";
import { blockForDate, defaultBlocks, schedule, windowsFor, type FixedTask } from "./planner/schedule";
import { size, union } from "./planner/segments";
import { PlannerError, type Interpretation, type PlanItem, type SprintPlan } from "./planner/types";
import { localToday, syncReminders, zDate } from "./tasks";

type SprintRow = typeof sprints.$inferSelect;
type ItemRow = typeof sprintItems.$inferSelect;

const settings = {
  name: z.string().trim().max(80).optional(),
  days: z.number().int().min(1, "A sprint needs at least one day.").max(180, "A sprint can be at most 180 days.").optional(),
  blocks: z.number().int().min(1).max(60).optional(),
  dailyLimitMinutes: z.number().int().min(15).max(1440).optional(),
  offWeekdays: z.array(z.number().int().min(0).max(6)).max(7).optional(),
  offDates: z.array(zDate).max(180).optional(),
};
export const previewSchema = z.object({
  /** Reuses an earlier preview's reading of the prompt, so changing a setting doesn't call the AI again. */
  draftId: z.uuid().optional(),
  prompt: z.string().trim().max(4000, "Keep the prompt under 4,000 characters.").default(""),
  startDate: zDate.optional(),
  includeSpillover: z.boolean().default(true),
  ...settings,
});
type PreviewInput = z.infer<typeof previewSchema>;
interface Draft { plan: SprintPlan; interpreted: Interpreted; prompt: string }

const toItem = (r: ItemRow): PlanItem => ({
  key: r.key, title: r.title, longTitle: r.longTitle, category: r.category, kind: r.kind, segments: r.segments, count: r.count, unit: r.unit,
  minutesPerUnit: r.minutesPerUnit, priority: r.priority, deadline: r.deadline, dependsOn: r.dependsOn, spillover: r.spillover,
});

async function rows(sprintId: string) {
  const db = await getDb();
  const [items, list] = await Promise.all([
    db.select().from(sprintItems).where(eq(sprintItems.sprintId, sprintId)).orderBy(asc(sprintItems.position)),
    db.select().from(tasks).where(eq(tasks.sprintId, sprintId)).orderBy(asc(tasks.date), asc(tasks.createdAt), asc(tasks.id)),
  ]);
  return { items: items.map(toItem), tasks: list };
}
export async function ownSprint(user: User, id: string) {
  const [s] = await (await getDb()).select().from(sprints).where(and(eq(sprints.id, id), eq(sprints.userId, user.id)));
  if (!s) throw notFound("Sprint");
  return s;
}
export async function activeSprint(userId: string) {
  const [s] = await (await getDb()).select().from(sprints).where(and(eq(sprints.userId, userId), eq(sprints.status, "active"))).orderBy(desc(sprints.createdAt)).limit(1);
  return s ?? null;
}

export async function sprintView(s: SprintRow) {
  const { items, tasks: list } = await rows(s.id);
  const { blocks } = windowsFor(s.startDate, s.days, s.blockCount, s.constraints);
  const total = list.reduce((n, t) => n + t.durationMinutes, 0);
  const done = list.reduce((n, t) => n + (t.completedAt ? t.durationMinutes : 0), 0);
  return {
    ...s, items, blocks, endDate: addDays(s.startDate, s.days - 1),
    tasks: list.map((t) => ({ ...t, itemKey: t.sprintItemKey!, block: blockForDate(blocks, t.date), minutes: t.durationMinutes })),
    progress: total ? Math.round((done / total) * 100) : 0,
    completedTasks: list.filter((t) => t.completedAt).length,
  };
}

/** Unfinished work of a sprint, as items. */
function unfinished(items: PlanItem[], list: (typeof tasks.$inferSelect)[]): PlanItem[] {
  return items.flatMap((item): PlanItem[] => {
    const open = list.filter((t) => t.sprintItemKey === item.key && !t.completedAt && !t.spilledAt);
    if (!open.length) return [];
    if (item.kind === "range") { const segments = union(open.flatMap((t) => t.segments ?? []), []); return size(segments) ? [{ ...item, segments }] : []; }
    if (item.kind === "count") return [{ ...item, count: open.reduce((n, t) => n + (t.units ?? 0), 0) }];
    // One catch-up session is enough for a repeated topic.
    return [{ ...item, kind: "single" }];
  });
}
export async function spilloverFrom(userId: string) {
  const s = await activeSprint(userId);
  if (!s) return null;
  const r = await rows(s.id);
  return { sprint: s, items: unfinished(r.items, r.tasks) };
}

const isEmpty = (i: Interpretation) => !i.ops.length && !i.days && !i.blocks && !i.dailyLimitMinutes && !i.offWeekdays?.length && !i.offDates?.length;
const NOTHING = "No tasks found in that. Try something like “CSES 1-15 questions, System Design 31-40, 2 VC”.";

export async function preview(user: User, input: PreviewInput, sprintId?: string) {
  const db = await getDb();
  const today = localToday(user);
  const current = sprintId ? await ownSprint(user, sprintId) : null;
  if (current?.status === "closed") throw new HttpError(409, "This sprint is closed. Start a new one to plan more work.");
  const existing = current ? await rows(current.id) : { items: [], tasks: [] };

  let interpreted: Interpreted;
  let prompt = input.prompt;
  if (input.draftId) {
    const [d] = await db.select().from(sprintDrafts).where(and(eq(sprintDrafts.id, input.draftId), eq(sprintDrafts.userId, user.id)));
    if (!d) throw new HttpError(409, "That preview has expired. Create the plan again.");
    ({ interpreted, prompt } = d.plan as Draft);
  } else if (prompt) {
    interpreted = await interpret(user.id, prompt, today, existing.items);
    if (isEmpty(interpreted.interpretation)) throw new PlannerError(NOTHING);
  } else if (current) {
    interpreted = { interpretation: { ops: [] }, source: PROVIDER_LABEL.rules, note: null };
  } else throw new PlannerError("Describe what you want to get done.");

  const i = interpreted.interpretation;
  const applied = applyOps(existing.items, i);
  let items = applied.items;
  if (!items.length) throw new PlannerError(current ? "That would leave the sprint empty. Delete the sprint instead." : NOTHING);

  const before = new Set(existing.items.map((x) => x.key));
  const notes = applyPace(items, (x) => !before.has(x.key), await paceOf(user), prompt);

  let spillFrom: string | null = null;
  if (!current && input.includeSpillover) {
    const spill = await spilloverFrom(user.id);
    if (spill?.items.length) { items = mergeSpillover(items, spill.items); spillFrom = spill.sprint.id; }
  }

  const days = input.days ?? i.days ?? current?.days ?? user.sprintDays;
  const startDate = current?.startDate ?? input.startDate ?? today;
  if (startDate < addDays(today, -180)) throw new HttpError(400, "Choose a more recent start date.");
  const blockCount = input.blocks ?? i.blocks ?? (current && current.days === days ? current.blockCount : defaultBlocks(days));
  const constraints = {
    dailyLimitMinutes: input.dailyLimitMinutes ?? i.dailyLimitMinutes ?? current?.constraints.dailyLimitMinutes ?? user.dailyLimitMinutes,
    offWeekdays: input.offWeekdays ?? i.offWeekdays ?? current?.constraints.offWeekdays ?? user.offWeekdays,
    offDates: input.offDates ?? [...new Set([...(current?.constraints.offDates ?? []), ...(i.offDates ?? [])])],
  };
  const keys = new Set(items.map((x) => x.key));
  // Finished and hand-edited tasks stay put. If their item was removed, finished ones remain as history.
  const kept = existing.tasks.filter((t) => t.completedAt || t.locked);
  const fixed: FixedTask[] = kept.filter((t) => keys.has(t.sprintItemKey!)).map((t) => ({
    id: t.id, itemKey: t.sprintItemKey!, title: t.title, date: t.date, minutes: t.durationMinutes, segments: t.segments, units: t.units, completed: !!t.completedAt,
  }));
  // A sprint may be planned to start in the past; its open work still goes from today onwards.
  const result = schedule({ items, startDate, days, blockCount, constraints, today, fixed });

  const plan: SprintPlan = {
    name: input.name || current?.name || `Sprint, ${formatDate(startDate, { day: "numeric", month: "short" })} to ${formatDate(addDays(startDate, days - 1), { day: "numeric", month: "short" })}`,
    startDate, days, blockCount: result.blockCount, constraints, items, blocks: result.blocks, tasks: result.tasks,
    warnings: [...applied.warnings, ...result.warnings], changes: current ? applied.changes : [], notes, source: interpreted.source, prompt, spillFrom,
  };
  await db.delete(sprintDrafts).where(and(eq(sprintDrafts.userId, user.id), lt(sprintDrafts.createdAt, new Date(Date.now() - 864e5))));
  const draft: Draft = { plan, interpreted, prompt };
  const [d] = await db.insert(sprintDrafts).values({ userId: user.id, sprintId: current?.id, revision: current?.revision, plan: draft }).returning({ id: sprintDrafts.id });
  return { draftId: d.id, plan, note: interpreted.note };
}

export async function applyDraft(user: User, draftId: string, name?: string) {
  const db = await getDb();
  return db.transaction(async (raw) => {
    const tx = raw as unknown as DB;
    const [d] = await tx.delete(sprintDrafts).where(and(eq(sprintDrafts.id, draftId), eq(sprintDrafts.userId, user.id))).returning();
    if (!d) throw new HttpError(409, "That preview has expired. Create the plan again.");
    const { plan } = d.plan as Draft;
    const fields = { name: name || plan.name, startDate: plan.startDate, days: plan.days, blockCount: plan.blockCount, constraints: plan.constraints };
    let id: string;
    let moved: (typeof tasks.$inferSelect)[] = [];

    if (d.sprintId) {
      id = d.sprintId;
      const [s] = await tx.select().from(sprints).where(and(eq(sprints.id, id), eq(sprints.userId, user.id))).for("update");
      if (!s) throw notFound("Sprint");
      if (s.revision !== d.revision) throw new HttpError(409, "The sprint changed after this preview was made. Preview it again to include those changes.");
      await tx.update(sprints).set({ ...fields, revision: s.revision + 1, prompts: plan.prompt ? [...s.prompts, plan.prompt] : s.prompts }).where(eq(sprints.id, id));
      const itemKeys = plan.items.map((i) => i.key);
      const old = await tx.select().from(tasks).where(and(eq(tasks.sprintId, id), isNull(tasks.completedAt)));
      const drop = old.filter((t) => !t.locked || !itemKeys.includes(t.sprintItemKey!)).map((t) => t.id);
      if (drop.length) await tx.delete(tasks).where(inArray(tasks.id, drop));
      // Finished work whose item was removed becomes an ordinary task.
      const orphans = (await tx.select().from(tasks).where(eq(tasks.sprintId, id))).filter((t) => !itemKeys.includes(t.sprintItemKey!)).map((t) => t.id);
      if (orphans.length) await tx.update(tasks).set({ sprintId: null, sprintItemKey: null }).where(inArray(tasks.id, orphans));
      await tx.delete(sprintItems).where(eq(sprintItems.sprintId, id));
    } else {
      const previous = await tx.select({ id: sprints.id }).from(sprints).where(and(eq(sprints.userId, user.id), eq(sprints.status, "active")));
      const ids = previous.map((s) => s.id);
      if (ids.length) {
        await tx.update(sprints).set({ status: "closed" }).where(inArray(sprints.id, ids));
        if (plan.spillFrom) {
          moved = await tx.update(tasks).set({ spilledAt: new Date() }).where(and(eq(tasks.sprintId, plan.spillFrom), isNull(tasks.completedAt))).returning();
          await syncReminders(tx, user, moved);
        }
      }
      const [s] = await tx.insert(sprints).values({ ...fields, userId: user.id, prompts: [plan.prompt] }).returning();
      id = s.id;
    }

    await tx.insert(sprintItems).values(plan.items.map((i, position) => ({ ...i, sprintId: id, position })));
    const priority = new Map(plan.items.map((i) => [i.key, i.priority]));
    const category = new Map(plan.items.map((i) => [i.key, i.category]));
    const fresh = plan.tasks.filter((t) => !t.existingId);
    if (fresh.length) {
      const made = await tx.insert(tasks).values(fresh.map((t) => ({
        userId: user.id, sprintId: id, sprintItemKey: t.itemKey, block: t.block, title: t.title, date: t.date, durationMinutes: Math.min(1440, t.minutes),
        segments: t.segments, units: t.units, category: category.get(t.itemKey)!, priority: priority.get(t.itemKey)!,
      }))).returning();
      // A hand-added task that spills over keeps what was written in it.
      const plain = (key: string | null) => (key ?? "").replace(/^spill-/, "");
      for (const old of moved.filter((t) => isManual(t.sprintItemKey))) {
        const next = made.find((t) => plain(t.sprintItemKey) === plain(old.sprintItemKey));
        if (!next) continue;
        await tx.update(tasks).set({ description: old.description, notes: old.notes }).where(eq(tasks.id, next.id));
        await tx.update(subtasks).set({ taskId: next.id }).where(eq(subtasks.taskId, old.id));
      }
    }
    return { id };
  });
}

/** Deletes a sprint and its planned tasks. Tasks the person added themselves stay on the calendar. */
export async function deleteSprint(user: User, id: string) {
  const s = await ownSprint(user, id);
  await (await getDb()).transaction(async (tx) => {
    const own = (await tx.select().from(tasks).where(and(eq(tasks.sprintId, s.id), isNull(tasks.spilledAt)))).filter((t) => isManual(t.sprintItemKey)).map((t) => t.id);
    if (own.length) await tx.update(tasks).set({ sprintId: null, sprintItemKey: null, block: null, units: null, locked: false }).where(inArray(tasks.id, own));
    await tx.delete(sprints).where(eq(sprints.id, s.id));
  });
}
export { mainLabel };
