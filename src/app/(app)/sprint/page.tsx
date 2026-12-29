"use client";
import { ClipboardCopy, MoreVertical, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import type { SprintList } from "@/app/api/sprints/route";
import { HeatStrip } from "@/components/sprint/heat-strip";
import { PlanView } from "@/components/sprint/plan-view";
import { AddDetails, NewSprint, type Active } from "@/components/sprint/planner";
import { useTaskEditor } from "@/components/tasks/editor";
import { Bar, Button, ErrorNote, Field, Input, Loading, Menu, MenuItem, Modal, PageHeader } from "@/components/ui";
import { act, request, useApi, useMe } from "@/lib/client";
import { addDays, formatDate, zoned } from "@/lib/dates";
import { planToText } from "@/server/planner/labels";
import { isManual, lightestDay } from "@/server/planner/manual";
import type { PlanTask } from "@/server/planner/types";

export default function SprintPage() {
  const { data, error, mutate } = useApi<SprintList>("/api/sprints");
  const [planning, setPlanning] = useState(false);
  if (!data) return <><PageHeader title="Sprint" />{error ? <ErrorNote error={error} retry={() => mutate()} /> : <Loading rows={5} />}</>;
  const s = data.active;
  if (!s || planning) return (
    <><PageHeader title="Plan a sprint" sub={s ? `Starting this closes “${s.name}”.` : "Write what you need to finish. DayForge spreads it over your days."}>{s && <Button variant="outline" onClick={() => setPlanning(false)}>Back to current sprint</Button>}</PageHeader>
      <NewSprint spillover={!!s && s.tasks.some((t) => !t.completedAt)} onDone={() => setPlanning(false)} />{!s && <Past list={data.past} />}</>
  );
  return <><Current s={s} onNew={() => setPlanning(true)} /><Past list={data.past} /></>;
}

function Current({ s, onNew }: { s: Active; onNew: () => void }) {
  const today = zoned(useMe().timezone).date;
  const [dialog, setDialog] = useState<"" | "rename" | "delete">("");
  const [name, setName] = useState(s.name);
  const { create } = useTaskEditor();
  const lightest = lightestDay(s, today);
  const own = s.tasks.filter((t) => isManual(t.itemKey) && !t.spilledAt).length;
  const tasks = s.tasks as unknown as (PlanTask & { id: string; completedAt: string | null })[];
  const load = Array.from({ length: s.days }, (_, i) => { const date = addDays(s.startDate, i); const t = tasks.filter((x) => x.date === date); return { date, minutes: t.reduce((n, x) => n + x.minutes, 0), done: t.reduce((n, x) => n + (x.completedAt ? x.minutes : 0), 0) }; });
  const copy = () => navigator.clipboard.writeText(planToText({ items: s.items, blocks: s.blocks, tasks })).then(() => toast.success("Plan copied"), () => toast.error("The browser blocked copying."));
  return (
    <div className="space-y-6">
      <PageHeader title={s.name} sub={`${formatDate(s.startDate)} to ${formatDate(s.endDate)}`}>
        {lightest && <Button onClick={() => create({ inSprint: true, date: lightest })}><Plus /> Add to sprint</Button>}
        <Button variant="outline" onClick={copy}><ClipboardCopy /> Copy as text</Button><Button variant="outline" onClick={onNew}><Plus /> New sprint</Button>
        <Menu trigger={<Button variant="ghost" size="icon" aria-label="Sprint actions"><MoreVertical /></Button>}><MenuItem onSelect={() => { setName(s.name); setDialog("rename"); }}><Pencil /> Rename</MenuItem><MenuItem danger onSelect={() => setDialog("delete")}><Trash2 /> Delete sprint</MenuItem></Menu>
      </PageHeader>
      <div className="grid items-end gap-6 sm:grid-cols-2">
        <div><p className="tnum mb-2 flex justify-between"><span className="font-medium">{s.completedTasks} of {tasks.length} tasks done</span><span className="font-bold">{s.progress}%</span></p><Bar value={s.progress} label="Sprint progress" className="h-2.5" /></div>
        <HeatStrip load={load} today={today} />
      </div>
      <AddDetails sprint={s} />
      <PlanView live items={s.items} blocks={s.blocks} tasks={tasks} today={today} />
      <Modal open={dialog === "rename"} onOpenChange={() => setDialog("")} title="Rename sprint" footer={<Button type="submit" form="rename">Save</Button>}>
        <form id="rename" onSubmit={async (e) => { e.preventDefault(); if (await act(() => request(`/api/sprints/${s.id}`, "PATCH", { name }), "Sprint renamed")) setDialog(""); }}><Field label="Name"><Input value={name} maxLength={80} required onChange={(e) => setName(e.target.value)} /></Field></form>
      </Modal>
      <Modal open={dialog === "delete"} onOpenChange={() => setDialog("")} title="Delete this sprint?" footer={<><Button variant="ghost" onClick={() => setDialog("")}>Keep sprint</Button><Button variant="danger" onClick={() => act(() => request(`/api/sprints/${s.id}`, "DELETE"), "Sprint deleted")}>Delete sprint</Button></>}>
        <p>This removes the sprint and its {tasks.length - own} planned tasks from your calendar. Your streak and {own ? "the tasks you added yourself" : "other tasks"} are kept.</p>
      </Modal>
    </div>
  );
}
function Past({ list }: { list: SprintList["past"] }) {
  if (!list.length) return null;
  return (
    <section className="mt-10"><h2 className="mb-3">Past sprints</h2>
      <ul className="divide-y rounded-xl border bg-surface">{list.map((s) => (
        <li key={s.id}><details><summary className="flex min-h-12 items-center justify-between gap-3 px-4 py-2.5"><span className="font-medium">{s.name}</span><span className="tnum text-sm text-muted">{s.progress}% done</span></summary>
          <div className="border-t px-4 py-4"><pre className="font-sans whitespace-pre-wrap">{planToText({ items: s.items, blocks: s.blocks, tasks: s.tasks as unknown as PlanTask[] })}</pre><Button size="sm" variant="danger" className="mt-4" onClick={() => act(() => request(`/api/sprints/${s.id}`, "DELETE"), "Sprint deleted")}><Trash2 /> Delete</Button></div></details></li>
      ))}</ul></section>
  );
}
