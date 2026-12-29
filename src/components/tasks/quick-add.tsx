"use client";
import { Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { SprintList } from "@/app/api/sprints/route";
import { act, ApiError, refresh, request, useApi } from "@/lib/client";
import { formatDate, formatTime } from "@/lib/dates";
import { toast } from "sonner";
import { Button, Input } from "../ui";
import { useTaskEditor } from "./editor";
import type { Task } from "./types";

export function QuickAdd() {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const { create } = useTaskEditor();
  const list = useApi<SprintList>("/api/sprints").data;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    let t: Task;
    try { t = await request<Task>("/api/tasks/quick", "POST", { text }); void refresh(); } catch (e) {
      setBusy(false);
      // The server reads the date in the text. Without it, the form takes over.
      if ((e as ApiError).status === 0) { setText(""); create({ title: text.trim().slice(0, 200) }); } else toast.error((e as Error).message);
      return;
    }
    const sprint = (list ?? await request<SprintList>("/api/sprints").catch(() => null))?.active;
    setBusy(false);
    setText("");
    const fits = sprint && t.date >= sprint.startDate && t.date <= sprint.endDate;
    toast.success(`Added “${t.title}” for ${formatDate(t.date)}${t.startTime ? `, ${formatTime(t.startTime)}` : ""}`, fits ? {
      duration: 8000, action: { label: "Add to sprint", onClick: () => void act(() => request(`/api/tasks/${t.id}`, "PATCH", { inSprint: true }), "Added to your sprint") },
    } : undefined);
  }
  return <form onSubmit={submit} className="flex gap-2"><Input aria-label="Quick add a task" value={text} maxLength={300} onChange={(e) => setText(e.target.value)} placeholder="Complete 5 CSES questions tomorrow at 7 PM" /><Button type="submit" variant="outline" busy={busy} aria-label="Add">{!busy && <Plus />}<span className="max-sm:hidden">Add</span></Button></form>;
}
