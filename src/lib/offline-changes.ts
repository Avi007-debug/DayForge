import { addDays } from "./dates";

/** A change that can wait for a connection. Each one can safely be sent twice. */
export type Change = { url: string; method: string; body?: Json } & (
  | { kind: "complete"; id: string; done: boolean; at: string }
  | { kind: "subtask"; id: string; done: boolean }
  | { kind: "create"; id: string; task: Json }
  | { kind: "edit"; id: string; patch: Json }
  | { kind: "delete"; id: string }
  | { kind: "focus-start"; id: string; at: string }
  | { kind: "focus-stop"; at: string }
  | { kind: "focus-discard" });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = Record<string, any>;

const ID = "[0-9a-f-]{36}";
/** Recognises requests that can be saved for later. Anything else needs a connection. */
export function asChange(url: string, method: string, body: Json | undefined, now = new Date().toISOString(), newId?: string): Change | null {
  let m: RegExpExecArray | null;
  const base = { url, method, body };
  if ((m = new RegExp(`^/api/tasks/(${ID})/complete$`).exec(url)) && method === "POST") return { ...base, kind: "complete", id: m[1], done: !!body?.done, at: now, body: { ...body, at: now } };
  if ((m = new RegExp(`^/api/tasks/${ID}/subtasks/(${ID})$`).exec(url)) && method === "PATCH") return { ...base, kind: "subtask", id: m[1], done: !!body?.done };
  if (url === "/api/tasks" && method === "POST" && body && !body.recurrence && newId) return { ...base, kind: "create", id: newId, body: { ...body, id: newId }, task: newTask(newId, body, now) };
  if ((m = new RegExp(`^/api/tasks/(${ID})$`).exec(url)) && method === "PATCH" && body && body.scope !== "following") {
    const { scope: _, inSprint: __, ...patch } = body;
    return { ...base, kind: "edit", id: m[1], patch };
  }
  if ((m = new RegExp(`^/api/tasks/(${ID})(\\?scope=one)?$`).exec(url)) && method === "DELETE") return { ...base, kind: "delete", id: m[1] };
  if (url === "/api/focus") {
    if (method === "POST" && body) return { ...base, kind: "focus-start", id: body.taskId, at: body.at ?? now, body: { ...body, at: body.at ?? now } };
    if (method === "PATCH") return { ...base, kind: "focus-stop", at: body?.at ?? now, body: { at: body?.at ?? now } };
    if (method === "DELETE") return { ...base, kind: "focus-discard" };
  }
  return null;
}

function newTask(id: string, b: Json, now: string): Json {
  return {
    id, title: b.title, description: b.description ?? "", notes: b.notes ?? "", category: b.category ?? "misc", priority: b.priority ?? "medium", date: b.date, startTime: b.startTime ?? null,
    durationMinutes: b.durationMinutes ?? 30, reminderMinutes: b.reminderMinutes ?? null, completedAt: null, seriesId: null, sprintId: null, sprintItemKey: null, locked: false, spentSeconds: 0, createdAt: now,
    subtasks: withIds(id, b.subtasks ?? []),
  };
}
const withIds = (task: string, list: Json[]) => list.map((s, i) => ({ id: `${task}-${i}`, title: s.title, done: !!s.done }));

/** Copies data, letting `f` replace any object in it. Returning null removes an object from its list. */
function map(v: unknown, f: (o: Json) => Json | null): unknown {
  if (Array.isArray(v)) return v.map((x) => map(x, f)).filter((x) => x !== null);
  if (!v || typeof v !== "object") return v;
  const o = f(v as Json);
  return o && Object.fromEntries(Object.entries(o).map(([k, x]) => [k, map(x, f)]));
}
const isTask = (o: Json, id: string) => o.id === id && "completedAt" in o;
export function findTask(v: unknown, id: string): Json | null {
  if (!v || typeof v !== "object") return null;
  if (isTask(v as Json, id) && "subtasks" in v) return v as Json;
  for (const x of Object.values(v)) { const hit = findTask(x, id); if (hit) return hit; }
  return null;
}

/** The dates a saved list of tasks covers. */
export function daysOf(key: string, v?: Json) {
  const m = /^\/api\/tasks\?from=([\d-]+)&to=([\d-]+)/.exec(key);
  return m ? { from: m[1], to: m[2] } : key === AHEAD && v ? { from: v.from as string, to: v.to as string } : null;
}
/** Where the weeks around today are saved, so that the calendar works offline on days nobody opened. */
export const AHEAD = "/api/tasks?ahead";

const byTime = (a: Json, b: Json) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.startTime ?? "99") < (b.startTime ?? "99") ? -1 : (a.startTime ?? "99") > (b.startTime ?? "99") ? 1 : 0);
/** Puts a task in the lists of this response that its date belongs to, and takes it out of the others. */
function place(key: string, v: Json, t: Json): Json {
  const rest = (list: Json[]) => list.filter((x) => x.id !== t.id);
  if (key === "/api/overview") {
    const late = t.date < v.today && !t.completedAt && !t.seriesId;
    return { ...v, tasks: t.date === v.today ? [...rest(v.tasks), t].sort(byTime) : rest(v.tasks), overdue: late ? [...rest(v.overdue), t].sort(byTime) : rest(v.overdue) };
  }
  const days = daysOf(key, v);
  if (days) return { ...v, tasks: t.date >= days.from && t.date <= days.to ? [...rest(v.tasks), t].sort(byTime) : rest(v.tasks) };
  return v;
}

/** What a saved response looks like after a change. `task` is the task as it was, when it is known. */
export function applyChange(key: string, v: unknown, c: Change, task: Json | null): unknown {
  const focus = key === "/api/focus";
  switch (c.kind) {
    case "complete": {
      if (focus) return (v as Json).running?.taskId === c.id && c.done ? { running: null } : v;
      return totals(map(v, (o) => (isTask(o, c.id) ? { ...o, completedAt: c.done ? c.at : null } : o)));
    }
    case "subtask": return map(v, (o) => (o.id === c.id && "done" in o ? { ...o, done: c.done } : o));
    case "create": return place(key, v as Json, c.task);
    case "edit": {
      const patch = { ...c.patch, ...(c.patch.subtasks ? { subtasks: withIds(c.id, c.patch.subtasks) } : {}) };
      const changed = map(v, (o) => (isTask(o, c.id) ? { ...o, ...patch, ...("minutes" in o && c.patch.durationMinutes ? { minutes: c.patch.durationMinutes } : {}) } : o));
      return task && c.patch.date ? place(key, changed as Json, { ...task, ...patch }) : changed;
    }
    case "delete": {
      if (focus) return (v as Json).running?.taskId === c.id ? { running: null } : v;
      return map(v, (o) => (isTask(o, c.id) ? null : o));
    }
    case "focus-start": return focus && task ? { running: { id: c.at, startedAt: c.at, taskId: c.id, title: task.title, category: task.category, plannedMinutes: task.durationMinutes, earlierSeconds: task.spentSeconds ?? 0 } } : v;
    case "focus-stop": case "focus-discard": return focus ? { running: null } : v;
  }
}
/** The server counts a sprint's progress, so it is counted again here. */
const totals = (v: unknown) => map(v, (o) => {
  if (!Array.isArray(o.tasks) || !("completedTasks" in o)) return o;
  const minutes = (l: Json[]) => l.reduce((n, t) => n + t.durationMinutes, 0), done = o.tasks.filter((t: Json) => t.completedAt), all = minutes(o.tasks);
  return { ...o, completedTasks: done.length, progress: all ? Math.round((minutes(done) / all) * 100) : 0 };
});

/** Turns yesterday's saved overview into today's, from a saved range of days. */
export function rollOver(overview: Json, today: string, days: Json[]): Json {
  if (overview.today >= today) return overview;
  const tasks = days.filter((t) => t.date === today);
  const late = [...overview.overdue, ...overview.tasks, ...days].filter((t: Json) => !t.completedAt && !t.seriesId && t.date < today && t.date >= addDays(today, -14));
  return { ...overview, today, tasks, overdue: [...new Map(late.map((t: Json) => [t.id, t])).values()], shared: [] };
}
