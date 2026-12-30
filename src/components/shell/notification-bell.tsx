"use client";
import { AlarmClock, Bell, CheckCircle2, Flame, Users } from "lucide-react";
import Link from "next/link";
import { mutate } from "swr";
import { act, request, useApi } from "@/lib/client";
import { formatDay, zoned } from "@/lib/dates";
import { Button, Popover } from "../ui";

interface Item { id: string; kind: "task" | "quote" | "group" | "alarm"; title: string; body: string; url: string; readAt: string | null; createdAt: string }
const ICON = { task: CheckCircle2, quote: Flame, group: Users, alarm: AlarmClock };
export function timeAgo(iso: string) {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (m < 1) return "Now";
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return formatDay(zoned(Intl.DateTimeFormat().resolvedOptions().timeZone, new Date(iso)).date);
}

export function NotificationBell() {
  const { data } = useApi<{ items: Item[]; unread: number }>("/api/notifications", { refreshInterval: 20_000 });
  const unread = data?.unread ?? 0;
  const read = async () => { if (unread) { await request("/api/notifications", "POST").catch(() => {}); void mutate("/api/notifications"); } };
  return (
    <Popover trigger={
      <Button variant="ghost" size="icon" className="relative" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}>
        <Bell />{unread > 0 && <span className="tnum absolute top-1 right-1 grid h-4 min-w-4 place-items-center rounded-full bg-strong px-1 text-[10px] font-bold text-on-strong">{unread > 9 ? "9+" : unread}</span>}
      </Button>}>
      <div className="flex items-center justify-between border-b px-4 py-2.5"><h2>Notifications</h2>
        <div className="flex gap-1">{unread > 0 && <Button size="sm" variant="ghost" onClick={read}>Mark read</Button>}{!!data?.items.length && <Button size="sm" variant="ghost" onClick={() => act(() => request("/api/notifications", "DELETE"))}>Clear</Button>}</div>
      </div>
      <ul className="max-h-[60dvh] overflow-y-auto">
        {data?.items.map((n) => { const Icon = ICON[n.kind]; return (
          <li key={n.id}><Link href={n.url} onClick={read} className="flex gap-3 px-4 py-3 hover:bg-tint"><Icon className={n.readAt ? "mt-0.5 size-[18px] shrink-0 text-muted" : "mt-0.5 size-[18px] shrink-0 text-strong"} />
            <span className="min-w-0 flex-1"><span className={n.readAt ? "block" : "block font-semibold"}>{n.title}</span><span className="block text-sm text-muted">{n.body}</span><span className="block text-[13px] text-muted">{timeAgo(n.createdAt)}</span></span></Link></li>
        ); })}
        {!data?.items.length && <li className="px-4 py-8 text-center text-muted">Task reminders and group updates appear here.</li>}
      </ul>
    </Popover>
  );
}
