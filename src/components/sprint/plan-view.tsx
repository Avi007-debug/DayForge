"use client";
import { act, request } from "@/lib/client";
import { formatDate } from "@/lib/dates";
import { categoryOf } from "@/lib/types";
import { cn } from "@/lib/utils";
import { blockLines, mainLabel } from "@/server/planner/labels";
import type { PlanBlock, PlanItem, PlanTask } from "@/server/planner/types";
import { useTaskEditor } from "../tasks/editor";
import { Checkbox } from "../ui";

interface Props { items: PlanItem[]; blocks: PlanBlock[]; tasks: (PlanTask & { id?: string; completedAt?: Date | string | null; locked?: boolean })[]; today: string; live?: boolean }

const Line = ({ item }: { item: PlanItem }) => (
  <li className="flex items-baseline gap-2.5"><span aria-hidden className="size-2 shrink-0 translate-y-[-1px] rounded-[2px]" style={{ background: categoryOf(item.category).color }} /><span className="font-medium">{mainLabel(item)}</span>{item.deadline && <span className="text-sm text-muted">by {formatDate(item.deadline)}</span>}</li>
);

/** Spillover, main task and subtasks. Used for both previews and the live sprint. */
export function PlanView({ items, blocks, tasks, today, live }: Props) {
  const { open } = useTaskEditor();
  const spill = items.filter((i) => i.spillover);
  return (
    <div className="space-y-7">
      <div className="grid gap-6 sm:grid-cols-2">
        <section><h2 className="mb-2">Main task</h2><ul className="space-y-1">{items.filter((i) => !i.spillover).map((i) => <Line key={i.key} item={i} />)}</ul></section>
        <section><h2 className="mb-2">Spillover</h2>{spill.length ? <ul className="space-y-1">{spill.map((i) => <Line key={i.key} item={i} />)}</ul> : <p className="text-muted">None</p>}</section>
      </div>
      <ol className="grid gap-3 sm:grid-cols-2">
        {blocks.map((b) => {
          const lines = blockLines({ items, tasks }, b.index) as { item: PlanItem; label: string; tasks: Props["tasks"] }[];
          const all = lines.flatMap((l) => l.tasks);
          const done = all.filter((t) => t.completedAt || t.completed).length;
          const now = today >= b.from && today <= b.to;
          return (
            <li key={b.index} className={cn("rounded-xl border bg-surface p-4", now && live && "border-primary")}>
              <div className="mb-2.5 flex items-baseline justify-between gap-2"><h3>Subtask {b.index}</h3><span className="tnum text-sm text-muted">{formatDate(b.from, { day: "numeric", month: "short" })}{b.to !== b.from && ` to ${formatDate(b.to, { day: "numeric", month: "short" })}`}{live && all.length > 0 && `, ${done}/${all.length}`}</span></div>
              {!lines.length && <p className="text-sm text-muted">Nothing here</p>}
              <ul className="space-y-2.5">
                {lines.map((l) => (
                  <li key={l.item.key}>
                    {live && l.tasks.length === 1 ? <TaskLine task={l.tasks[0]} label={l.label} item={l.item} open={open} /> : <>
                      <p className="flex items-baseline gap-2.5 font-medium"><span aria-hidden className="size-2 shrink-0 translate-y-[-1px] rounded-[2px]" style={{ background: categoryOf(l.item.category).color }} />{l.label}{!live && l.tasks.length === 1 && <span className="ml-auto text-sm font-normal text-muted">{formatDate(l.tasks[0].date, { weekday: "short", day: "numeric" })}</span>}</p>
                      {l.tasks.length > 1 && <ul className="mt-1.5 ml-[18px] space-y-1.5">{l.tasks.map((t, i) => live ? <li key={t.id}><TaskLine task={t} label={t.title} item={l.item} open={open} /></li> : <li key={i} className="flex justify-between gap-3 text-sm text-muted"><span>{t.title}{t.completed && " (done)"}</span><span className="shrink-0">{formatDate(t.date, { weekday: "short", day: "numeric" })}</span></li>)}</ul>}
                    </>}
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
function TaskLine({ task: t, label, item, open }: { task: Props["tasks"][number]; label: string; item: PlanItem; open: (id: string) => void }) {
  return (
    <div className="flex items-start gap-2.5">
      <Checkbox checked={!!t.completedAt} color={categoryOf(item.category).color} aria-label={`Complete ${label}`} onCheckedChange={(v) => act(() => request(`/api/tasks/${t.id}/complete`, "POST", { done: !!v }))} />
      <button onClick={() => open(t.id!)} className="flex min-w-0 flex-1 items-baseline justify-between gap-2 text-left"><span className={cn("font-medium", t.completedAt && "text-muted line-through")}>{label}</span><span className="tnum shrink-0 text-sm text-muted">{formatDate(t.date, { weekday: "short", day: "numeric" })}</span></button>
    </div>
  );
}
