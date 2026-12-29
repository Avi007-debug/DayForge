"use client";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { request } from "@/lib/client";
import { forgetData } from "@/lib/offline";
import { Button, Field, Input } from "./ui";

const link = "font-semibold text-strong";
export function ForgotForm() {
  const [sent, setSent] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError("");
    const email = String(new FormData(e.currentTarget).get("email"));
    try { await request("/api/auth/forgot", "POST", { email }); setSent(email); } catch (x) { setError((x as Error).message); }
    setBusy(false);
  }
  if (sent) return <><h1 className="mb-3">Check your email</h1><p role="status">If <span className="font-medium break-all">{sent}</span> has an account, a link to choose a new password is on its way. It works for 30 minutes.</p><p className="mt-3 text-muted">Nothing there? Look in spam, or <button className={link} onClick={() => setSent("")}>try again</button>.</p><p className="mt-6"><Link href="/login" className={link}>Back to sign in</Link></p></>;
  return (
    <>
      <h1 className="mb-2">Forgot your password?</h1><p className="mb-5 text-muted">Enter your email and we&apos;ll send you a link to choose a new one.</p>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Email"><Input type="email" name="email" autoComplete="email" required /></Field>
        {error && <p role="alert" className="font-medium text-danger">{error}</p>}
        <Button type="submit" className="w-full" busy={busy}>Send the link</Button>
      </form>
      <p className="mt-6"><Link href="/login" className={link}>Back to sign in</Link></p>
    </>
  );
}

export function ResetForm() {
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { forgetData(); setToken(location.hash.slice(1)); }, []);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError("");
    try { await request("/api/auth/reset", "POST", { token, password: new FormData(e.currentTarget).get("password") }); location.replace("/"); } catch (x) { setError((x as Error).message); setBusy(false); }
  }
  return (
    <>
      <h1 className="mb-2">Choose a new password</h1>
      {token === "" ? <p role="alert">This link is incomplete. Open it from the email again, or <Link href="/forgot" className={link}>ask for a new one</Link>.</p> : <>
        <p className="mb-5 text-muted">Your other devices are signed out when you save it.</p>
        <form onSubmit={submit} className="space-y-4">
          <Field label="New password" hint="At least 8 characters"><Input type="password" name="password" autoComplete="new-password" minLength={8} required /></Field>
          {error && <p role="alert" className="font-medium text-danger">{error} <Link href="/forgot" className="underline">Get a new link</Link></p>}
          <Button type="submit" className="w-full" busy={busy}>Save and sign in</Button>
        </form></>}
    </>
  );
}
