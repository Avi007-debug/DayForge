"use client";
import { Download, X } from "lucide-react";
import { useState } from "react";
import { isNewer, RELEASES, useRelease } from "@/lib/app-release";
import { appVersion } from "@/lib/native";
import { Button } from "../ui";

const HOW = "Open the file once it has downloaded. Your sign-in and alarms are kept.";

/** Shown at the top of every page inside an outdated Android app. */
export function UpdateBanner() {
  const mine = appVersion();
  const { data } = useRelease(!!mine);
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem("skip-update"); } catch { return null; } });
  if (!mine || !data || !isNewer(data.version, mine) || hidden === data.version) return null;
  const hide = () => { setHidden(data.version); try { localStorage.setItem("skip-update", data.version); } catch { /* Hidden until the next visit. */ } };
  return (
    <div role="status" className="border-b bg-tint">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5 md:px-8">
        <p className="min-w-0 flex-1 text-sm"><span className="font-semibold">DayForge {data.version} is ready.</span> {HOW}</p>
        <Button asChild size="sm"><a href={data.url}><Download /> Update</a></Button>
        <Button variant="ghost" size="icon" className="-mr-2" aria-label="Hide until the next version" onClick={hide}><X /></Button>
      </div>
    </div>
  );
}

export function AppInfo() {
  const mine = appVersion();
  const { data, error, isValidating, mutate } = useRelease();
  if (!mine) return <><p className="text-muted">Alarms ring like the phone&apos;s own clock, even with the app closed or the phone offline. Needs Android 8 or later.</p><Button asChild variant="outline"><a href={data?.url ?? RELEASES}><Download /> Download for Android</a></Button></>;
  const newer = data && isNewer(data.version, mine);
  return <>
    <p>You have version {mine}. <span className="text-muted">{newer ? `Version ${data.version} is ready. ${HOW}` : error ? "Couldn't check for updates." : data ? "It's the latest." : "Checking for updates…"}</span></p>
    {newer ? <Button asChild><a href={data.url}><Download /> Update to {data.version}</a></Button> : <Button variant="outline" busy={isValidating} onClick={() => mutate()}>Check for updates</Button>}
  </>;
}
