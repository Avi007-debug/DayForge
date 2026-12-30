"use client";
import { CheckCircle2, Copy, Plus, RotateCcw, Trash2, X } from "lucide-react";
import type { SprintList } from "@/app/api/sprints/route";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { act, request, useApi, useMe } from "@/lib/client";
import { formatDate, fromMinutes, toMinutes, zoned } from "@/lib/dates";
import { CATEGORIES } from "@/lib/types";
import { isManual, lightestDay } from "@/server/planner/manual";
import { DateInput } from "@/components/ui/date-input";
import { Button, Checkbox, ErrorNote, Field, Input, Loading, Modal, Select, SwitchRow, Textarea, WeekdayPicker } from "../ui";
import { REMINDERS, type Task } from "./types";

type Preset = Partial<Pick<Task, "date" | "startTime" | "durationMinutes" | "title">> & { inSprint?: boolean };
/** The day a new task starts on when none is given. The phone calendar points this at the chosen day. */
export const newTaskDay: { date?: string } = {};
const Ctx = createContext<{ create: (p?: Preset) => void; open: (id: string) => void }>(null!);
export const useTaskEditor = () => useContext(Ctx);

export function TaskEditorProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ id?: string; preset?: Preset; n: number } | null>(null);
  const create = useCallback((preset?: Preset) => setState({ preset, n: Date.now() }), []);
  const open = useCallback((id: string) => setState({ id, n: Date.now() }), []);
  const value = useMemo(() => ({ create, open }), [create, open]);
  // Notification links and app shortcuts: /?task=… and /?new=1.
  useEffect(() => {
    const check = () => {
      const q = new URLSearchParams(location.search);
      if (q.get("task")) open(q.get("task")!); else if (q.get("new")) create(); else return;
      history.replaceState(null, "", location.pathname);
    };
    check();
  }, [create, open]);
  return <Ctx.Provider value={value}>{children}{state && (state.id ? <Existing key={state.n} id={state.id} close={() => setState(null)} /> : <Form key={state.n} preset={state.preset} close={() => setState(null)} />)}</Ctx.Provider>;
}

function Existing({ id, close }: { id: string; close: () => void }) {
  const { data, error, mutate } = useApi<Task>(`/api/tasks/${id}`, { revalidateOnFocus: false, keepPreviousData: false, refreshInterval: 0 });
  if (data?.id === id) return <Form task={data} close={close} />;
  return <Modal open onOpenChange={close} title="Task">{error ? <ErrorNote error={error} retry={() => mutate()} /> : <Loading />}</Modal>;
}

type Sub = { title: string; done: boolean };
function Form({ task, preset, close }: { task?: Task; preset?: Preset; close: () => void }) {
  const me = useMe();
  const [f, setF] = useState(() => ({
    title: task?.title ?? preset?.title ?? "", description: task?.description ?? "", notes: task?.notes ?? "", category: task?.category ?? "dsa", priority: task?.priority ?? "medium",
    date: task?.date ?? preset?.date ?? newTaskDay.date ?? zoned(me.timezone).date, startTime: task?.startTime ?? preset?.startTime ?? "", durationMinutes: task?.durationMinutes ?? preset?.durationMinutes ?? 30,
    reminderMinutes: task ? task.reminderMinutes : preset?.startTime ? me.notificationPrefs.defaultReminder : null,
  }));
  const [subs, setSubs] = useState<Sub[]>(task?.subtasks.map(({ title, done }) => ({ title, done })) ?? []);
  const [sub, setSub] = useState("");
  const [repeat, setRepeat] = useState<"none" | "daily" | "weekly">("none");
  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [until, setUntil] = useState("");
  const [scope, setScope] = useState<"one" | "following">("one");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  // Only a sprint that is still running can take tasks, and only ones that don't repeat.
  const sprint = useApi<SprintList>("/api/sprints").data?.active;
  const planned = !!task?.sprintId && !isManual(task.sprintItemKey);
  const [inSprint, setInSprint] = useState(!!task?.sprintId || !!preset?.inSprint);
  const today = zoned(me.timezone).date;
  const lightest = sprint ? lightestDay(sprint, today) : null;
  const canJoin = !planned && !task?.seriesId && repeat === "none" && (task?.sprintId ? true : !!lightest);
  const current = canJoin && !!sprint && (!task?.sprintId || task.sprintId === sprint.id);
  const outside = current && inSprint && (f.date < sprint.startDate || f.date > sprint.endDate);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const end = f.startTime ? fromMinutes(toMinutes(f.startTime) + f.durationMinutes) : "";
  const addSub = () => { if (sub.trim()) { setSubs([...subs, { title: sub.trim(), done: false }]); setSub(""); } };

  async function save(e: FormEvent) {
    e.preventDefault();
    setError(""); setBusy(true);
    const pending = sub.trim() ? [...subs, { title: sub.trim(), done: false }] : subs;
    const body = { ...f, startTime: f.startTime || null, subtasks: pending, ...(canJoin ? { inSprint } : {}) };
    try {
      if (task) await request(`/api/tasks/${task.id}`, "PATCH", { ...body, scope });
      else await request("/api/tasks", "POST", { ...body, recurrence: repeat === "none" ? null : { freq: repeat, weekdays: repeat === "weekly" ? weekdays : [], until: until || null } });
      await act(async () => {}, task ? "Task saved" : "Task added");
      close();
    } catch (x) { setError((x as Error).message); setBusy(false); }
  }
  const run = async (fn: () => Promise<unknown>, done: string) => { setBusy(true); if (await act(async () => { await fn(); return true; }, done)) close(); else setBusy(false); };

  return (
    <Modal open onOpenChange={(o) => !o && close()} title={task ? "Edit task" : "New task"} footer={
      <>
        {task && (confirming ? <><span className="mr-auto text-sm font-medium">Delete {scope === "following" ? "this and later repeats" : "this task"}?</span><Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>Keep</Button><Button size="sm" variant="danger" busy={busy} onClick={() => run(() => request(`/api/tasks/${task.id}?scope=${scope}`, "DELETE"), "Task deleted")}>Delete</Button></> : <>
          <Button size="icon" variant="ghost" aria-label="Delete task" onClick={() => setConfirming(true)}><Trash2 /></Button>
          <Button size="icon" variant="ghost" aria-label="Duplicate task" onClick={() => run(() => request(`/api/tasks/${task.id}/duplicate`, "POST"), "Task duplicated")}><Copy /></Button>
          <Button variant="outline" className="mr-auto" onClick={() => run(() => request(`/api/tasks/${task.id}/complete`, "POST", { done: !task.completedAt }), task.completedAt ? "Marked not done" : "Task completed")}>{task.completedAt ? <><RotateCcw /> Not done</> : <><CheckCircle2 /> Complete</>}</Button>
        </>)}
        {!confirming && <Button type="submit" form="task-form" busy={busy}>{task ? "Save" : "Add task"}</Button>}
      </>}>
      <form id="task-form" onSubmit={save} className="space-y-4">
        <Field label="Title"><Input autoFocus={!task} required maxLength={200} value={f.title} onChange={(e) => set("title", e.target.value)} placeholder="Solve 5 graph questions" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date" className={task?.seriesId && scope === "following" ? "opacity-50" : ""}><DateInput required disabled={!!task?.seriesId && scope === "following"} value={f.date} onChange={(v) => set("date", v)} /></Field>
          <Field label="Duration (min)"><Input type="number" inputMode="numeric" min={5} max={1440} step={5} required value={f.durationMinutes || ""} onChange={(e) => set("durationMinutes", Number(e.target.value))} /></Field>
          <Field label="Start time"><Input type="time" value={f.startTime} onChange={(e) => setF((x) => ({ ...x, startTime: e.target.value, reminderMinutes: e.target.value && !x.startTime && x.reminderMinutes === null ? me.notificationPrefs.defaultReminder : x.reminderMinutes }))} /></Field>
          <Field label="End time"><Input type="time" disabled={!f.startTime} value={end} onChange={(e) => { const d = toMinutes(e.target.value || "00:00") - toMinutes(f.startTime); if (d >= 5) set("durationMinutes", d); }} /></Field>
          <Field label="Category"><Select value={f.category} onChange={(e) => set("category", e.target.value)}>{Object.entries(CATEGORIES).map(([k, c]) => <option key={k} value={k}>{c.label}</option>)}</Select></Field>
          <Field label="Priority"><Select value={f.priority} onChange={(e) => set("priority", e.target.value as Task["priority"])}><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></Select></Field>
        </div>
        {canJoin && <div className="rounded-lg border px-3">
          <SwitchRow label="Add to sprint" hint={!inSprint || !sprint ? "Counts towards your sprint's progress." : outside ? `Choose a date from ${formatDate(sprint.startDate)} to ${formatDate(sprint.endDate)}.` : "Stays on the date you choose when the sprint is replanned."} checked={inSprint} onCheckedChange={setInSprint} />
          {current && inSprint && !task?.completedAt && lightest && lightest !== f.date && <Button size="sm" variant="ghost" className="mb-2 -ml-3 text-strong" onClick={() => set("date", lightest)}>Move to the lightest day, {formatDate(lightest)}</Button>}
        </div>}
        <Field label="Reminder" hint={!f.startTime && f.reminderMinutes !== null ? "With no start time, this counts back from 9:00 AM." : undefined}>
          <Select value={f.reminderMinutes === null ? "" : f.reminderMinutes} onChange={(e) => set("reminderMinutes", e.target.value === "" ? null : Number(e.target.value))}>
            {REMINDERS.map(([v, l]) => <option key={l} value={v ?? ""}>{l}</option>)}
            {f.reminderMinutes !== null && !REMINDERS.some(([v]) => v === f.reminderMinutes) && <option value={f.reminderMinutes}>{f.reminderMinutes} min before</option>}
          </Select>
        </Field>
        <fieldset><legend className="mb-1.5 text-sm font-medium">Subtasks</legend>
          <ul className="space-y-1">{subs.map((s, i) => (
            <li key={i} className="flex min-h-10 items-center gap-3"><Checkbox checked={s.done} aria-label={`${s.title}, done`} onCheckedChange={(v) => setSubs(subs.map((x, j) => (j === i ? { ...x, done: !!v } : x)))} /><span className={s.done ? "flex-1 text-muted line-through" : "flex-1"}>{s.title}</span><Button size="icon" variant="ghost" aria-label={`Remove ${s.title}`} onClick={() => setSubs(subs.filter((_, j) => j !== i))}><X /></Button></li>
          ))}</ul>
          <div className="flex gap-2"><Input aria-label="New subtask" value={sub} maxLength={200} placeholder="Add a subtask" onChange={(e) => setSub(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addSub(); } }} /><Button variant="outline" size="icon" aria-label="Add subtask" onClick={addSub}><Plus /></Button></div>
        </fieldset>
        <Field label="Description"><Textarea value={f.description} maxLength={4000} onChange={(e) => set("description", e.target.value)} /></Field>
        <Field label="Notes"><Textarea value={f.notes} maxLength={8000} placeholder="Links, approaches, mistakes to revisit" onChange={(e) => set("notes", e.target.value)} /></Field>
        {!task && <div className="space-y-3">
          <Field label="Repeat"><Select value={repeat} onChange={(e) => { setRepeat(e.target.value as typeof repeat); if (!weekdays.length) setWeekdays([new Date(`${f.date}T00:00:00Z`).getUTCDay()]); }}><option value="none">Doesn&apos;t repeat</option><option value="daily">Every day</option><option value="weekly">Every week</option></Select></Field>
          {repeat === "weekly" && <WeekdayPicker label="Repeat on" value={weekdays} onChange={(v) => v.length && setWeekdays(v)} />}
          {repeat !== "none" && <Field label="Repeat until" hint="Leave empty to repeat with no end date."><DateInput min={f.date} value={until} onChange={setUntil} /></Field>}
        </div>}
        {task?.seriesId && <Field label="Apply changes to"><Select value={scope} onChange={(e) => setScope(e.target.value as typeof scope)}><option value="one">Only {formatDate(task.date)}</option><option value="following">This and later repeats</option></Select></Field>}
        {planned && task && <p className="text-sm text-muted">{task.locked ? "You've edited this sprint task, so AI updates leave it as it is." : "Part of your sprint. Once you edit it, AI updates leave it as it is."}</p>}
        {error && <p role="alert" className="font-medium text-danger">{error}</p>}
      </form>
    </Modal>
  );
}
