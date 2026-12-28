"use client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { request, useMe } from "@/lib/client";
import { native } from "@/lib/native";
import { disablePush, enablePush, isInstalled, isIos, pushState } from "@/lib/push";
import { Button, SwitchRow } from "../ui";
import { NativeAlarms } from "./native-alarms";

export function PushToggle() { return native() ? <NativeAlarms /> : <WebPush />; }
function WebPush() {
  const me = useMe();
  const [state, setState] = useState<Awaited<ReturnType<typeof pushState>> | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void pushState().then(setState); }, []);
  const change = async (on: boolean) => {
    setBusy(true);
    try { if (on) await enablePush(me.vapidPublicKey!); else await disablePush(); toast.success(on ? "Notifications on for this device" : "Notifications off for this device"); } catch (e) { toast.error((e as Error).message); }
    setState(await pushState()); setBusy(false);
  };
  const hint = !me.pushAvailable ? "The server has no push keys yet. Run npm run setup."
    : state === "unsupported" ? (isIos() && !isInstalled() ? "On iPhone and iPad, tap Share, then Add to Home Screen, and turn this on from the installed app." : "This browser doesn't support push notifications.")
    : state === "denied" ? "Blocked for this site. Allow notifications in your browser's site settings." : "Get reminders when DayForge is closed.";
  return <><SwitchRow label="Notifications on this device" hint={hint} checked={state === "on"} disabled={busy || !me.pushAvailable || !state || state === "unsupported" || state === "denied"} onCheckedChange={change} />
    {state === "on" && <Button size="sm" variant="outline" onClick={() => request("/api/push", "PUT").then(() => toast.success("Test sent"), (e) => toast.error(e.message))}>Send a test</Button>}</>;
}
