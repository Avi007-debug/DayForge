"use client";
import type { DatesSetArg, EventContentArg, EventInput, FormatterInput } from "@fullcalendar/core";
import dayGrid from "@fullcalendar/daygrid";
import interaction, { type EventResizeDoneArg } from "@fullcalendar/interaction";
import list from "@fullcalendar/list";
import FullCalendar from "@fullcalendar/react";
import timeGrid from "@fullcalendar/timegrid";
import { Bell, Check, ChevronLeft, ChevronRight, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { useSWRConfig } from "swr";
import { act, request, useApi, useMe } from "@/lib/client";
import { addDays, datePart, formatDate, formatDay, zoned } from "@/lib/dates";
import { CATEGORIES, categoryOf } from "@/lib/types";
import { useTaskEditor } from "../tasks/editor";
import type { SharedTask, Task } from "../tasks/types";
import { Button, ErrorNote, Segmented } from "../ui";

const VIEWS = { day: "timeGridDay", week: "timeGridWeek", month: "dayGridMonth", agenda: "listWeek" } as const;
type View = keyof typeof VIEWS;

type DateArg = Parameters<Extract<FormatterInput, (...a: never[]) => unknown>>[0];
const isoOf = (a: DateArg) => a.date.marker.toISOString().slice(0, 10);
const weekdayName = (a: DateArg) => datePart(isoOf(a), { weekday: "short" });
const dayAndDate = (a: DateArg) => `${weekdayName(a)} ${formatDay(isoOf(a)).slice(0, 5)}`;
const fullDate = (a: DateArg) => formatDate(isoOf(a), "long");

// FullCalendar runs in "UTC" with wall-clock strings, so the user's own timezone applies rather than the browser's.
export default function DesktopCalendar() {
  const me = useMe();
  const router = useRouter();
  const { create, open } = useTaskEditor();
  const ref = useRef<FullCalendar>(null);
  const [view, setView] = useState<View>(me.calendarView);
  const [range, setRange] = useState<{ from: string; to: string; title: string } | null>(null);
  const { data, error, mutate } = useApi<{ tasks: Task[]; shared: SharedTask[] }>(range && `/api/tasks?from=${range.from}&to=${range.to}`);
  const { cache } = useSWRConfig();
  const missing = error && range && !cache.get(`/api/tasks?from=${range.from}&to=${range.to}`)?.data;
  const calendar = () => ref.current!.getApi();
  const now = () => { const z = zoned(me.timezone); return `${z.date}T${z.time}:00Z`; };

  const events = useMemo<EventInput[]>(() => [
    ...(data?.tasks ?? []).map((t) => {
      const start = t.startTime ? `${t.date}T${t.startTime}:00Z` : t.date;
      return { id: t.id, title: t.title, start, allDay: !t.startTime, end: t.startTime ? new Date(Date.parse(start) + t.durationMinutes * 60_000).toISOString() : undefined, durationEditable: !!t.startTime, classNames: t.completedAt ? ["is-done"] : [], extendedProps: { task: t, color: categoryOf(t.category).color } };
    }),
    ...(data?.shared ?? []).map((s) => ({ id: `shared-${s.id}`, title: s.title, start: `${s.date}T${s.time}:00Z`, end: new Date(Date.parse(`${s.date}T${s.time}:00Z`) + 30 * 60_000).toISOString(), editable: false, classNames: s.done ? ["is-done"] : [], extendedProps: { shared: s, color: categoryOf(s.category).color } })),
  ], [data]);

  const save = async (id: string, patch: object, revert: () => void) => { if (!(await act(async () => { await request(`/api/tasks/${id}`, "PATCH", patch); return true; }))) revert(); };
  const onDatesSet = (a: DatesSetArg) => {
    const from = a.startStr.slice(0, 10);
    const to = addDays(a.endStr.slice(0, 10), -1);
    setRange({ from, to, title: a.view.type === VIEWS.month ? a.view.title : from === to ? formatDate(from, "long") : `${formatDay(from)} to ${formatDay(to)}` });
    setView((Object.keys(VIEWS) as View[]).find((k) => VIEWS[k] === a.view.type)!);
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h1 className="mr-auto">{range?.title ?? "Calendar"}</h1>
        <Button variant="outline" size="sm" onClick={() => calendar().today()}>Today</Button>
        <Button variant="ghost" size="icon" aria-label="Previous" onClick={() => calendar().prev()}><ChevronLeft /></Button>
        <Button variant="ghost" size="icon" aria-label="Next" onClick={() => calendar().next()}><ChevronRight /></Button>
        <Segmented label="Calendar view" value={view} onChange={(v) => calendar().changeView(VIEWS[v])} options={[{ value: "day", label: "Day" }, { value: "week", label: "Week" }, { value: "month", label: "Month" }, { value: "agenda", label: "Agenda" }]} />
      </div>
      {missing && <div className="mb-3"><ErrorNote error={error} retry={() => mutate()} /></div>}
      <FullCalendar ref={ref} plugins={[timeGrid, dayGrid, list, interaction]} initialView={VIEWS[me.calendarView]} timeZone="UTC" now={now} headerToolbar={false} firstDay={me.weekStart} height="calc(100dvh - 13.5rem)"
        nowIndicator navLinks navLinkDayClick={(d) => calendar().changeView("timeGridDay", d)} editable eventResizableFromStart={false} selectable selectMirror dayMaxEvents={4} scrollTime={`${String(Math.max(0, Number(zoned(me.timezone).time.slice(0, 2)) - 2)).padStart(2, "0")}:00:00`}
        slotDuration="00:30:00" snapDuration="00:15:00" slotEventOverlap={false} eventMinHeight={22} allDayText="Any time" noEventsText="Nothing planned this week" defaultTimedEventDuration="00:30"
        eventTimeFormat={{ hour: "numeric", minute: "2-digit", meridiem: "short" }} dayHeaderFormat={view === "month" ? weekdayName : dayAndDate} listDayFormat={fullDate} listDaySideFormat={false} dayPopoverFormat={fullDate} navLinkHint={(_, d) => `Go to ${formatDay(d.toISOString().slice(0, 10))}`}
        datesSet={onDatesSet} events={events}
        eventDidMount={(a) => a.el.style.setProperty("--c", a.event.extendedProps.color)}
        eventContent={EventBody}
        eventClick={(a) => { a.jsEvent.preventDefault(); const p = a.event.extendedProps; if (p.shared) router.push(`/groups/${p.shared.groupId}`); else open(a.event.id); }}
        select={(a) => { calendar().unselect(); create(a.allDay ? { date: a.startStr.slice(0, 10) } : { date: a.startStr.slice(0, 10), startTime: a.startStr.slice(11, 16), durationMinutes: Math.min(1440, (a.end.getTime() - a.start.getTime()) / 60_000) }); }}
        eventDrop={(a) => { const e = a.event; void save(e.id, { date: e.startStr.slice(0, 10), startTime: e.allDay ? null : e.startStr.slice(11, 16) }, a.revert); }}
        eventResize={(a: EventResizeDoneArg) => { const e = a.event; void save(e.id, { durationMinutes: Math.min(1440, Math.max(5, (e.end!.getTime() - e.start!.getTime()) / 60_000)) }, a.revert); }}
      />
      <ul aria-label="Category colours" className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">{Object.values(CATEGORIES).map((c) => <li key={c.label} className="flex items-center gap-2"><span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: c.color }} />{c.label}</li>)}</ul>
    </div>
  );
}

function EventBody(a: EventContentArg) {
  const task = a.event.extendedProps.task as Task | undefined;
  const shared = a.event.extendedProps.shared as SharedTask | undefined;
  const done = task?.completedAt || shared?.done;
  const inList = a.view.type.startsWith("list");
  return (
    <div className="flex h-full min-w-0 items-start gap-1.5 overflow-hidden px-1.5 py-0.5 leading-snug">
      {done && <Check aria-label="Done" className="mt-[3px] size-3 shrink-0" strokeWidth={3} />}
      {shared && <Users aria-label="Shared task" className="mt-[3px] size-3 shrink-0" />}
      <span className="min-w-0 flex-1 overflow-hidden"><span className={`ev-title font-medium ${a.view.type === "timeGridDay" || inList || !a.event.allDay ? "" : "line-clamp-2 whitespace-normal"}`}>{a.event.title}</span>{a.timeText && !inList && a.view.type !== "dayGridMonth" && <span className="block text-xs text-muted">{a.timeText}</span>}</span>
      {task && task.reminderMinutes !== null && !done && <Bell aria-label="Reminder on" className="mt-[3px] size-3 shrink-0 opacity-70" />}
    </div>
  );
}
