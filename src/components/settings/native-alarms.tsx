"use client";
import { useEffect, useState } from "react";
import { native, type NativeStatus } from "@/lib/native";
import { Button } from "../ui";

/** Shown inside the Android app, where the phone rings alarms itself and web push isn't used. */
export function NativeAlarms() {
  const [s, setS] = useState<NativeStatus | null>(null);
  useEffect(() => {
    const read = () => { try { setS(JSON.parse(native()!.status())); } catch { /* An older app without this method. */ } };
    read();
    const timer = setInterval(read, 2000);
    return () => clearInterval(timer);
  }, []);
  if (!s) return null;
  const missing = [!s.notifications && "notifications", !s.exact && "exact alarms", !s.fullScreen && "full-screen alerts", !s.battery && "running in the background"].filter(Boolean);
  return missing.length
    ? <div className="space-y-3"><p>Alarms may not ring properly until you allow {missing.join(", ")}.</p><Button size="sm" onClick={() => native()?.fix()}>Allow</Button></div>
    : <p>Alarms ring on this phone, even when DayForge is closed. <span className="text-muted">{s.scheduled ? `${s.scheduled} set on this phone.` : "None set yet."}</span></p>;
}
