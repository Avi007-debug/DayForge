"use client";
import { Copy, Crown, Eye, LogOut, MoreVertical, Pencil, Plus, RefreshCw, Shield, Trash2, UserMinus } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import type { GroupView } from "@/app/api/groups/[id]/route";
import { SharedWorkDialog } from "@/components/groups/shared-work";
import { timeAgo } from "@/components/shell/notification-bell";
import { DateInput } from "@/components/ui/date-input";
import { Avatar, Bar, Button, Checkbox, Empty, ErrorNote, Field, Input, Loading, Menu, MenuItem, Modal, PageHeader, Select, SwitchRow, Textarea } from "@/components/ui";
import { act, request, useApi, useMe } from "@/lib/client";
import { addDays, formatDate, formatDuration, formatTime, toInstant, zoned } from "@/lib/dates";
import { native } from "@/lib/native";
import { CATEGORIES, categoryOf } from "@/lib/types";
import { cn, plural } from "@/lib/utils";

type GTask = GroupView["tasks"][number];
export default function GroupPage() {
  const { id } = useParams<{ id: string }>();
  const url = `/api/groups/${id}`;
  // Polling keeps members in step within a few seconds on any host.
  const { data: g, error, mutate } = useApi<GroupView>(url, { refreshInterval: 6000 });
  const me = useMe();
  const router = useRouter();
  const [editing, setEditing] = useState<GTask | "new" | null>(null);
  const [viewing, setViewing] = useState<GroupView["members"][number] | null>(null);
  const [dialog, setDialog] = useState<"" | "edit" | "delete" | "leave">("");
  if (!g) return error ? <ErrorNote error={error} retry={() => mutate()} /> : <Loading rows={5} />;
  const manager = g.role !== "member";
  const link = `${location.origin}/join/${g.inviteCode}`;
  const share = async () => { const app = native(); if (app?.share) app.share(`Join ${g.name} on DayForge`, link); else if (navigator.share && matchMedia("(pointer: coarse)").matches) await navigator.share({ title: `Join ${g.name} on DayForge`, url: link }).catch(() => {}); else await navigator.clipboard.writeText(link).then(() => toast.success("Invite link copied"), () => toast(link)); };
  const go = async (fn: () => Promise<unknown>, msg: string) => { if (await act(async () => { await fn(); return true; }, msg)) router.push("/groups"); };
  const upcoming = g.tasks.filter((t) => Date.parse(t.dueAt as unknown as string) >= Date.now());
  const past = g.tasks.filter((t) => Date.parse(t.dueAt as unknown as string) < Date.now()).reverse();

  return (
    <>
      <PageHeader title={g.name} sub={g.description || undefined}>
        <Button variant="outline" onClick={share}><Copy /> Invite link</Button><Button onClick={() => setEditing("new")}><Plus /> Shared task</Button>
        <Menu trigger={<Button variant="ghost" size="icon" aria-label="Group actions"><MoreVertical /></Button>}>
          {manager && <MenuItem onSelect={() => setDialog("edit")}><Pencil /> Edit group</MenuItem>}
          {manager && <MenuItem onSelect={() => void act(() => request(`${url}/invite`, "POST"), "New invite link made. The old one no longer works.")}><RefreshCw /> Reset invite link</MenuItem>}
          {g.role !== "owner" && <MenuItem danger onSelect={() => setDialog("leave")}><LogOut /> Leave group</MenuItem>}
          {g.role === "owner" && <MenuItem danger onSelect={() => setDialog("delete")}><Trash2 /> Delete group</MenuItem>}
        </Menu>
      </PageHeader>
      <div className="mb-7 max-w-xl"><p className="tnum mb-2 flex justify-between gap-3"><span className="font-medium">{g.tasks.length ? `${g.progress}% of shared work done` : "No shared work yet"}</span><span className="text-muted">Group streak: {plural(g.streak, "day")}</span></p><Bar value={g.progress} label="Group progress" /></div>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section aria-labelledby="st" className="min-w-0"><h2 id="st" className="mb-3">Shared tasks</h2>
          {upcoming.length ? <ul className="divide-y rounded-xl border bg-surface">{upcoming.map((t) => <SharedRow key={t.id} t={t} g={g} edit={() => setEditing(t)} />)}</ul> : <Empty title="No open shared tasks" action={<Button variant="outline" onClick={() => setEditing("new")}><Plus /> Shared task</Button>}>Add one with a deadline. Everyone ticks it off for themselves.</Empty>}
          {past.length > 0 && <details className="mt-5"><summary className="min-h-10 font-semibold">Past deadlines ({past.length})</summary><ul className="mt-2 divide-y rounded-xl border bg-surface">{past.map((t) => <SharedRow key={t.id} t={t} g={g} edit={() => setEditing(t)} />)}</ul></details>}
        </section>
        <aside className="space-y-8">
          <section aria-labelledby="mem"><h2 id="mem" className="mb-3">Members</h2>
            <ul className="space-y-3">{g.members.map((m) => {
              const self = m.userId === me.id;
              const canRemove = !self && m.role !== "owner" && (g.role === "owner" || (g.role === "admin" && m.role === "member"));
              return (
                <li key={m.userId} className="flex items-center gap-3"><Avatar name={m.name} />
                  <div className="min-w-0 flex-1"><p className="truncate font-medium">{m.name}{self && " (you)"}{m.role !== "member" && <span className="ml-2 text-sm font-normal text-muted capitalize">{m.role}</span>}</p>
                    <p className="tnum text-[13px] text-muted">{m.sharedDone}/{g.tasks.length} shared{m.personal ? `, ${m.personal.done}/${m.personal.total} own today, ${plural(m.personal.streak, "day")} streak` : ""}</p></div>
                  {(m.shareTasks || m.shareSprint) && <Button variant="outline" size="sm" aria-label={self ? "View what your group sees" : `View ${m.name}'s ${m.shareTasks ? "tasks" : "sprint"}`} onClick={() => setViewing(m)}><Eye /> View</Button>}
                  {(canRemove || (g.role === "owner" && !self)) && <Menu trigger={<Button variant="ghost" size="icon" aria-label={`Manage ${m.name}`}><MoreVertical /></Button>}>
                    {g.role === "owner" && <MenuItem onSelect={() => void act(() => request(`${url}/members/${m.userId}`, "PATCH", { role: m.role === "admin" ? "member" : "admin" }), "Role changed")}><Shield /> {m.role === "admin" ? "Make member" : "Make admin"}</MenuItem>}
                    {g.role === "owner" && <MenuItem onSelect={() => void act(() => request(`${url}/members/${m.userId}`, "PATCH", { role: "owner" }), `${m.name} is now the owner`)}><Crown /> Make owner</MenuItem>}
                    {canRemove && <MenuItem danger onSelect={() => void act(() => request(`${url}/members/${m.userId}`, "DELETE"), `${m.name} removed`)}><UserMinus /> Remove</MenuItem>}
                  </Menu>}
                </li>);
            })}</ul></section>
          <section aria-labelledby="board"><h2 id="board" className="mb-1">This week&apos;s leaderboard</h2>
            {g.board.length > 0 && <ol className="mb-1 divide-y rounded-xl border bg-surface">{g.board.map((b, i) => <li key={b.userId} className="tnum flex items-center gap-3 px-4 py-2.5"><span className="w-4 font-bold text-strong">{i + 1}</span><span className="min-w-0 flex-1 truncate font-medium">{b.name}{b.userId === me.id && " (you)"}</span><span className="text-sm text-muted">{formatDuration(b.minutes)}, {plural(b.tasks, "task")}</span></li>)}</ol>}
            <SwitchRow label="Join the leaderboard" hint="Shows the time and number of tasks you finished since Monday, never what they are." checked={g.me.shareWeek} onCheckedChange={(v) => void act(() => request(`${url}/members/${me.id}`, "PATCH", { shareWeek: v }), v ? "You're on the leaderboard" : "You left the leaderboard")} /></section>
          <section aria-labelledby="share"><h2 id="share" className="mb-1">Share your own work</h2>
            <p className="mb-1 text-sm text-muted">Let this group see what you planned and what you missed. They can look and nudge you, but not change anything. Your notes stay private.</p>
            <SwitchRow label="Show my daily tasks" hint="Today and the last 6 days" checked={g.me.shareTasks} onCheckedChange={(v) => void act(() => request(`${url}/members/${me.id}`, "PATCH", { shareTasks: v }), v ? "Your group can now see your daily tasks" : "Your daily tasks are hidden")} />
            <SwitchRow label="Show my sprint" hint="Your current sprint and its progress" checked={g.me.shareSprint} onCheckedChange={(v) => void act(() => request(`${url}/members/${me.id}`, "PATCH", { shareSprint: v }), v ? "Your group can now see your sprint" : "Your sprint is hidden")} /></section>
          <section aria-labelledby="notif"><h2 id="notif" className="mb-1">Your notifications</h2>
            <SwitchRow label="Member activity" hint="When someone joins or finishes a task" checked={g.me.notifyCompletions} onCheckedChange={(v) => void act(() => request(`${url}/members/${me.id}`, "PATCH", { notifyCompletions: v }))} />
            <SwitchRow label="Shared reminders" hint="Before group deadlines" checked={g.me.notifyReminders} onCheckedChange={(v) => void act(() => request(`${url}/members/${me.id}`, "PATCH", { notifyReminders: v }))} /></section>
          <section aria-labelledby="act"><h2 id="act" className="mb-3">Activity</h2><ul className="space-y-2.5">{g.activity.slice(0, 12).map((a) => <li key={a.id} className="text-sm"><span className="font-medium">{a.name ?? "Former member"}</span> {a.text} <span className="whitespace-nowrap text-muted">{timeAgo(a.createdAt as unknown as string)}</span></li>)}</ul></section>
        </aside>
      </div>
      {editing && <TaskDialog url={url} task={editing === "new" ? null : editing} close={() => setEditing(null)} />}
      {viewing && <SharedWorkDialog key={viewing.userId} groupId={id} member={viewing} self={viewing.userId === me.id} close={() => setViewing(null)} />}
      <Modal open={dialog === "edit"} onOpenChange={() => setDialog("")} title="Edit group" footer={<Button type="submit" form="edit-group">Save</Button>}>
        <form id="edit-group" className="space-y-4" onSubmit={async (e) => { e.preventDefault(); const f = new FormData(e.currentTarget); if (await act(() => request(url, "PATCH", { name: f.get("name"), description: f.get("description") }), "Group saved")) setDialog(""); }}><Field label="Name"><Input name="name" required maxLength={60} defaultValue={g.name} /></Field><Field label="Description"><Input name="description" maxLength={300} defaultValue={g.description} /></Field></form>
      </Modal>
      <Modal open={dialog === "delete"} onOpenChange={() => setDialog("")} title={`Delete ${g.name}?`} footer={<><Button variant="ghost" onClick={() => setDialog("")}>Keep group</Button><Button variant="danger" onClick={() => go(() => request(url, "DELETE"), "Group deleted")}>Delete group</Button></>}><p>Shared tasks and activity are removed for all {plural(g.members.length, "member")}. Personal tasks aren&apos;t affected.</p></Modal>
      <Modal open={dialog === "leave"} onOpenChange={() => setDialog("")} title={`Leave ${g.name}?`} footer={<><Button variant="ghost" onClick={() => setDialog("")}>Stay</Button><Button variant="danger" onClick={() => go(() => request(`${url}/members/${me.id}`, "DELETE"), "You left the group")}>Leave group</Button></>}><p>You&apos;ll need a new invite link to come back.</p></Modal>
    </>
  );
}

function SharedRow({ t, g, edit }: { t: GTask; g: GroupView; edit: () => void }) {
  const me = useMe();
  const url = `/api/groups/${g.id}/tasks/${t.id}`;
  const [opt, setOpt] = useState<boolean | null>(null);
  const done = opt ?? t.doneBy.includes(me.id);
  const at = zoned(me.timezone, new Date(t.dueAt));
  const cat = categoryOf(t.category);
  return (
    <li className="flex items-start gap-3 px-3 py-3 sm:px-4">
      <Checkbox className="mt-px" color={cat.color} checked={done} aria-label={`I've done ${t.title}`} onCheckedChange={async (v) => { setOpt(!!v); await act(() => request(url, "POST", { done: !!v })); setOpt(null); }} />
      <div className="min-w-0 flex-1"><p className={cn("font-medium break-words", done && "text-muted line-through")}>{t.title}</p>{t.description && <p className="text-sm text-muted">{t.description}</p>}
        <p className="text-[13px] text-muted">Due {formatDate(at.date)}, {formatTime(at.time)} <span className="ml-2 font-medium" style={{ color: cat.color }}>{cat.label}</span></p>
        <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Who has finished">{g.members.map((m) => { const d = t.doneBy.includes(m.userId); return <li key={m.userId} className={cn("rounded-md border px-2 py-0.5 text-[13px]", d ? "border-success/40 font-medium text-success" : "text-muted")}>{m.name.split(" ")[0]}{d ? " done" : ""}</li>; })}</ul></div>
      {(g.role !== "member" || t.createdBy === me.id) && <Menu trigger={<Button variant="ghost" size="icon" className="-mr-2 text-muted" aria-label={`Actions for ${t.title}`}><MoreVertical /></Button>}><MenuItem onSelect={edit}><Pencil /> Edit</MenuItem><MenuItem danger onSelect={() => void act(() => request(url, "DELETE"), "Shared task deleted")}><Trash2 /> Delete</MenuItem></Menu>}
    </li>
  );
}

function TaskDialog({ url, task, close }: { url: string; task: GTask | null; close: () => void }) {
  const { timezone } = useMe();
  const now = zoned(timezone);
  // Tonight at 9, or tomorrow once that is too close.
  const due = task ? zoned(timezone, new Date(task.dueAt)) : { date: now.time < "20:00" ? now.date : addDays(now.date, 1), time: "21:00" };
  const before = task?.remindAt ? Math.round((Date.parse(task.dueAt as unknown as string) - Date.parse(task.remindAt as unknown as string)) / 60_000) : task ? "" : 60;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const dueAt = toInstant(f.date, f.time, timezone);
    const body = { title: f.title, description: f.description, category: f.category, dueAt: dueAt.toISOString(), remindAt: f.remind ? new Date(dueAt.getTime() - Number(f.remind) * 60_000).toISOString() : null };
    setBusy(true); setError("");
    try { await request(task ? `${url}/tasks/${task.id}` : `${url}/tasks`, task ? "PUT" : "POST", body); await act(async () => {}, task ? "Shared task saved" : "Shared task added"); close(); } catch (x) { setError((x as Error).message); setBusy(false); }
  }
  return (
    <Modal open onOpenChange={close} title={task ? "Edit shared task" : "New shared task"} footer={<Button type="submit" form="shared" busy={busy}>{task ? "Save" : "Add for everyone"}</Button>}>
      <form id="shared" onSubmit={save} className="space-y-4">
        <Field label="Title"><Input name="title" required maxLength={200} defaultValue={task?.title} placeholder="Complete 10 Binary Search questions" /></Field>
        <div className="grid grid-cols-2 gap-3"><Field label="Due date"><DateInput name="date" required defaultValue={due.date} /></Field><Field label="Due time"><Input type="time" name="time" required defaultValue={due.time} /></Field>
          <Field label="Reminder"><Select name="remind" defaultValue={before}><option value="">No reminder</option><option value="0">At the deadline</option><option value="30">30 min before</option><option value="60">1 hour before</option><option value="180">3 hours before</option><option value="1440">1 day before</option></Select></Field>
          <Field label="Category"><Select name="category" defaultValue={task?.category ?? "dsa"}>{Object.entries(CATEGORIES).map(([k, c]) => <option key={k} value={k}>{c.label}</option>)}</Select></Field></div>
        <Field label="Description"><Textarea name="description" maxLength={2000} defaultValue={task?.description} /></Field>
        {error && <p role="alert" className="font-medium text-danger">{error}</p>}
      </form>
    </Modal>
  );
}
