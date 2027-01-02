"use client";
import { AlarmClock } from "lucide-react";
import { Dialog } from "radix-ui";
import { useEffect, useState } from "react";
import { act, refresh, request, useApi } from "@/lib/client";
import { formatTime } from "@/lib/dates";
import { PAUSE_MUSIC } from "@/lib/music";
import { native } from "@/lib/native";
import { audioBlocked, play, unlockAudio } from "@/lib/sounds";
import { Button } from "../ui";

export interface Alarm { id: string; label: string; kind: "alarm" | "reminder"; time: string; repeat: number[]; sound: string; volume: number; snoozeMinutes: number; phoneCall: boolean; enabled: boolean; nextFireAt: string | null; ringingSince: string | null }

/** Rings due alarms full-screen while the app is open. The server handles them when it's closed. */
export function AlarmRinger() {
  // In the Android app the phone rings instead.
  return native() ? null : <Ringer />;
}
function Ringer() {
  const { data } = useApi<{ alarms: Alarm[] }>("/api/alarms", { refreshInterval: 15_000, refreshWhenHidden: true });
  const [blocked, setBlocked] = useState(false);
  const ringing = data?.alarms.find((a) => a.ringingSince && Date.now() - Date.parse(a.ringingSince) < 10 * 60_000);

  useEffect(() => {
    window.addEventListener("pointerdown", unlockAudio, { once: true });
    window.addEventListener("keydown", unlockAudio, { once: true });
    return () => { window.removeEventListener("pointerdown", unlockAudio); window.removeEventListener("keydown", unlockAudio); };
  }, []);

  // Fire on the second instead of waiting for the next poll.
  useEffect(() => {
    const soon = (data?.alarms ?? []).filter((a) => a.enabled && a.nextFireAt).map((a) => ({ a, wait: Date.parse(a.nextFireAt!) - Date.now() })).filter((x) => x.wait < 60_000);
    const timers = soon.map(({ a, wait }) => setTimeout(() => void request(`/api/alarms/${a.id}/action`, "POST", { action: "fire" }).then(refresh).catch(() => {}), Math.max(0, wait) + 50));
    return () => timers.forEach(clearTimeout);
  }, [data]);

  const id = ringing?.id;
  useEffect(() => {
    if (!ringing) return;
    window.dispatchEvent(new Event(PAUSE_MUSIC));
    const stop = play(ringing.sound, ringing.volume);
    const check = setTimeout(() => setBlocked(audioBlocked()), 300);
    const buzz = setInterval(() => navigator.vibrate?.([400, 200, 400]), 1500);
    const title = document.title;
    document.title = `⏰ ${ringing.label}`;
    return () => { stop(); clearTimeout(check); clearInterval(buzz); navigator.vibrate?.(0); document.title = title; };
    // Restart only for a different alarm, not on each poll.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (!ringing) return null;
  const send = (action: "snooze" | "dismiss") => act(() => request(`/api/alarms/${ringing.id}/action`, "POST", { action }), action === "snooze" ? `Snoozed for ${ringing.snoozeMinutes} min` : undefined);
  return (
    <Dialog.Root open>
      <Dialog.Portal>
        <Dialog.Content aria-describedby={undefined} role="alertdialog" onEscapeKeyDown={(e) => e.preventDefault()} className="fixed inset-0 z-[60] flex flex-col items-center justify-between bg-bg px-6 pt-[18dvh] pb-[max(2.5rem,env(safe-area-inset-bottom))] text-center outline-none">
          <div>
            <div className="relative mx-auto mb-8 grid size-24 place-items-center"><span className="absolute inset-0 rounded-full bg-primary animate-[ring-out_1.6s_ease-out_infinite]" /><span className="relative grid size-24 place-items-center rounded-full bg-strong text-on-strong"><AlarmClock className="size-11" /></span></div>
            <p className="tnum text-6xl font-bold tracking-tight">{formatTime(ringing.time)}</p>
            <Dialog.Title className="mt-3 text-2xl font-semibold">{ringing.label}</Dialog.Title>
            {blocked && <Button variant="outline" className="mt-6" onClick={() => { unlockAudio(); setBlocked(false); }}>Turn on sound</Button>}
          </div>
          <div className="grid w-full max-w-sm gap-3"><Button className="h-14 text-lg" onClick={() => send("dismiss")}>Dismiss</Button><Button variant="outline" className="h-14 text-lg" onClick={() => send("snooze")}>Snooze {ringing.snoozeMinutes} min</Button></div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
