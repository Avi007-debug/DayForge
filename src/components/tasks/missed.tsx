"use client";
import { CalendarCheck, CalendarRange, Trash2 } from "lucide-react";
import { useState } from "react";
import { act, request } from "@/lib/client";
import { formatDate, formatDuration } from "@/lib/dates";
import { categoryOf } from "@/lib/types";
import { plural } from "@/lib/utils";
import { Button, Checkbox, Modal } from "../ui";
import type { Task } from "./types";

type Action = "today" | "spread" | "drop";
const DONE: Record<Action, (n: number) => string> = {
  today: (n) => `${plural(n, "task")} moved to today`, spread: (n) => `${plural(n, "task")} spread over the coming days`, drop: (n) => `${plural(n, "task")} dropped`,
};

/** Asks what to do with unfinished work. Shown once a morning, and from the list on Today. */
export function MissedDialog({ tasks, close }: { tasks: Task[]; close: () => void }) {
  const [skipped, setSkipped] = useState<string[]>([]);
  const [busy, setBusy] = useState<Action | "">("");
  const [dropping, setDropping] = useState(false);
  const chosen = tasks.filter((t) => !skipped.includes(t.id));
  const run = async (action: Action) => {
    setBusy(action);
    if (await act(() => request("/api/tasks/missed", "POST", { action, ids: chosen.map((t) => t.id) }), DONE[action](chosen.length))) close(); else setBusy("");
  };
  return (
    <Modal open onOpenChange={(o) => !o && close()} title={`${plural(tasks.length, "task")} left from earlier`} description="What should happen to the ones you select?" footer={
      dropping ? <><span className="mr-auto text-sm font-medium">Delete {plural(chosen.length, "task")} for good?</span><Button variant="ghost" onClick={() => setDropping(false)}>Keep</Button><Button variant="danger" busy={busy === "drop"} onClick={() => run("drop")}>Delete</Button></>
        : <><Button variant="ghost" className="mr-auto text-danger" disabled={!chosen.length || !!busy} onClick={() => setDropping(true)}><Trash2 /> Drop</Button>
          <Button variant="outline" busy={busy === "today"} disabled={!chosen.length || !!busy} onClick={() => run("today")}>{busy !== "today" && <CalendarCheck />} Move to today</Button>
          <Button busy={busy === "spread"} disabled={!chosen.length || !!busy} onClick={() => run("spread")}>{busy !== "spread" && <CalendarRange />} Spread out</Button></>}>
      <ul className="divide-y">{tasks.map((t) => (
        <li key={t.id}><label className="flex min-h-12 items-center gap-3 py-2"><Checkbox checked={!skipped.includes(t.id)} color={categoryOf(t.category).color} onCheckedChange={(v) => setSkipped(v ? skipped.filter((x) => x !== t.id) : [...skipped, t.id])} />
          <span className="min-w-0 flex-1"><span className="block font-medium break-words">{t.title}</span><span className="text-[13px] text-muted">{formatDate(t.date)}, {formatDuration(t.durationMinutes)}</span></span></label></li>
      ))}</ul>
      <p className="mt-3 text-[13px] text-muted">Spreading gives each task to a light day: within your sprint for sprint tasks, or the next 7 days for others.</p>
    </Modal>
  );
}

const KEY = "missed-asked";
/** True the first time it is asked on a given day. */
export const firstAskToday = (today: string) => { try { return localStorage.getItem(KEY) !== today; } catch { return false; } };
export const markAsked = (today: string) => { try { localStorage.setItem(KEY, today); } catch { /* It asks again next time. */ } };
