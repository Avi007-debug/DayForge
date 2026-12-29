"use client";
import { BellRing } from "lucide-react";
import { useState } from "react";
import type { SharedWork } from "@/app/api/groups/[id]/members/[userId]/route";
import { HeatStrip } from "@/components/sprint/heat-strip";
import { Bar, Button, ErrorNote, Loading, Modal } from "@/components/ui";
import { act, request, useApi } from "@/lib/client";
import { addDays, formatDate, formatDuration, formatTime } from "@/lib/dates";
import { categoryOf } from "@/lib/types";
import { cn } from "@/lib/utils";

type Work = SharedWork["tasks"][number];
const doneOf = (list: Work[]) => `${list.filter((t) => t.done).length} of ${list.length} done`;

/** Another member's own tasks and sprint. Their work can only be looked at; a nudge just sends a notification. */
export function SharedWorkDialog({ groupId, member, self, close }: { groupId: string; member: { userId: string; name: string }; self: boolean; close: () => void }) {
  const { data, error, mutate } = useApi<SharedWork>(`/api/groups/${groupId}/members/${member.userId}`, { refreshInterval: 15_000 });
  const [busy, setBusy] = useState(false);
  const open = !self && !error && data ? (data.shareTasks ? data.tasks : data.sprint?.tasks ?? []).filter((t) => t.date === data.today && !t.done).length : 0;
  const nudge = async () => { setBusy(true); await act(() => request(`/api/groups/${groupId}/members/${member.userId}/nudge`, "POST"), `${member.name} has been nudged`); setBusy(false); };
  return (
    <Modal open wide onOpenChange={close} title={self ? "What your group sees" : `${member.name}'s work`} description="View only" footer={open > 0 && <Button busy={busy} onClick={nudge}>{!busy && <BellRing />} Nudge about {open === 1 ? "1 open task" : `${open} open tasks`}</Button>}>
      {error ? <ErrorNote error={error} retry={() => mutate()} /> : !data ? <Loading rows={4} /> : (
        <div className="space-y-8">
          {data.shareTasks && <Daily tasks={data.tasks} today={data.today} />}
          {data.shareSprint && <Sprint sprint={data.sprint} today={data.today} />}
        </div>)}
    </Modal>
  );
}

function Daily({ tasks, today }: { tasks: Work[]; today: string }) {
  const now = tasks.filter((t) => t.date === today);
  const earlier = tasks.filter((t) => t.date < today);
  const missed = earlier.filter((t) => !t.done).length;
  return (
    <section aria-labelledby="sw-today">
      <h3 id="sw-today" className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 font-semibold">Today{now.length > 0 && <span className="tnum text-sm font-normal text-muted">{doneOf(now)}</span>}</h3>
      {now.length ? <List tasks={now} today={today} /> : <p className="text-muted">Nothing planned for today.</p>}
      {earlier.length > 0 && <details className="mt-4"><summary className="min-h-10 font-semibold">Last 6 days <span className={cn("font-normal", missed ? "text-danger" : "text-muted")}>({missed ? `${missed} missed` : "nothing missed"})</span></summary><Days tasks={earlier} today={today} latestFirst /></details>}
    </section>
  );
}

function Sprint({ sprint: s, today }: { sprint: SharedWork["sprint"]; today: string }) {
  if (!s) return <section><h3 className="mb-2 font-semibold">Sprint</h3><p className="text-muted">No sprint running.</p></section>;
  const load = Array.from({ length: s.days }, (_, i) => {
    const date = addDays(s.startDate, i), day = s.tasks.filter((t) => t.date === date);
    return { date, minutes: day.reduce((n, t) => n + t.minutes, 0), done: day.reduce((n, t) => n + (t.done ? t.minutes : 0), 0) };
  });
  return (
    <section aria-labelledby="sw-sprint">
      <h3 id="sw-sprint" className="font-semibold break-words">{s.name}</h3>
      <p className="tnum mt-1 mb-2 text-sm text-muted">{formatDate(s.startDate)} to {formatDate(s.endDate)}, {s.progress}% done</p>
      <Bar value={s.progress} label="Sprint progress" className="mb-4" />
      <HeatStrip load={load} today={today} />
      <details className="mt-3"><summary className="min-h-10 font-semibold">All sprint tasks <span className="tnum font-normal text-muted">({doneOf(s.tasks)})</span></summary><Days tasks={s.tasks} today={today} /></details>
    </section>
  );
}

function Days({ tasks, today, latestFirst }: { tasks: Work[]; today: string; latestFirst?: boolean }) {
  const days = [...Map.groupBy(tasks, (t) => t.date)].sort(([a], [b]) => (latestFirst ? b.localeCompare(a) : a.localeCompare(b)));
  return <div className="mt-2 space-y-4">{days.map(([date, list]) => <div key={date}><h4 className="tnum mb-1.5 flex justify-between gap-3 text-sm font-medium"><span>{formatDate(date)}</span><span className="font-normal text-muted">{doneOf(list)}</span></h4><List tasks={list} today={today} /></div>)}</div>;
}

function List({ tasks, today }: { tasks: Work[]; today: string }) {
  return (
    <ul className="divide-y rounded-xl border bg-surface">{tasks.map((t) => {
      const cat = categoryOf(t.category);
      const missed = !t.done && t.date < today;
      return (
        <li key={t.id} className="flex items-start justify-between gap-3 px-3 py-2.5">
          <div className="min-w-0"><p className={cn("font-medium break-words", t.done && "text-muted line-through")}>{t.title}</p>
            <p className="flex flex-wrap gap-x-3 text-[13px] text-muted">{t.startTime && <span className="tnum">{formatTime(t.startTime)}</span>}<span>{formatDuration(t.minutes)}</span><span className="font-medium" style={{ color: cat.color }}>{cat.label}</span></p></div>
          <span className={cn("shrink-0 text-sm font-medium", t.done ? "text-success" : missed ? "text-danger" : "text-muted")}>{t.done ? "Done" : missed ? "Missed" : t.date === today ? "Not done yet" : "Planned"}</span>
        </li>);
    })}</ul>
  );
}
