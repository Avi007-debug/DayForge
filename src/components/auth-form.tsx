"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { request } from "@/lib/client";
import { forgetData } from "@/lib/offline";
import { Button, Field, Input } from "./ui";

/** Only same-site paths, so a crafted link can't send people elsewhere after signing in. */
export const safeNext = (n: string | null) => (n && /^\/(?![/\\])/.test(n) ? n : "/");
export function AuthForm({ mode, canReset }: { mode: "login" | "signup"; canReset?: boolean }) {
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const signup = mode === "signup";
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // The next person to sign in may be someone else. Unsent changes stay: only their owner's account accepts them.
  useEffect(() => forgetData(), []);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError("");
    try {
      await request(`/api/auth/${mode}`, "POST", { ...Object.fromEntries(new FormData(e.currentTarget)), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone });
      if (next !== "/") sessionStorage.next = next;
      window.location.href = next;
    } catch (x) { setError((x as Error).message); setBusy(false); }
  }
  const other = `${signup ? "/login" : "/signup"}${next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}`;
  return (
    <>
      <h1 className="mb-5">{signup ? "Create your account" : "Sign in"}</h1>
      <form onSubmit={submit} className="space-y-4">
        {signup && <Field label="Name"><Input name="name" autoComplete="name" required maxLength={60} /></Field>}
        <Field label="Email"><Input type="email" name="email" autoComplete="email" required /></Field>
        <Field label="Password" hint={signup ? "At least 8 characters" : undefined}><Input type="password" name="password" autoComplete={signup ? "new-password" : "current-password"} minLength={signup ? 8 : undefined} required /></Field>
        {error && <p role="alert" className="font-medium text-danger">{error}</p>}
        <Button type="submit" className="w-full" busy={busy}>{signup ? "Create account" : "Sign in"}</Button>
      </form>
      {canReset && <p className="mt-4"><Link href="/forgot" className="font-semibold text-strong">Forgot your password?</Link></p>}
      <p className="mt-6 text-muted">{signup ? "Already have an account?" : "New here?"} <Link href={other} className="font-semibold text-strong">{signup ? "Sign in" : "Create an account"}</Link></p>
    </>
  );
}
