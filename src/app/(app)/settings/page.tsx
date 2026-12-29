"use client";
import { Plus, X } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { AiSettings } from "@/components/settings/ai-settings";
import { AppInfo } from "@/components/settings/app-update";
import { PhoneSettings } from "@/components/settings/phone-settings";
import { PushToggle } from "@/components/settings/push-toggle";
import { SoundFields } from "@/components/settings/sound-fields";
import { LengthPicker } from "@/components/sprint/planner";
import { REMINDERS } from "@/components/tasks/types";
import { Button, Field, Input, Modal, Segmented, Select, SwitchRow, WeekdayPicker } from "@/components/ui";
import { act, refresh, request, saveMe, useMe } from "@/lib/client";
import { formatTime } from "@/lib/dates";
import { applyTheme, type Theme } from "@/lib/theme";
import type { QuoteTone } from "@/lib/types";

const SECTIONS = { profile: "Profile", goal: "Goal and messages", sprint: "Sprint planning", ai: "AI", notifications: "Notifications", alarms: "Alarms", calendar: "Calendar and theme", privacy: "Group privacy", app: "Android app", account: "Account" };
function Section({ id, children }: { id: keyof typeof SECTIONS; children: ReactNode }) { return <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-24 border-t pt-6 first:border-0 first:pt-0"><h2 id={`${id}-h`} className="mb-4 text-lg">{SECTIONS[id]}</h2><div className="space-y-4">{children}</div></section>; }
const saveAll = async (patch: Record<string, unknown>, msg?: string) => { if (await saveMe(patch, msg)) await refresh(); };

export default function Settings() {
  const me = useMe();
  const zones = Intl.supportedValuesOf("timeZone");
  const [days, setDays] = useState(me.sprintDays);
  const [sound, setSound] = useState(me.alarmPrefs);
  const [time, setTime] = useState("");
  const [deleting, setDeleting] = useState(false);
  const form = (fn: (f: Record<string, string>, el: HTMLFormElement) => void) => (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); fn(Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>, e.currentTarget); };
  const quote = (p: object) => saveAll({ quotePrefs: { ...me.quotePrefs, ...p } });
  const notif = (p: object) => saveAll({ notificationPrefs: { ...me.notificationPrefs, ...p } });
  return (
    <div className="grid gap-8 lg:grid-cols-[12rem_minmax(0,40rem)]">
      <div><h1 className="mb-4">Settings</h1><nav aria-label="Settings" className="hidden lg:sticky lg:top-24 lg:block">{Object.entries(SECTIONS).map(([k, l]) => <a key={k} href={`#${k}`} className="block py-1.5 text-muted hover:text-text">{l}</a>)}</nav></div>
      <div className="space-y-9">
        <Section id="profile"><form className="grid gap-4 sm:grid-cols-2" onSubmit={form((f) => saveAll({ name: f.name, timezone: f.timezone }))}>
          <Field label="Name"><Input name="name" required maxLength={60} defaultValue={me.name} /></Field><Field label="Email"><Input disabled value={me.email} /></Field>
          <Field label="Timezone"><Select name="timezone" defaultValue={me.timezone}>{!zones.includes(me.timezone) && <option>{me.timezone}</option>}{zones.map((z) => <option key={z}>{z}</option>)}</Select></Field><div className="self-end"><Button type="submit" variant="outline">Save profile</Button></div></form></Section>

        <Section id="goal"><form className="grid gap-4 sm:grid-cols-2" onSubmit={form((f) => saveAll({ targetCtc: f.targetCtc || null, careerGoal: f.careerGoal || null }))}>
          <Field label="Target package (CTC)"><Input name="targetCtc" key={me.targetCtc} maxLength={40} defaultValue={me.targetCtc ?? ""} placeholder="₹20 LPA" /></Field><Field label="Career goal"><Input name="careerGoal" maxLength={160} defaultValue={me.careerGoal ?? ""} placeholder="Backend engineer at a product company" /></Field><div><Button type="submit" variant="outline">Save goal</Button></div></form>
          <SwitchRow label="Motivational messages" hint="Each one names your target package and your current work." checked={me.quotePrefs.enabled} onCheckedChange={(enabled) => quote({ enabled })} />
          {me.quotePrefs.enabled && <><Field label="Tone"><Select value={me.quotePrefs.tone} onChange={(e) => quote({ tone: e.target.value as QuoteTone })}><option value="steady">Steady: calm and practical</option><option value="direct">Direct: blunt, no fluff</option><option value="warm">Warm: encouraging</option><option value="playful">Playful: light humour</option></Select></Field>
            <div><p className="mb-1.5 text-sm font-medium">Sent at ({me.quotePrefs.times.length} a day)</p><ul className="flex flex-wrap gap-2">{me.quotePrefs.times.map((t) => <li key={t} className="tnum flex h-10 items-center gap-1 rounded-lg border bg-surface pl-3">{formatTime(t)}<button aria-label={`Remove ${formatTime(t)}`} className="grid size-9 place-items-center text-muted hover:text-text" onClick={() => quote({ times: me.quotePrefs.times.filter((x) => x !== t) })}><X className="size-4" /></button></li>)}</ul>
              <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (time) { void quote({ times: [...me.quotePrefs.times, time] }); setTime(""); } }}><Input type="time" aria-label="New message time" className="w-36" value={time} onChange={(e) => setTime(e.target.value)} /><Button type="submit" variant="outline" disabled={!time || me.quotePrefs.times.length >= 12}><Plus /> Add time</Button></form></div></>}</Section>

        <Section id="sprint"><div><p className="mb-1.5 text-sm font-medium">Default length</p><div className="flex flex-wrap items-center gap-3"><LengthPicker value={days} onChange={setDays} />{days !== me.sprintDays && days > 0 && <Button size="sm" variant="outline" onClick={() => saveAll({ sprintDays: days })}>Save length</Button>}</div></div>
          <Field label="Daily limit" hint="New plans stay within this where they can."><Select value={me.dailyLimitMinutes} onChange={(e) => saveAll({ dailyLimitMinutes: Number(e.target.value) })}>{[...new Set([60, 90, 120, 180, 240, 300, 360, 480, 600, me.dailyLimitMinutes])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{m / 60} {m === 60 ? "hour" : "hours"}</option>)}</Select></Field>
          <div><p className="mb-1.5 text-sm font-medium">Days off</p><WeekdayPicker label="Days off" value={me.offWeekdays} onChange={(offWeekdays) => saveAll({ offWeekdays })} /></div></Section>

        <Section id="ai"><AiSettings /></Section>

        <Section id="notifications"><PushToggle />
          <SwitchRow label="Push to all my devices" hint="Turn off to keep notifications inside the app." checked={me.notificationPrefs.push} onCheckedChange={(push) => notif({ push })} /><SwitchRow label="Task reminders" checked={me.notificationPrefs.tasks} onCheckedChange={(tasks) => notif({ tasks })} /><SwitchRow label="Group updates" checked={me.notificationPrefs.groups} onCheckedChange={(groups) => notif({ groups })} />
          <Field label="Default reminder for timed tasks"><Select value={me.notificationPrefs.defaultReminder ?? ""} onChange={(e) => notif({ defaultReminder: e.target.value === "" ? null : Number(e.target.value) })}>{REMINDERS.map(([v, l]) => <option key={l} value={v ?? ""}>{l}</option>)}</Select></Field></Section>

        <Section id="alarms"><p className="text-muted">Used for new alarms. Each alarm can have its own.</p><SoundFields value={sound} onChange={(p) => setSound({ ...sound, ...p })} /><Button variant="outline" onClick={() => saveAll({ alarmPrefs: sound })}>Save alarm defaults</Button><div className="pt-2"><h3 className="mb-2">Phone calls</h3><PhoneSettings /></div></Section>

        <Section id="calendar"><div className="grid gap-4 sm:grid-cols-2"><Field label="Default view"><Select value={me.calendarView} onChange={(e) => saveAll({ calendarView: e.target.value })}><option value="day">Day</option><option value="week">Week</option><option value="month">Month</option><option value="agenda">Agenda</option></Select></Field><Field label="Week starts on"><Select value={me.weekStart} onChange={(e) => saveAll({ weekStart: Number(e.target.value) })}><option value={1}>Monday</option><option value={0}>Sunday</option></Select></Field></div>
          <div><p className="mb-1.5 text-sm font-medium">Theme</p><Segmented label="Theme" value={me.theme as Theme} onChange={(theme) => { applyTheme(theme); void saveAll({ theme }); }} options={[{ value: "light", label: "Light" }, { value: "dark", label: "Dark" }, { value: "system", label: "Match device" }]} /></div></Section>

        <Section id="privacy"><SwitchRow label="Share my daily progress with my groups" hint="Members see how many of your own tasks you finished today and your streak, never what the tasks are. To show the tasks themselves, turn that on inside a group." checked={me.shareProgress} onCheckedChange={(shareProgress) => saveAll({ shareProgress })} /></Section>

        <Section id="app"><AppInfo /></Section>

        <Section id="account"><form className="grid gap-4 sm:grid-cols-2" onSubmit={form((f, el) => { void saveMe({ password: { current: f.current ?? "", next: f.next } }, "Password changed. Other devices are signed out.").then((ok) => { if (ok) el.reset(); }); })}>
          {me.hasPassword && <Field label="Current password"><Input type="password" name="current" autoComplete="current-password" required /></Field>}<Field label="New password" hint="At least 8 characters"><Input type="password" name="next" autoComplete="new-password" minLength={8} required /></Field><div><Button type="submit" variant="outline">Change password</Button></div></form>
          <Button variant="danger" onClick={() => setDeleting(true)}>Delete account</Button></Section>
      </div>
      <Modal open={deleting} onOpenChange={setDeleting} title="Delete your account?" footer={<Button type="submit" form="delete-account" variant="danger">Delete account</Button>}>
        <form id="delete-account" className="space-y-4" onSubmit={form((f) => { void act(() => request("/api/me", "DELETE", { confirm: f.confirm })).then((r) => { if (r) window.location.href = "/login"; }); })}><p>Your tasks, sprints, history and saved keys are deleted for good. Groups you own pass to another member.</p><Field label={`Type ${me.email} to confirm`}><Input name="confirm" required autoComplete="off" /></Field></form>
      </Modal>
    </div>
  );
}
