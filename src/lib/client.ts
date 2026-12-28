"use client";
import { toast } from "sonner";
import useSWR, { mutate, type SWRConfiguration } from "swr";
import type { Me } from "@/app/api/me/route";
import { native } from "./native";

export class ApiError extends Error { constructor(message: string, public status: number, public field?: string) { super(message); } }

export async function request<T = unknown>(url: string, method = "GET", body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { method, headers: body !== undefined ? { "content-type": "application/json" } : undefined, body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch { throw new ApiError("You're offline, or the server can't be reached.", 0); }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !url.startsWith("/api/auth")) { window.location.href = `/login?next=${encodeURIComponent(location.pathname + location.search)}`; }
  if (!res.ok) throw new ApiError(data.error ?? "Something went wrong. Try again.", res.status, data.field);
  // The Android app keeps its own copy of alarms and reminders.
  if (method !== "GET") { if (url === "/api/auth/logout" || (url === "/api/me" && method === "DELETE")) native()?.signedOut(); else native()?.sync(); }
  return data as T;
}
export const useApi = <T,>(url: string | null, opts?: SWRConfiguration<T>) => useSWR<T, ApiError>(url, (u: string) => request<T>(u), { keepPreviousData: true, ...opts });
export const useMe = () => useApi<Me>("/api/me").data!;
/** Refetches everything on screen. Data is small, and this keeps every view in agreement. */
export const refresh = () => mutate((k) => typeof k === "string" && k !== "/api/quote");

/** Runs a change, shows its result, and refreshes. Returns undefined on failure. */
export async function act<T>(run: () => Promise<T>, success?: string): Promise<T | undefined> {
  try { const r = await run(); if (success) toast.success(success); await refresh(); return r; }
  catch (e) { toast.error((e as Error).message); void refresh(); return undefined; }
}
export const saveMe = async (patch: Record<string, unknown>, success: string | undefined = "Saved") => {
  try { const me = await request<Me>("/api/me", "PATCH", patch); await mutate("/api/me", me, false); if (success) toast.success(success); return true; }
  catch (e) { toast.error((e as Error).message); return false; }
};
