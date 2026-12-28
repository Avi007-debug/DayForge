"use client";
import { useState } from "react";
import { act, request, useMe } from "@/lib/client";
import { Button, Checkbox, Field, Input } from "../ui";
export function PhoneSettings() {
  const me = useMe();
  const [phone, setPhone] = useState(""); const [consent, setConsent] = useState(false); const [code, setCode] = useState(""); const [sent, setSent] = useState(false); const [busy, setBusy] = useState(false);
  if (!me.phoneAvailable) return <p className="text-muted">Phone-call alarms need a Twilio account, which this server doesn&apos;t have set up. The README explains how to add one.</p>;
  if (me.phoneVerified) return <div className="flex flex-wrap items-center justify-between gap-3"><p>Alarms you choose can call <span className="font-medium">{me.phone}</span>.</p><Button variant="danger" size="sm" onClick={() => act(() => request("/api/me/phone", "DELETE"), "Phone number removed")}>Stop calls and remove number</Button></div>;
  const run = async (fn: () => Promise<unknown>, msg: string) => { setBusy(true); const ok = await act(async () => { await fn(); return true; }, msg); setBusy(false); return ok; };
  return sent ? <form className="flex items-end gap-2" onSubmit={async (e) => { e.preventDefault(); await run(() => request("/api/me/phone", "PUT", { code }), "Number verified"); }}><Field label="Code from the call"><Input inputMode="numeric" autoComplete="one-time-code" required value={code} onChange={(e) => setCode(e.target.value)} /></Field><Button type="submit" busy={busy}>Verify</Button><Button variant="ghost" onClick={() => setSent(false)}>Change number</Button></form>
    : <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); if (await run(() => request("/api/me/phone", "POST", { phone, consent }), "Calling you with a code")) setSent(true); }}><Field label="Phone number" hint="With country code. We call once to verify it."><Input type="tel" required placeholder="+919876543210" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
      <label className="flex items-start gap-3"><Checkbox checked={consent} onCheckedChange={(v) => setConsent(!!v)} /><span>I agree to receive automated calls from DayForge at this number for alarms I set. I can stop them here at any time.</span></label><Button type="submit" variant="outline" disabled={!consent} busy={busy}>Call me with a code</Button></form>;
}
