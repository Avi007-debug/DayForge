"use client";
import { AlarmClock, Bell, Phone, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { PushToggle } from "@/components/settings/push-toggle";
import { SoundFields } from "@/components/settings/sound-fields";
import type { Alarm } from "@/components/shell/alarm-ringer";
import { useTaskEditor } from "@/components/tasks/editor";
import type { Task } from "@/components/tasks/types";
import { Button, Empty, ErrorNote, Field, Input, Loading, Modal, PageHeader, repeatLabel, Segmented, Switch, SwitchRow, WeekdayPicker } from "@/components/ui";
import { act, request, useApi, useMe } from "@/lib/client";
import { addDays, formatDate, formatTime, zoned } from "@/lib/dates";
import { native } from "@/lib/native";
import { cn } from "@/lib/utils";

export default function Reminders() {
  const me = useMe();
  const today = zoned(me.timezone).date;
  const { data, error, mutate } = useApi<{ alarms: Alarm[] }>("/api/alarms");
  const week = useApi<{ tasks: Task[] }>(`/api/tasks?from=${today}&to=${addDays(today, 7)}`);
  const { open } = useTaskEditor();
  const [editing, setEditing] = useState<Alarm | "new" | null>(null);
  const upcoming = (week.data?.tasks ?? []).filter((t) => t.reminderMinutes !== null && !t.completedAt).slice(0, 12);
  return (
    <>
      <PageHeader title="Reminders and alarms"><Button onClick={() => setEditing("new")}><Plus /> New</Button></PageHeader>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section className="min-w-0">
          {!data ? error ? <ErrorNote error={error} retry={() => mutate()} /> : <Loading rows={3} /> : !data.alarms.length ? <Empty title="No reminders or alarms" action={<Button variant="outline" onClick={() => setEditing("new")}><Plus /> New</Button>}>Set a 7:00 AM alarm to start DSA, or a 9:00 PM reminder to review your day.</Empty> : (
            <ul className="divide-y rounded-xl border bg-surface">{data.alarms.map((a) => (
              <li key={a.id} className="flex items-center gap-4 px-4 py-3">
                <button onClick={() => setEditing(a)} className={cn("min-w-0 flex-1 text-left", !a.enabled && "text-muted")}><span className="tnum block text-2xl font-bold">{formatTime(a.time)}</span><span className="flex flex-wrap items-center gap-x-2 text-sm">{a.kind === "alarm" ? <AlarmClock className="size-4" aria-label="Alarm" /> : <Bell className="size-4" aria-label="Reminder" />}<span className="font-medium">{a.label}</span><span className="text-muted">{repeatLabel(a.repeat)}</span>{a.phoneCall && <Phone className="size-3.5" aria-label="Calls your phone" />}</span></button>
                <Switch checked={a.enabled} aria-label={`${a.label} on`} onCheckedChange={(enabled) => void act(() => request(`/api/alarms/${a.id}`, "PATCH", { enabled }))} />
              </li>))}</ul>)}
        </section>
        <aside className="space-y-8">
          <section><h2 className="mb-1">This device</h2><PushToggle />
            {!native() && <details className="mt-3 text-sm"><summary className="min-h-9 font-medium">When can an alarm ring?</summary><div className="space-y-2 text-muted"><p>With DayForge open, alarms ring at full screen with sound until you stop them.</p><p>With it closed, you get a notification that repeats until you snooze or dismiss it, for up to 10 minutes. Its sound follows your phone&apos;s settings, and silent mode, Focus or battery saving can mute or delay it.</p><p>If you must not miss something, use your phone&apos;s own alarm as well{me.phoneAvailable ? ", or turn on phone calls in Settings" : ""}.</p></div></details>}</section>
          <section><h2 className="mb-3">Upcoming task reminders</h2>
            {upcoming.length ? <ul className="space-y-1">{upcoming.map((t) => <li key={t.id}><button onClick={() => open(t.id)} className="-mx-2 w-full rounded-lg px-2 py-1.5 text-left hover:bg-tint"><span className="block font-medium">{t.title}</span><span className="text-[13px] text-muted">{formatDate(t.date)}{t.startTime && `, ${formatTime(t.startTime)}`}</span></button></li>)}</ul> : <p className="text-muted">None in the next 7 days. Add a reminder when you edit a task.</p>}</section>
        </aside>
      </div>
      {editing && <Editor alarm={editing === "new" ? null : editing} close={() => setEditing(null)} />}
    </>
  );
}

function Editor({ alarm, close }: { alarm: Alarm | null; close: () => void }) {
  const me = useMe();
  const [a, setA] = useState({ label: alarm?.label ?? "", kind: alarm?.kind ?? ("alarm" as Alarm["kind"]), time: alarm?.time ?? "07:00", repeat: alarm?.repeat ?? [], sound: alarm?.sound ?? me.alarmPrefs.sound, volume: alarm?.volume ?? me.alarmPrefs.volume, snoozeMinutes: alarm?.snoozeMinutes ?? me.alarmPrefs.snoozeMinutes, phoneCall: alarm?.phoneCall ?? false });
  const set = (p: Partial<typeof a>) => setA({ ...a, ...p });
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, msg: string) => { setBusy(true); if (await act(async () => { await fn(); return true; }, msg)) close(); setBusy(false); };
  return (
    <Modal open onOpenChange={close} title={alarm ? "Edit" : "New alarm or reminder"} footer={<>{alarm && <Button variant="ghost" size="icon" className="mr-auto" aria-label="Delete" onClick={() => run(() => request(`/api/alarms/${alarm.id}`, "DELETE"), "Deleted")}><Trash2 /></Button>}<Button type="submit" form="alarm" busy={busy}>Save</Button></>}>
      <form id="alarm" className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run(() => request(alarm ? `/api/alarms/${alarm.id}` : "/api/alarms", alarm ? "PATCH" : "POST", { ...a, enabled: true }), a.kind === "alarm" ? "Alarm set" : "Reminder set"); }}>
        <Segmented className="flex" label="Type" value={a.kind} onChange={(kind) => set({ kind })} options={[{ value: "alarm", label: "Alarm, rings" }, { value: "reminder", label: "Reminder, notifies" }]} />
        <div className="grid grid-cols-[9rem_1fr] gap-3"><Field label="Time"><Input type="time" required value={a.time} onChange={(e) => set({ time: e.target.value })} /></Field><Field label="Name"><Input required maxLength={80} value={a.label} placeholder="Start DSA" onChange={(e) => set({ label: e.target.value })} /></Field></div>
        <div><p className="mb-1.5 text-sm font-medium">Repeat <span className="font-normal text-muted">({repeatLabel(a.repeat).toLowerCase()})</span></p><WeekdayPicker label="Repeat on" value={a.repeat} onChange={(repeat) => set({ repeat })} /></div>
        {a.kind === "alarm" && <>
          <SoundFields value={a} onChange={set} />
          {me.phoneAvailable && <SwitchRow label="Also call my phone" hint={me.phoneVerified ? me.phone : "Verify your number in Settings first."} disabled={!me.phoneVerified} checked={a.phoneCall} onCheckedChange={(phoneCall) => set({ phoneCall })} />}
        </>}
      </form>
    </Modal>
  );
}
