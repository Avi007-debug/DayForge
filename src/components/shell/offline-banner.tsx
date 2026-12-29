"use client";
import { CloudOff, CloudUpload } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";
import { refresh } from "@/lib/client";
import { isOffline, onConnection, send } from "@/lib/net";
import { flush, onQueue, waiting } from "@/lib/offline";
import { plural } from "@/lib/utils";

const RETRY = 10_000;
export const useOffline = () => useSyncExternalStore(onConnection, isOffline, () => false);

/** Says when the connection is gone, and sends what is waiting once it's back. */
export function OfflineBanner() {
  const offline = useOffline();
  const n = useSyncExternalStore(onQueue, waiting, () => 0);
  const unsettled = offline || n > 0;
  useEffect(() => {
    const retry = async () => { try { if (waiting()) await flush(); if (isOffline()) await send("/api/focus"); } catch { return; } if (!isOffline()) void refresh(); };
    if (!unsettled) return;
    const timer = setInterval(() => void retry(), RETRY);
    const now = () => void retry();
    window.addEventListener("online", now);
    if (!offline) now();
    return () => { clearInterval(timer); window.removeEventListener("online", now); };
  }, [unsettled, offline]);
  if (!unsettled) return null;
  const Icon = offline ? CloudOff : CloudUpload;
  return (
    <div role="status" className="border-t bg-warn-bg text-warn">
      <p className="mx-auto flex max-w-6xl items-center gap-2.5 px-4 py-2 text-sm font-medium md:px-8"><Icon className="size-4 shrink-0" />{offline ? <span>You&apos;re offline. {n ? `${plural(n, "change")} will be saved when you reconnect.` : "You can still add, edit, time and finish tasks."}</span> : <span>Saving {plural(n, "change")}…</span>}</p>
    </div>
  );
}
