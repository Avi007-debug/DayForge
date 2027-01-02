"use client";
import { toast } from "sonner";
import { mutate } from "swr";
import { addDays, zoned } from "./dates";
import { native } from "./native";
import { ApiError, isOffline, send, sendChange } from "./net";
import { AHEAD, applyChange, daysOf, findTask, rollOver, type Change, type Json } from "./offline-changes";

// What the app last saw is kept on this device, so it opens without a connection. Changes made meanwhile
// wait in a queue. Everything here is removed on sign-out.
const DATA = "df-data:", QUEUE = "df-queue";
const KEEP = /^\/api\/(me|overview|sprints|tasks\?.*|tasks\/[^/]+|alarms|groups|groups\/[^/]+|focus|review.*|quote|notifications)$/;
const MOST = 40;

const read = <T,>(key: string): T | null => { try { return JSON.parse(localStorage.getItem(key) ?? "null"); } catch { return null; } };
const savedKeys = () => { try { return Object.keys(localStorage).filter((k) => k.startsWith(DATA)); } catch { return []; } };
/** Older versions could save an empty answer when the connection dropped; those don't count. */
const saved = (url: string) => { const v = read<{ v: Json }>(DATA + url)?.v; return v && Object.keys(v).length ? v : null; };

export function remember(url: string, v: unknown) {
  if (!KEEP.test(url)) return;
  try {
    localStorage.setItem(DATA + url, JSON.stringify({ t: Date.now(), v }));
    const keys = savedKeys();
    if (keys.length > MOST) keys.map((k) => ({ k, t: read<{ t: number }>(k)?.t ?? 0 })).sort((a, b) => a.t - b.t).slice(0, keys.length - MOST).forEach(({ k }) => localStorage.removeItem(k));
  } catch { savedKeys().forEach((k) => localStorage.removeItem(k)); /* Full: start over. */ }
}
export function forgetData() { savedKeys().forEach((k) => localStorage.removeItem(k)); }
export function forgetAll() { forgetData(); try { localStorage.removeItem(QUEUE); } catch { /* Nothing was stored. */ } announce(); }

/** Fills the screens' cache with what was saved, before anything is drawn. */
export async function restore() {
  const me = saved("/api/me"), overview = saved("/api/overview");
  const today = me && zoned(me.timezone).date;
  if (overview && today && overview.today < today) {
    remember("/api/overview", rollOver(overview, today, savedDays(today, today) ? saved(AHEAD)?.tasks ?? [] : []));
  }
  await Promise.all(savedKeys().map((k) => mutate(k.slice(DATA.length), saved(k.slice(DATA.length)) ?? undefined, { revalidate: false })));
}
export function savedTask(id: string) {
  for (const k of savedKeys()) { const t = findTask(saved(k.slice(DATA.length)), id); if (t) return t; }
  return null;
}

/** The tasks on these days, if every one of them is saved. */
export function savedDays(from: string, to: string): Json | null {
  const v = saved(AHEAD), have = v && daysOf(AHEAD, v);
  if (!v || !have || have.from > from || have.to < to) return null;
  const within = (t: Json) => t.date >= from && t.date <= to;
  return { tasks: v.tasks.filter(within), shared: v.shared.filter(within) };
}
let timer: ReturnType<typeof setTimeout> | undefined;
/** Saves the weeks around today again shortly. */
export function saveAhead(delay = 3000) {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    const me = saved("/api/me");
    if (!me || isOffline() || waiting()) return;
    const today = zoned(me.timezone).date, from = addDays(today, -37), to = addDays(today, 44);
    const v = await send<Json>(`/api/tasks?from=${from}&to=${to}`).catch(() => null);
    if (v && !waiting() && saved("/api/me")?.id === me.id) remember(AHEAD, { ...v, from, to });
  }, delay);
}

// ---- Queue --------------------------------------------------------------------------------

type Waiting = Change & { user: string; label: string; tries: number; n: string };
const queue = () => read<Waiting[]>(QUEUE) ?? [];
const setQueue = (q: Waiting[]) => { localStorage.setItem(QUEUE, JSON.stringify(q)); announce(); };
const listeners = new Set<() => void>();
const announce = () => listeners.forEach((f) => f());
export const waiting = () => queue().length;
export function onQueue(f: () => void) {
  const other = (e: StorageEvent) => { if (e.key === QUEUE) f(); };
  listeners.add(f); window.addEventListener("storage", other);
  return () => { listeners.delete(f); window.removeEventListener("storage", other); };
}

/** Saves a change for later and shows its effect now. */
export async function postpone(c: Change): Promise<Json> {
  const me = saved("/api/me");
  if (!me) throw new ApiError("You're offline, or the server can't be reached.", 0);
  const task = "id" in c ? savedTask(c.id) : null;
  const label = c.kind === "create" ? c.task.title : task?.title ?? "A change";
  setQueue([...queue(), { ...c, user: me.id, label, tries: 0, n: crypto.randomUUID() }]);
  await showChange(c, task);
  return c.kind === "create" ? c.task : { ok: true };
}
/** Makes saved data, and the screen, agree with a change. */
async function showChange(c: Change, task: Json | null) {
  if (c.kind === "create") remember(`/api/tasks/${c.id}`, c.task);
  await Promise.all(savedKeys().map(async (k) => {
    const url = k.slice(DATA.length), before = read<{ v: Json }>(k)?.v;
    const after = applyChange(url, before, c, task);
    if (after === null || JSON.stringify(after) === JSON.stringify(before)) return;
    remember(url, after);
    await mutate(url, after, { revalidate: false });
  }));
}

let running: Promise<void> | null = null;
/** Sends waiting changes in order. Stops at the first one that can't be sent yet. */
export const flush = () => (running ??= (async () => { await (navigator.locks ? navigator.locks.request("dayforge-queue", run) : run()); })().finally(() => { running = null; }));
async function run() {
  let sent = false;
  for (let c = queue()[0]; c; c = queue()[0]) {
    try {
      // The server refuses it if someone else has signed in here since.
      await sendChange(c.url, c.method, c.body, { "x-dayforge-user": c.user });
      sent = true;
    } catch (e) {
      const { status, message } = e as ApiError;
      if (status === 0 || status === 401 || status === 429) break;
      if (status >= 500 && c.tries < 4) { setQueue(queue().map((x) => (x.n === c.n ? { ...x, tries: x.tries + 1 } : x))); break; }
      if (!(c.kind === "delete" && status === 404)) toast.error(`“${c.label}” couldn't be updated: ${message}`, { duration: 10_000 });
    }
    setQueue(queue().filter((x) => x.n !== c.n));
  }
  if (sent) { native()?.sync(); saveAhead(); }
}
