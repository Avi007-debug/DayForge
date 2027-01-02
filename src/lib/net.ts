"use client";
export class ApiError extends Error { constructor(message: string, public status: number, public field?: string) { super(message); } }

// Whether the server can be reached, judged by requests themselves: a phone can have Wi-Fi and still no connection.
let offline = false;
const listeners = new Set<() => void>();
export const isOffline = () => offline;
export const onConnection = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export function setOffline(v: boolean) { if (offline !== v) { offline = v; listeners.forEach((f) => f()); } }

const PATIENCE = 20_000;
/** One request to our own server. A status of 0 means it never arrived, or no answer came back. */
export async function send<T = unknown>(url: string, method = "GET", body?: unknown, headers: Record<string, string> = {}, patience?: number): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { method, headers: { ...headers, ...(body !== undefined ? { "content-type": "application/json" } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined, signal: patience ? AbortSignal.timeout(patience) : undefined });
  } catch { setOffline(true); throw new ApiError("You're offline, or the server can't be reached.", 0); }
  const data = await res.json().catch(() => null);
  // Cut off on the way, or not from our server: as good as no answer.
  if (res.ok && !data) { setOffline(true); throw new ApiError("You're offline, or the server can't be reached.", 0); }
  setOffline(false);
  if (res.status === 401 && !url.startsWith("/api/auth")) window.location.href = `/login?next=${encodeURIComponent(location.pathname + location.search)}`;
  if (!res.ok) throw new ApiError(data?.error ?? "Something went wrong. Try again.", res.status, data?.field);
  return data as T;
}
export const sendChange = <T,>(url: string, method: string, body: unknown, headers?: Record<string, string>) => send<T>(url, method, body, headers, PATIENCE);
