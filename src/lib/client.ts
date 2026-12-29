"use client";
import { toast } from "sonner";
import useSWR, { mutate, type SWRConfiguration } from "swr";
import type { Me } from "@/app/api/me/route";
import { native } from "./native";
import { ApiError, send, sendChange } from "./net";
import { flush, forgetAll, postpone, remember, saveAhead, savedDays, savedTask, waiting } from "./offline";
import { asChange, daysOf, type Json } from "./offline-changes";

export { ApiError };

/** Reads always need the server. Task and timer changes are saved for later when it can't be reached. */
export async function request<T = unknown>(url: string, method = "GET", body?: unknown): Promise<T> {
  if (method === "GET") return send<T>(url);
  const change = asChange(url, method, body as Json | undefined, undefined, crypto.randomUUID?.());
  if (!change) {
    const data = await send<T>(url, method, body);
    // The Android app keeps its own copy of alarms and reminders.
    if (url === "/api/auth/logout" || (url === "/api/me" && method === "DELETE")) { forgetAll(); native()?.signedOut(); } else { native()?.sync(); saveAhead(); }
    return data;
  }
  // Earlier changes go first.
  if (waiting()) await flush();
  if (waiting()) return postpone(change) as Promise<T>;
  try {
    const data = await sendChange<T>(change.url, change.method, change.body);
    native()?.sync(); saveAhead();
    return data;
  } catch (e) {
    if ((e as ApiError).status === 0) return postpone(change) as Promise<T>;
    throw e;
  }
}

async function load<T>(url: string): Promise<T> {
  if (waiting()) await flush();
  try {
    const data = await send<T>(url);
    // An answer that doesn't know about waiting changes would undo them on screen.
    if (waiting()) throw new ApiError("Your changes are still being saved.", 0);
    remember(url, data);
    return data;
  } catch (e) {
    const id = /^\/api\/tasks\/([0-9a-f-]{36})$/.exec(url)?.[1];
    const task = id && (e as ApiError).status === 0 ? savedTask(id) : null;
    if (task) return task as T;
    const days = (e as ApiError).status === 0 && daysOf(url);
    const known = days && savedDays(days.from, days.to);
    if (known) return known as T;
    throw e;
  }
}
export const useApi = <T,>(url: string | null, opts?: SWRConfiguration<T>) => useSWR<T, ApiError>(url, (u: string) => load<T>(u), { keepPreviousData: true, ...opts });
export const useMe = () => useApi<Me>("/api/me").data!;
/** Refetches everything on screen. Data is small, and this keeps every view in agreement. */
export const refresh = () => mutate((k) => typeof k === "string" && k !== "/api/quote");

/** Runs a change, shows its result, and refreshes. Returns undefined on failure. */
export async function act<T>(run: () => Promise<T>, success?: string): Promise<T | undefined> {
  try { const r = await run(); if (success) toast.success(success); await refresh(); return r; }
  catch (e) { toast.error((e as Error).message); void refresh(); return undefined; }
}
export const saveMe = async (patch: Record<string, unknown>, success: string | undefined = "Saved") => {
  try { const me = await request<Me>("/api/me", "PATCH", patch); remember("/api/me", me); await mutate("/api/me", me, false); if (success) toast.success(success); return true; }
  catch (e) { toast.error((e as Error).message); return false; }
};
