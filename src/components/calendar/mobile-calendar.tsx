"use client";
import { ChevronDown, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useSWRConfig } from "swr";
import { useApi, useMe } from "@/lib/client";
import { addDays, formatDate, formatTime, weekday, zoned } from "@/lib/dates";
import { categoryOf } from "@/lib/types";
import { cn } from "@/lib/utils";
import { newTaskDay, useTaskEditor } from "../tasks/editor";
import { TaskRow } from "../tasks/task-row";
import type { SharedTask, Task } from "../tasks/types";
import { Button, Empty, ErrorNote, Loading, Segmented } from "../ui";

type Mode = "day" | "agenda";
/** A swipeable week strip that opens into a month, over the chosen day's tasks. */
export function MobileCalendar() {
  const me = useMe();
  const today = zoned(me.timezone).date;
  const { create } = useTaskEditor();
  const [day, setDay] = useState(today);
  const [month, setMonth] = useState(me.calendarView === "month");
  const [mode, setMode] = useState<Mode>(me.calendarView === "agenda" ? "agenda" : "day");
  useEffect(() => { newTaskDay.date = day; return () => { newTaskDay.date = undefined; }; }, [day]);
  const startX = useRef<number | null>(null);
  const weekOf = (d: string) => addDays(d, -((weekday(d) - me.weekStart + 7) % 7));
  const first = month ? weekOf(`${day.slice(0, 7)}-01`) : weekOf(day);
  const dates = Array.from({ length: month ? 42 : 7 }, (_, i) => addDays(first, i));
  const range = `/api/tasks?from=${dates[0]}&to=${dates.at(-1)}`;
  const { data, error, mutate } = useApi<{ tasks: Task[]; shared: SharedTask[] }>(range);
  // Offline, the days shown before stay in `data`, and say nothing about these ones.
  const { cache } = useSWRConfig();
  const missing = error && !cache.get(range)?.data;

  const move = (n: number) => {
    if (!month) return setDay(addDays(day, n * 7));
    const [y, m] = day.split("-").map(Number);
    setDay(new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10));
  };
  const on = (d: string) => ({ tasks: data?.tasks.filter((t) => t.date === d) ?? [], shared: data?.shared.filter((s) => s.date === d) ?? [] });
  const listed = mode === "day" ? [day] : dates.filter((d) => on(d).tasks.length || on(d).shared.length);

  return (
    <div>
      <div className="mb-3 flex items-center gap-1">
        <button onClick={() => setMonth(!month)} aria-expanded={month} className="mr-auto flex min-h-10 items-center gap-1.5"><h1 className="text-[1.375rem]">{formatDate(day, { month: "long", year: "numeric" })}</h1><ChevronDown className={cn("size-5 text-muted transition-transform", month && "rotate-180")} /><span className="sr-only">{month ? "Show week" : "Show month"}</span></button>
        {day !== today && <Button size="sm" variant="outline" onClick={() => setDay(today)}>Today</Button>}
        <Button size="icon" variant="ghost" aria-label={month ? "Previous month" : "Previous week"} onClick={() => move(-1)}><ChevronLeft /></Button>
        <Button size="icon" variant="ghost" aria-label={month ? "Next month" : "Next week"} onClick={() => move(1)}><ChevronRight /></Button>
      </div>
      <div className="touch-pan-y select-none" onTouchStart={(e) => { startX.current = e.touches[0].clientX; }} onTouchEnd={(e) => { const dx = e.changedTouches[0].clientX - (startX.current ?? 0); if (startX.current !== null && Math.abs(dx) > 50) move(dx < 0 ? 1 : -1); startX.current = null; }}>
        <div aria-hidden className="grid grid-cols-7 text-center text-xs text-muted">{dates.slice(0, 7).map((d) => <span key={d}>{formatDate(d, { weekday: "short" })}</span>)}</div>
        <div className="grid grid-cols-7 gap-y-1 pt-1">
          {dates.map((d) => {
            const { tasks, shared } = on(d);
            const dots = [...tasks.map((t) => ({ c: t.category, done: !!t.completedAt })), ...shared.map((s) => ({ c: s.category, done: s.done }))];
            const n = dots.length;
            return (
              <button key={d} onClick={() => { setDay(d); setMode("day"); }} aria-pressed={d === day} aria-label={`${formatDate(d, { weekday: "long", day: "numeric", month: "long" })}, ${n} ${n === 1 ? "task" : "tasks"}`} className={cn("mx-auto flex h-13 w-11 flex-col items-center justify-center gap-1 rounded-lg", d === day && "bg-strong text-on-strong", month && d.slice(0, 7) !== day.slice(0, 7) && "opacity-40")}>
                <span className={cn("tnum text-base font-medium", d === today && d !== day && "font-bold text-strong")}>{Number(d.slice(8))}</span>
                <span className="flex h-1.5 gap-0.5">{dots.slice(0, 4).map((x, i) => <span key={i} className={cn("size-1.5 rounded-full", x.done && "opacity-40")} style={{ background: d === day ? "currentColor" : categoryOf(x.c).color }} />)}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="mt-4 mb-3 flex items-center justify-between gap-2"><h2>{mode === "day" ? formatDate(day, { weekday: "long", day: "numeric", month: "long" }) : month ? "This month" : "This week"}</h2><Segmented label="List" value={mode} onChange={setMode} options={[{ value: "day", label: "Day" }, { value: "agenda", label: "Agenda" }]} /></div>
      {missing ? <ErrorNote error={error} retry={() => mutate()} /> : !data ? <Loading rows={3} /> : (
        <div className="space-y-5">
          {listed.map((d) => { const { tasks, shared } = on(d); return (
            <section key={d}>{mode === "agenda" && <h3 className="mb-2 text-sm text-muted">{formatDate(d)}</h3>}
              {tasks.length + shared.length > 0 ? <ul className="divide-y rounded-xl border bg-surface">{tasks.map((t) => <TaskRow key={t.id} task={t} />)}{shared.map((s) => <li key={s.id}><Link href={`/groups/${s.groupId}`} className="block px-4 py-3"><span className={cn("block font-medium", s.done && "text-muted line-through")}>{s.title}</span><span className="text-[13px] text-muted">Due {formatTime(s.time)} with {s.groupName}</span></Link></li>)}</ul>
                : <Empty title="Nothing planned" action={<Button variant="outline" onClick={() => create({ date: d })}><Plus /> Add task</Button>} />}
            </section>); })}
          {!listed.length && <Empty title="Nothing planned" action={<Button variant="outline" onClick={() => create({ date: day })}><Plus /> Add task</Button>} />}
        </div>
      )}
    </div>
  );
}
