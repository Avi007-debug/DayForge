"use client";
import { Check, MoreVertical, Play, Square, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import type { Focus } from "@/app/api/focus/route";
import { act, request, useApi } from "@/lib/client";
import { categoryOf } from "@/lib/types";
import { Button, Menu, MenuItem } from "../ui";
import { useTaskEditor } from "./editor";
import type { Task } from "./types";

export const useFocus = () => useApi<Focus>("/api/focus").data?.running ?? null;
const now = () => new Date().toISOString();
export const startTimer = (taskId: string) => act(() => request("/api/focus", "POST", { taskId, at: now() }));
export const stopTimer = () => act(() => request("/api/focus", "PATCH", { at: now() }));

const clock = (s: number) => [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, "0")).join(":").replace(/^00:/, "");

export function TimerButton({ task }: { task: Task }) {
  const on = useFocus()?.taskId === task.id;
  return <Button variant="ghost" size="icon" className={on ? "-my-1.5 text-strong" : "-my-1.5 text-muted"} aria-label={`${on ? "Stop" : "Start"} timer for ${task.title}`} onClick={() => void (on ? stopTimer() : startTimer(task.id))}>{on ? <Square className="fill-current" /> : <Play />}</Button>;
}

/** The running timer, in view on every page. */
export function FocusBar() {
  const s = useFocus();
  const { open } = useTaskEditor();
  const [time, setTime] = useState(() => Date.now());
  const id = s?.id;
  useEffect(() => { if (!id) return; setTime(Date.now()); const t = setInterval(() => setTime(Date.now()), 1000); return () => clearInterval(t); }, [id]);
  if (!s) return null;
  const elapsed = Math.max(0, Math.floor((time - Date.parse(s.startedAt as unknown as string)) / 1000));
  const total = s.earlierSeconds + elapsed;
  const share = Math.min(100, (total / 60 / s.plannedMinutes) * 100);
  return (
    <section aria-label="Focus timer" className="relative border-t bg-tint">
      <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-1.5 md:px-8">
        <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => open(s.taskId)}>
          <span role="timer" className="tnum text-lg font-bold text-strong">{clock(total)}</span>
          <span className="min-w-0"><span className="block truncate font-medium">{s.title}</span><span className="block text-[13px] text-muted">of {s.plannedMinutes} min planned</span></span>
        </button>
        <Button size="sm" variant="outline" onClick={() => void stopTimer()}><Square /> Stop</Button>
        <Button size="sm" onClick={() => void act(() => request(`/api/tasks/${s.taskId}/complete`, "POST", { done: true }), "Task completed")}><Check /> Done</Button>
        <Menu trigger={<Button size="icon" variant="ghost" className="-mr-2" aria-label="Timer actions"><MoreVertical /></Button>}><MenuItem danger onSelect={() => void act(() => request("/api/focus", "DELETE"), "This stretch wasn't counted")}><Trash2 /> Discard this stretch</MenuItem></Menu>
      </div>
      <span aria-hidden className="absolute bottom-0 left-0 h-0.5 transition-[width] duration-500" style={{ width: `${share}%`, background: categoryOf(s.category).color }} />
    </section>
  );
}
