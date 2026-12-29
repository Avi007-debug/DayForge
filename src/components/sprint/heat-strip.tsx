"use client";
import { formatDate, formatDuration } from "@/lib/dates";
import { cn } from "@/lib/utils";

/** A sprint at a glance: each day's bar is as tall as its workload and fills as the work gets done. */
export function HeatStrip({ load, today, className, weekdays }: { load: { date: string; minutes: number; done: number }[]; today: string; className?: string; /** Names each day instead of only the ends. */ weekdays?: boolean }) {
  const max = Math.max(60, ...load.map((d) => d.minutes));
  return (
    <div className={className}>
      <ol className="flex h-20 items-end gap-[3px]" aria-label="Workload by day">
        {load.map((d) => {
          const label = `${formatDate(d.date)}: ${d.minutes ? `${formatDuration(d.minutes)} planned, ${Math.round((d.done / d.minutes) * 100)}% done` : "nothing planned"}`;
          return (
            <li key={d.date} title={label} className="flex h-full min-w-0 flex-1 flex-col justify-end">
              <span className="sr-only">{label}</span>
              <span aria-hidden className={cn("relative block overflow-hidden rounded-[3px] bg-[color-mix(in_srgb,var(--primary)_24%,var(--surface))]", !d.minutes && "bg-border")} style={{ height: d.minutes ? `${Math.max(10, (d.minutes / max) * 100)}%` : 3 }}>
                {d.minutes > 0 && <span className="absolute inset-x-0 bottom-0 bg-strong transition-[height] duration-500" style={{ height: `${(d.done / d.minutes) * 100}%` }} />}
              </span>
              <span aria-hidden className={cn("mt-1 h-[3px] rounded-full", d.date === today && "bg-text")} />
            </li>
          );
        })}
      </ol>
      {weekdays ? <div aria-hidden className="mt-1 flex gap-[3px] text-center text-xs text-muted">{load.map((d) => <span key={d.date} className={cn("flex-1", d.date === today && "font-bold text-text")}>{formatDate(d.date, { weekday: "short" })}</span>)}</div> : <div className="tnum mt-1 flex justify-between text-xs text-muted"><span>{formatDate(load[0].date, { day: "numeric", month: "short" })}</span>{load.some((d) => d.date === today) && <span>Line marks today</span>}<span>{formatDate(load.at(-1)!.date, { day: "numeric", month: "short" })}</span></div>}
    </div>
  );
}
