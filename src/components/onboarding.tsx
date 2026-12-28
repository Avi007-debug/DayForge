"use client";
import { useState } from "react";
import type { Health } from "@/app/api/ai/health/[provider]/route";
import { request } from "@/lib/client";
import { KEY_URL, PROVIDER_LABEL } from "@/lib/types";
import { Logo } from "./logo";
import { Button, Field, Input, WeekdayPicker } from "./ui";
import { LengthPicker } from "./sprint/planner";

const KEYED = ["groq", "gemini"] as const;

export function Onboarding({ name }: { name: string }) {
  const [step, setStep] = useState(0);
  const [f, setF] = useState({ targetCtc: "", careerGoal: "", sprintDays: 14, hours: "3", offWeekdays: [] as number[] });
  const [keys, setKeys] = useState({ groq: "", gemini: "" });
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  async function finish(withKeys: boolean) {
    setBusy(true); setError("");
    try {
      for (const provider of withKeys ? KEYED : []) {
        const value = keys[provider].trim();
        if (!value) continue;
        await request("/api/ai", "PATCH", { key: { provider, value } });
        const health = await request<Health>(`/api/ai/health/${provider}`);
        // A busy provider is fine; a wrong key isn't worth keeping.
        if (health.error === "The API key was rejected") {
          await request("/api/ai", "PATCH", { key: { provider, value: null } });
          throw new Error(`${PROVIDER_LABEL[provider]} didn't accept that key. Check it, or clear the box and add it later in Settings.`);
        }
      }
      await request("/api/me", "PATCH", { targetCtc: f.targetCtc.trim() || null, careerGoal: f.careerGoal || null, sprintDays: f.sprintDays, dailyLimitMinutes: Math.round(Number(f.hours) * 60), offWeekdays: f.offWeekdays, onboarded: true });
      const next = sessionStorage.next; sessionStorage.removeItem("next");
      window.location.href = next || "/sprint";
    } catch (e) { setError((e as Error).message); setBusy(false); }
  }
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-10">
      <Logo className="h-11" />
      <form className="mt-9" onSubmit={(e) => { e.preventDefault(); if (step < 2) setStep(step + 1); else void finish(true); }}>
        {step === 0 ? <>
          <h1>Welcome, {name}. What is your target compensation package (CTC)?</h1><p className="mt-2 mb-5 text-muted">Your daily messages are built around it. You can change it at any time.</p>
          <Input autoFocus aria-label="Target package" maxLength={40} className="h-14 text-2xl font-bold" placeholder="₹20 LPA" value={f.targetCtc} onChange={(e) => setF({ ...f, targetCtc: e.target.value })} />
          <div className="mt-3 flex flex-wrap gap-2">{["₹20 LPA", "₹30 LPA", "₹50 LPA"].map((v) => <Button key={v} variant="outline" size="sm" onClick={() => setF({ ...f, targetCtc: v })}>{v}</Button>)}</div>
          <Field label="Career goal (optional)" className="mt-6"><Input maxLength={160} placeholder="Backend engineer at a product company" value={f.careerGoal} onChange={(e) => setF({ ...f, careerGoal: e.target.value })} /></Field>
          <div className="mt-7 flex justify-between"><Button variant="ghost" onClick={() => { setF({ ...f, targetCtc: "" }); setStep(1); }}>Skip</Button><Button type="submit" disabled={!f.targetCtc.trim()}>Continue</Button></div>
        </> : step === 1 ? <>
          <h1>How do you like to work?</h1><p className="mt-2 mb-6 text-muted">New sprints start from these settings.</p>
          <div className="space-y-5"><div><p className="mb-1.5 text-sm font-medium">Sprint length</p><LengthPicker value={f.sprintDays} onChange={(sprintDays) => setF({ ...f, sprintDays })} /></div>
            <Field label="Hours you can study or work each day"><Input type="number" min={0.5} max={16} step={0.5} required value={f.hours} onChange={(e) => setF({ ...f, hours: e.target.value })} /></Field>
            <div><p className="mb-1.5 text-sm font-medium">Days off</p><WeekdayPicker label="Days off" value={f.offWeekdays} onChange={(offWeekdays) => setF({ ...f, offWeekdays })} /></div></div>
          <div className="mt-7 flex justify-between"><Button variant="ghost" onClick={() => setStep(0)}>Back</Button><Button type="submit">Continue</Button></div>
        </> : <>
          <h1>Add your own AI key (optional)</h1><p className="mt-2 mb-6 text-muted">AI planning already works with DayForge&apos;s shared key, which has a limit that everyone uses together. With your own free key, you get your own limit. One is enough.</p>
          <div className="space-y-5">{KEYED.map((id) => <div key={id}><Field label={`${PROVIDER_LABEL[id]} API key`}><Input type="password" autoComplete="off" maxLength={400} placeholder="Paste your API key" value={keys[id]} onChange={(e) => setKeys({ ...keys, [id]: e.target.value })} /></Field><a className="mt-1.5 inline-block text-sm font-medium text-strong underline" href={KEY_URL[id]} target="_blank" rel="noreferrer">Get a {PROVIDER_LABEL[id]} key</a></div>)}</div>
          <p className="mt-5 text-sm text-muted">Keys are stored encrypted. You can add or change them later in Settings, under AI.</p>
          {error && <p role="alert" className="mt-4 font-medium text-danger">{error}</p>}
          <div className="mt-7 flex justify-between"><Button variant="ghost" disabled={busy} onClick={() => { setError(""); setStep(1); }}>Back</Button>{keys.groq.trim() || keys.gemini.trim() ? <Button type="submit" busy={busy}>Finish setup</Button> : <Button busy={busy} onClick={() => void finish(false)}>Use the shared key</Button>}</div>
        </>}
      </form>
    </main>
  );
}
