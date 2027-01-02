"use client";
import { AlarmClock, CalendarDays, ChartColumn, Home, KeyRound, LogOut, Moon, Plus, Settings, Sun, Target, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { SWRConfig, mutate } from "swr";
import type { Me } from "@/app/api/me/route";
import { refresh, request, saveMe, useApi } from "@/lib/client";
import { formatDate, zoned } from "@/lib/dates";
import { forgetAll, restore, saveAhead } from "@/lib/offline";
import type { Source } from "@/lib/music";
import { registerWorker } from "@/lib/worker";
import { applyTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { Footer } from "../footer";
import { Logo } from "../logo";
import { UpdateBanner } from "../settings/app-update";
import { TaskEditorProvider, useTaskEditor } from "../tasks/editor";
import { FocusBar } from "../tasks/focus";
import { Avatar, Button, ErrorNote, Menu, MenuItem } from "../ui";
import { AlarmRinger } from "./alarm-ringer";
import { OfflineBanner } from "./offline-banner";
import { MusicButton, MusicPlayer } from "./music";
import { NotificationBell } from "./notification-bell";

const NAV = [
  { href: "/", label: "Today", icon: Home }, { href: "/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/sprint", label: "Sprint", icon: Target }, { href: "/groups", label: "Groups", icon: Users },
  { href: "/reminders", label: "Reminders", icon: AlarmClock }, { href: "/review", label: "Review", icon: ChartColumn }, { href: "/settings", label: "Settings", icon: Settings },
];
const isActive = (path: string, href: string) => (href === "/" ? path === "/" : path.startsWith(href));
async function signOut() { await request("/api/auth/logout", "POST").catch(() => {}); forgetAll(); localStorage.removeItem("theme"); localStorage.removeItem("saved-pages"); localStorage.removeItem("music-link"); window.location.href = "/login"; }

export function Shell({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => { void restore().catch(() => {}).then(() => setReady(true)); }, []);
  if (!ready) return <Splash />;
  return <SWRConfig value={{ revalidateOnFocus: true, dedupingInterval: 1500 }}><Gate>{children}</Gate></SWRConfig>;
}

const Splash = () => <div role="status" aria-label="Loading" className="grid min-h-dvh place-items-center"><Logo className="h-12 animate-pulse" /></div>;
const SAVE_EVERY = 6 * 36e5;

/** Loads the profile once, so that everything inside can rely on it. */
function Gate({ children }: { children: ReactNode }) {
  const { data: me, error, mutate: retry } = useApi<Me>("/api/me");
  const theme = me?.theme;
  useEffect(() => { if (theme) applyTheme(theme); }, [theme]);
  // Saved data must never be shown to someone else who signs in on this device.
  const owner = useRef(me?.id);
  useEffect(() => { if (!me) return; if (owner.current && owner.current !== me.id) { forgetAll(); location.reload(); } owner.current = me.id; }, [me]);
  const id = me?.id;
  useEffect(() => { if (id) saveAhead(); }, [id]);
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const follow = () => { if (localStorage.theme === "system") applyTheme("system"); };
    media.addEventListener("change", follow);
    return () => media.removeEventListener("change", follow);
  }, []);
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const save = async () => {
      if (Date.now() - Number(localStorage.getItem("saved-pages") ?? 0) < SAVE_EVERY) return;
      (await navigator.serviceWorker.ready).active?.postMessage("save");
    };
    registerWorker().then(save).catch(() => {});
    const onMessage = (e: MessageEvent) => { if (e.data === "saved") localStorage.setItem("saved-pages", String(Date.now())); else void refresh(); };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, []);
  if (!me) return error ? <div className="mx-auto max-w-md p-6 pt-24"><ErrorNote error={error} retry={() => retry()} /></div> : <Splash />;
  return <TaskEditorProvider><Frame me={me}>{children}</Frame><AlarmRinger /></TaskEditorProvider>;
}

function Frame({ me, children }: { me: Me; children: ReactNode }) {
  const path = usePathname();
  const { create } = useTaskEditor();
  const [music, setMusic] = useState<Source | null>(null);
  const toggleTheme = () => {
    const next = document.documentElement.classList.contains("dark") ? "light" : "dark";
    applyTheme(next); void mutate("/api/me", { ...me, theme: next }, false); void saveMe({ theme: next }, "");
  };
  return (
    <div className="flex min-h-dvh flex-col md:pl-56">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2">Skip to content</a>
      <aside className="fixed inset-y-0 left-0 hidden w-56 flex-col border-r px-3 py-4 md:flex">
        <Link href="/" className="mb-6 px-2" aria-label="DayForge, today"><Logo className="h-9" /></Link>
        <Button onClick={() => create()} className="mb-4 w-full"><Plus /> Add task</Button>
        <nav aria-label="Main" className="space-y-0.5">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} aria-current={isActive(path, href) ? "page" : undefined}
              className={cn("flex h-10 items-center gap-3 rounded-lg px-3 font-medium text-muted transition-colors hover:bg-tint hover:text-text", isActive(path, href) && "bg-tint text-strong hover:text-strong")}><Icon className="size-[18px]" />{label}</Link>
          ))}
        </nav>
      </aside>

      <header className="sticky top-0 z-30 border-b bg-bg/95 pt-[env(safe-area-inset-top)] backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-1 px-4 md:px-8">
          <Link href="/" className="md:hidden" aria-label="DayForge, today"><Logo className="h-8" /></Link>
          <p className="hidden font-medium md:block">{formatDate(zoned(me.timezone).date, "long")}</p>
          <div className="flex-1" />
          <MusicButton playing={music} onPlay={setMusic} />
          <NotificationBell />
          <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label="Switch between light and dark theme"><Moon className="dark:hidden" /><Sun className="hidden dark:block" /></Button>
          <Menu trigger={<button className="ml-1 rounded-lg" aria-label="Account menu"><Avatar name={me.name} className="size-9" /></button>}>
            <div className="px-2.5 py-2"><p className="font-semibold">{me.name}</p><p className="max-w-56 truncate text-sm text-muted">{me.email}</p></div>
            <MenuItem asChild className="md:hidden"><Link href="/reminders"><AlarmClock /> Reminders</Link></MenuItem>
            <MenuItem asChild className="md:hidden"><Link href="/review"><ChartColumn /> Weekly review</Link></MenuItem>
            <MenuItem asChild><Link href="/settings"><Settings /> Settings</Link></MenuItem>
            <MenuItem asChild><Link href="/settings#ai"><KeyRound /> Your AI keys</Link></MenuItem>
            <MenuItem onSelect={() => void signOut()}><LogOut /> Sign out</MenuItem>
          </Menu>
        </div>
        <FocusBar />
        <OfflineBanner />
      </header>

      {music && <MusicPlayer source={music} onClose={() => setMusic(null)} />}
      <UpdateBanner />
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 pt-5 pb-10 md:px-8 md:pt-7 md:pb-12">{children}</main>
      <div className="mx-auto w-full max-w-6xl px-4 pb-[calc(5rem+env(safe-area-inset-bottom))] md:px-8 md:pb-2"><Footer /></div>

      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 items-center border-t bg-surface px-1 pb-[env(safe-area-inset-bottom)] md:hidden">
        {[...NAV.slice(0, 2), null, ...NAV.slice(2, 4)].map((n) => n ? (
          <Link key={n.href} href={n.href} aria-current={isActive(path, n.href) ? "page" : undefined} className={cn("flex h-15 flex-col items-center justify-center gap-0.5 text-xs font-medium text-muted", isActive(path, n.href) && "text-strong")}><n.icon className="size-[22px]" />{n.label}</Link>
        ) : <button key="add" onClick={() => create()} aria-label="Add task" className="mx-auto grid size-12 place-items-center rounded-xl bg-strong text-on-strong active:scale-95"><Plus className="size-6" /></button>)}
      </nav>
    </div>
  );
}
