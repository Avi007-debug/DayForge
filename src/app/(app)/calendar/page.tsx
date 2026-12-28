"use client";
import dynamic from "next/dynamic";
import { useSyncExternalStore } from "react";
import { MobileCalendar } from "@/components/calendar/mobile-calendar";
import { Loading } from "@/components/ui";
const DesktopCalendar = dynamic(() => import("@/components/calendar/desktop-calendar"), { ssr: false, loading: () => <Loading rows={8} /> });

const query = "(min-width: 768px)";
const subscribe = (f: () => void) => { const m = matchMedia(query); m.addEventListener("change", f); return () => m.removeEventListener("change", f); };
export default function CalendarPage() {
  const wide = useSyncExternalStore(subscribe, () => matchMedia(query).matches, () => null);
  return wide === null ? <Loading rows={8} /> : wide ? <DesktopCalendar /> : <MobileCalendar />;
}
