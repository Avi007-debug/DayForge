"use client";
import { useState } from "react";
import { request } from "@/lib/client";
import { Logo } from "./logo";
import { Button, Field, Input, WeekdayPicker } from "./ui";
import { LengthPicker } from "./sprint/planner";

export function Onboarding({ name }: { name: string }) {
  const [step, setStep] = useState(0);
  const [f, setF] = useState({ targetCtc: "", careerGoal: "", sprintDays: 14, hours: "3", offWeekdays: [] as number[] });
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  async function finish() {
    setBusy(true); setError("");
    try {
      await request("/api/me", "PATCH", { targetCtc: f.targetCtc.trim() || null, careerGoal: f.careerGoal || null, sprintDays: f.sprintDays, dailyLimitMinutes: Math.round(Number(f.hours) * 60), offWeekdays: f.offWeekdays, onboarded: true });
      const next = sessionStorage.next; sessionStorage.removeItem("next");
      window.location.href = next || "/sprint";
    } catch (e) { setError((e as Error).message); setBusy(false); }
  }
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-10">
      <Logo className="h-11" />
      <form className="mt-9" onSubmit={(e) => { e.preventDefault(); if (step === 0) setStep(1); else void finish(); }}>
        {step === 0 ? <>
          <h1>Welcome, {name}. What is your target compensation package (CTC)?</h1><p className="mt-2 mb-5 text-muted">Your daily messages are built around it. You can change it at any time.</p>
          <Input autoFocus aria-label="Target package" maxLength={40} className="h-14 text-2xl font-bold" placeholder="₹20 LPA" value={f.targetCtc} onChange={(e) => setF({ ...f, targetCtc: e.target.value })} />
          <div className="mt-3 flex flex-wrap gap-2">{["₹20 LPA", "₹30 LPA", "₹50 LPA"].map((v) => <Button key={v} variant="outline" size="sm" onClick={() => setF({ ...f, targetCtc: v })}>{v}</Button>)}</div>
          <Field label="Career goal (optional)" className="mt-6"><Input maxLength={160} placeholder="Backend engineer at a product company" value={f.careerGoal} onChange={(e) => setF({ ...f, careerGoal: e.target.value })} /></Field>
          <div className="mt-7 flex justify-between"><Button variant="ghost" onClick={() => { setF({ ...f, targetCtc: "" }); setStep(1); }}>Skip</Button><Button type="submit" disabled={!f.targetCtc.trim()}>Continue</Button></div>
        </> : <>
          <h1>How do you like to work?</h1><p className="mt-2 mb-6 text-muted">New sprints start from these settings.</p>
          <div className="space-y-5"><div><p className="mb-1.5 text-sm font-medium">Sprint length</p><LengthPicker value={f.sprintDays} onChange={(sprintDays) => setF({ ...f, sprintDays })} /></div>
            <Field label="Hours you can study or work each day"><Input type="number" min={0.5} max={16} step={0.5} required value={f.hours} onChange={(e) => setF({ ...f, hours: e.target.value })} /></Field>
            <div><p className="mb-1.5 text-sm font-medium">Days off</p><WeekdayPicker label="Days off" value={f.offWeekdays} onChange={(offWeekdays) => setF({ ...f, offWeekdays })} /></div></div>
          {error && <p role="alert" className="mt-4 font-medium text-danger">{error}</p>}
          <div className="mt-7 flex justify-between"><Button variant="ghost" onClick={() => setStep(0)}>Back</Button><Button type="submit" busy={busy}>Finish setup</Button></div>
        </>}
      </form>
    </main>
  );
}
