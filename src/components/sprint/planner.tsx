"use client";
import { Sparkles } from "lucide-react";
import { useState } from "react";
import type { SprintList } from "@/app/api/sprints/route";
import { refresh, request, useMe } from "@/lib/client";
import { zoned } from "@/lib/dates";
import { DateInput } from "@/components/ui/date-input";
import { Button, Field, Input, Modal, Notes, Segmented, SwitchRow, Textarea, WeekdayPicker } from "../ui";
import type { SprintPlan } from "@/server/planner/types";
import { toast } from "sonner";
import { PlanView } from "./plan-view";

export type Active = NonNullable<SprintList["active"]>;
interface Preview { draftId: string; plan: SprintPlan; note: string | null }
const EXAMPLE = "CSES 1-15 questions\nSystem Design 31-40\n2 VC";
const PRESETS = ["7", "14", "21", "30"];

/** Everything about previewing and applying, shared by new sprints and updates. */
function usePreview(url: string, onApplied: () => void) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState<"" | "plan" | "apply">("");
  const [error, setError] = useState("");
  const run = async (body: object) => {
    setBusy("plan"); setError("");
    try { setPreview(await request<Preview>(url, "POST", body)); } catch (e) { setError((e as Error).message); }
    setBusy("");
  };
  const apply = async (done: string) => {
    setBusy("apply"); setError("");
    try { await request("/api/sprints/apply", "POST", { draftId: preview!.draftId }); await refresh(); toast.success(done); setPreview(null); onApplied(); } catch (e) { setError((e as Error).message); }
    setBusy("");
  };
  return { preview, setPreview, busy, error, setError, run, apply };
}

export function LengthPicker({ value, onChange }: { value: number; onChange: (d: number) => void }) {
  const [custom, setCustom] = useState(!PRESETS.includes(String(value)));
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Segmented label="Sprint length" value={custom ? "custom" : String(value)} onChange={(v) => { setCustom(v === "custom"); if (v !== "custom") onChange(Number(v)); }} options={[...PRESETS.map((d) => ({ value: d, label: d })), { value: "custom", label: "Custom" }]} />
      {custom && <Input type="number" min={1} max={180} inputMode="numeric" aria-label="Sprint length in days" className="w-20" value={value || ""} onChange={(e) => onChange(Math.min(180, Number(e.target.value)))} />}
      <span className="text-sm text-muted">days</span>
    </div>
  );
}

const PlanFooter = ({ plan, note }: { plan: SprintPlan; note: string | null }) => <><p className="text-[13px] text-muted">Read by {plan.source === "Built-in planner" ? "the built-in planner" : plan.source}. Amounts are divided by DayForge, so nothing is skipped or repeated.</p>{note && <p className="text-[13px] text-muted">Skipped: {note}.</p>}</>;

export function NewSprint({ spillover, onDone }: { spillover: boolean; onDone: () => void }) {
  const me = useMe();
  const today = zoned(me.timezone).date;
  const [prompt, setPrompt] = useState("");
  // Settings are sent only once touched, so "in 3 weeks" in the prompt can still win.
  const [s, setS] = useState<{ days?: number; blocks?: number; dailyLimitMinutes?: number; offWeekdays?: number[]; startDate?: string; includeSpillover: boolean }>({ includeSpillover: true });
  const p = usePreview("/api/sprints/preview", onDone);
  const plan = p.preview?.plan;
  const change = (patch: Partial<typeof s>) => {
    const next = { ...s, ...patch };
    setS(next);
    if (p.preview && Object.values(patch).every((v) => v !== 0)) void p.run({ ...next, draftId: p.preview.draftId });
  };
  return (
    <div className="grid gap-8 lg:grid-cols-[22rem_minmax(0,1fr)]">
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void p.run({ ...s, prompt }); }}>
        <div>
          <Field label="What do you want to get done?" hint="Ranges, counts, revision topics, deadlines and “after” all work. So do “no weekends” and “max 2 hours a day”."><Textarea required rows={6} maxLength={4000} value={prompt} placeholder={EXAMPLE} onChange={(e) => setPrompt(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit(); }} /></Field>
          {!prompt && <Button size="sm" variant="ghost" className="mt-1 -ml-3 text-strong" onClick={() => setPrompt(EXAMPLE)}>Use this example</Button>}
        </div>
        <div><p className="mb-1.5 text-sm font-medium">Length</p><LengthPicker key={plan?.days} value={s.days ?? plan?.days ?? me.sprintDays} onChange={(days) => change({ days, blocks: undefined })} /></div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Starts"><DateInput value={s.startDate ?? plan?.startDate ?? today} onChange={(v) => v && change({ startDate: v })} /></Field>
          <Field label="Subtasks"><Input type="number" min={1} max={60} inputMode="numeric" placeholder="Automatic" value={s.blocks ?? plan?.blockCount ?? ""} onChange={(e) => change({ blocks: Number(e.target.value) || undefined })} /></Field>
        </div>
        <Field label="Daily limit (hours)"><Input type="number" min={0.5} max={24} step={0.5} value={(s.dailyLimitMinutes ?? plan?.constraints.dailyLimitMinutes ?? me.dailyLimitMinutes) / 60 || ""} onChange={(e) => { const m = Math.round(Number(e.target.value) * 60); if (m >= 15 && m <= 1440) change({ dailyLimitMinutes: m }); }} /></Field>
        <div><p className="mb-1.5 text-sm font-medium">Days off</p><WeekdayPicker label="Days off" value={s.offWeekdays ?? plan?.constraints.offWeekdays ?? me.offWeekdays} onChange={(offWeekdays) => change({ offWeekdays })} /></div>
        {spillover && <SwitchRow label="Bring unfinished work along" hint="Listed separately as spillover. Otherwise it stays on its original dates." checked={s.includeSpillover} onCheckedChange={(includeSpillover) => change({ includeSpillover })} />}
        {p.error && <p role="alert" className="font-medium text-danger">{p.error}</p>}
        <Button type="submit" className="w-full" busy={p.busy === "plan"} variant={plan ? "outline" : "primary"}>{p.busy !== "plan" && <Sparkles />} {plan ? "Plan again" : "Create plan"}</Button>
      </form>
      <div className="min-w-0" aria-live="polite">
        {plan ? <div className="space-y-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl">{plan.name}</h2><p className="text-muted">Check the plan, adjust the settings if needed, then start.</p></div><Button busy={p.busy === "apply"} disabled={p.busy === "plan"} onClick={() => p.apply("Sprint started")}>Start sprint</Button></div><Notes items={plan.warnings} /><Notes tone="info" items={plan.notes ?? []} /><PlanView {...plan} today={today} /><PlanFooter plan={plan} note={p.preview!.note} /></div>
          : <div className="grid h-full min-h-48 place-items-center rounded-xl border border-dashed p-8 text-center"><p className="max-w-sm text-muted">Your plan appears here for you to check. Nothing is added to your calendar until you start the sprint.</p></div>}
      </div>
    </div>
  );
}

export function AddDetails({ sprint }: { sprint: Active }) {
  const me = useMe();
  const [prompt, setPrompt] = useState("");
  const p = usePreview(`/api/sprints/${sprint.id}/preview`, () => setPrompt(""));
  const plan = p.preview?.plan;
  const [rebalancing, setRebalancing] = useState(false);
  return (
    <section aria-labelledby="add-h" className="rounded-xl border bg-surface p-4">
      <h2 id="add-h">Add details with AI</h2>
      <form className="mt-2 flex gap-2 max-sm:flex-col" onSubmit={(e) => { e.preventDefault(); setRebalancing(false); if (prompt.trim()) void p.run({ prompt }); }}>
        <Textarea aria-label="What should change in this sprint?" rows={1} maxLength={4000} className="min-h-17 flex-1 sm:min-h-10" value={prompt} placeholder="Add 32 binary search questions and 2 VC also" onChange={(e) => setPrompt(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
        <Button type="submit" busy={p.busy === "plan" && !rebalancing}>{!(p.busy === "plan" && !rebalancing) && <Sparkles />} Preview changes</Button>
      </form>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm text-muted"><span>Finished, hand-added and edited tasks stay as they are. Spreading moves missed work to the days left.</span><Button size="sm" variant="ghost" busy={p.busy === "plan" && rebalancing} onClick={() => { setRebalancing(true); void p.run({ prompt: "" }); }}>Spread work evenly</Button></div>
      {p.error && !plan && <p role="alert" className="mt-2 font-medium text-danger">{p.error}</p>}
      <Modal wide open={!!plan} onOpenChange={(o) => { if (!o) { p.setPreview(null); p.setError(""); } }} title={rebalancing ? "Work spread evenly" : "Preview changes"} description="Your sprint stays as it is until you apply this."
        footer={<><Button variant="ghost" onClick={() => p.setPreview(null)}>Cancel</Button><Button busy={p.busy === "apply"} onClick={() => p.apply("Sprint updated")}>Apply changes</Button></>}>
        {plan && <div className="space-y-5">{p.error && <p role="alert" className="font-medium text-danger">{p.error}</p>}<Notes tone="info" items={[...plan.changes, ...(plan.notes ?? [])]} /><Notes items={plan.warnings} /><PlanView {...plan} today={zoned(me.timezone).date} /><PlanFooter plan={plan} note={p.preview!.note} /></div>}
      </Modal>
    </section>
  );
}
