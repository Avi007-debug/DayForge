"use client";
import { Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { act, request } from "@/lib/client";
import { formatDate, formatTime } from "@/lib/dates";
import { toast } from "sonner";
import { Button, Input } from "../ui";
import type { Task } from "./types";

export function QuickAdd() {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    const t = await act(() => request<Task>("/api/tasks/quick", "POST", { text }));
    setBusy(false);
    if (t) { setText(""); toast.success(`Added “${t.title}” for ${formatDate(t.date)}${t.startTime ? `, ${formatTime(t.startTime)}` : ""}`); }
  }
  return <form onSubmit={submit} className="flex gap-2"><Input aria-label="Quick add a task" value={text} maxLength={300} onChange={(e) => setText(e.target.value)} placeholder="Complete 5 CSES questions tomorrow at 7 PM" /><Button type="submit" variant="outline" busy={busy} aria-label="Add">{!busy && <Plus />}<span className="max-sm:hidden">Add</span></Button></form>;
}
