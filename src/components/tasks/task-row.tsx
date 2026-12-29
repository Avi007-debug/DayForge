"use client";
import { Bell, ChevronDown, Copy, MoreVertical, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { act, request } from "@/lib/client";
import { formatDate, formatDuration, formatTime } from "@/lib/dates";
import { categoryOf } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button, Checkbox, Menu, MenuItem } from "../ui";
import { useTaskEditor } from "./editor";
import { TimerButton } from "./focus";
import type { Task } from "./types";

export function TaskRow({ task, showDate }: { task: Task; showDate?: boolean }) {
  const { open } = useTaskEditor();
  const [optimistic, setOptimistic] = useState<boolean | null>(null);
  const [expanded, setExpanded] = useState(false);
  const done = optimistic ?? !!task.completedAt;
  const cat = categoryOf(task.category);
  const toggle = async (v: boolean) => { setOptimistic(v); await act(() => request(`/api/tasks/${task.id}/complete`, "POST", { done: v })); setOptimistic(null); };
  const subDone = task.subtasks.filter((s) => s.done).length;
  return (
    <li className="group px-3 py-3 sm:px-4">
      <div className="flex items-start gap-3">
        <Checkbox className="mt-px" color={cat.color} checked={done} onCheckedChange={(v) => toggle(!!v)} aria-label={`Complete ${task.title}`} />
        <button className="min-w-0 flex-1 text-left" onClick={() => open(task.id)}>
          <span className={cn("block font-medium break-words transition-colors", done && "text-muted line-through")}>{task.title}</span>
          {task.description && <span className="line-clamp-2 text-sm text-muted">{task.description}</span>}
          <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[13px] text-muted">
            {showDate && <span className="font-medium text-warn">{formatDate(task.date)}</span>}
            {task.startTime && <span className="tnum font-medium text-text">{formatTime(task.startTime)}</span>}
            <span>{formatDuration(task.durationMinutes)}</span>
            {task.spentSeconds >= 60 && <span className="tnum font-medium text-text">{formatDuration(Math.round(task.spentSeconds / 60))} spent</span>}
            <span className="font-medium" style={{ color: cat.color }}>{cat.label}</span>
            {task.priority === "high" && <span className="font-semibold text-danger">High priority</span>}
            {task.priority === "low" && <span>Low priority</span>}
            {task.reminderMinutes !== null && !done && <span className="inline-flex items-center gap-1"><Bell className="size-3.5" /><span className="sr-only">Reminder on</span></span>}
          </span>
        </button>
        {task.subtasks.length > 0 && <Button variant="ghost" size="sm" className="tnum -my-1 px-2 text-muted" aria-expanded={expanded} aria-label={`Subtasks, ${subDone} of ${task.subtasks.length} done`} onClick={() => setExpanded(!expanded)}>{subDone}/{task.subtasks.length}<ChevronDown className={cn("transition-transform", expanded && "rotate-180")} /></Button>}
        {!done && <TimerButton task={task} />}
        <Menu trigger={<Button variant="ghost" size="icon" className="-my-1.5 -mr-2 text-muted" aria-label={`Actions for ${task.title}`}><MoreVertical /></Button>}>
          <MenuItem onSelect={() => open(task.id)}><Pencil /> Edit</MenuItem>
          <MenuItem onSelect={() => void act(() => request(`/api/tasks/${task.id}/duplicate`, "POST"), "Task duplicated")}><Copy /> Duplicate</MenuItem>
          <MenuItem danger onSelect={() => void act(() => request(`/api/tasks/${task.id}`, "DELETE"), "Task deleted")}><Trash2 /> Delete</MenuItem>
        </Menu>
      </div>
      {expanded && <ul className="mt-2 ml-9 space-y-1">{task.subtasks.map((s) => <Sub key={s.id} taskId={task.id} sub={s} />)}</ul>}
    </li>
  );
}
function Sub({ taskId, sub }: { taskId: string; sub: Task["subtasks"][number] }) {
  const [opt, setOpt] = useState<boolean | null>(null);
  const done = opt ?? sub.done;
  return <li><label className="flex min-h-9 items-center gap-3"><Checkbox className="size-[18px] rounded" checked={done} onCheckedChange={async (v) => { setOpt(!!v); await act(() => request(`/api/tasks/${taskId}/subtasks/${sub.id}`, "PATCH", { done: !!v })); setOpt(null); }} /><span className={cn("text-sm", done && "text-muted line-through")}>{sub.title}</span></label></li>;
}
