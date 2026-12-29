"use client";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import type { Review } from "@/app/api/review/route";
import { HeatStrip } from "@/components/sprint/heat-strip";
import { Bar, Button, Empty, ErrorNote, Loading, PageHeader, Ring } from "@/components/ui";
import { useApi } from "@/lib/client";
import { addDays, formatDate, formatDuration } from "@/lib/dates";
import { categoryOf } from "@/lib/types";
import { plural } from "@/lib/utils";

const short = (d: string) => formatDate(d, { day: "numeric", month: "short" });
const DAY = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];

export default function ReviewPage() {
  const [date, setDate] = useState("");
  const { data: r, error, mutate } = useApi<Review>(`/api/review${date ? `?date=${date}` : ""}`);
  if (!r) return <><PageHeader title="Weekly review" />{error ? <ErrorNote error={error} retry={() => mutate()} /> : <Loading rows={5} />}</>;
  const current = r.today <= r.to;
  const change = r.done.percent !== null && r.done.lastPercent !== null ? r.done.percent - r.done.lastPercent : null;
  const best = r.days.reduce((a, b) => (b.finished > a.finished ? b : a));
  const most = Math.max(1, ...r.categories.map((c) => c.minutes));
  return (
    <>
      <PageHeader title="Weekly review" sub={`${short(r.from)} to ${short(r.to)}${current ? ", so far" : ""}`}>
        <Button variant="outline" size="icon" aria-label="Previous week" disabled={r.firstWeek} onClick={() => setDate(addDays(r.from, -7))}><ChevronLeft /></Button>
        <Button variant="outline" size="icon" aria-label="Next week" disabled={current} onClick={() => setDate(addDays(r.from, 7))}><ChevronRight /></Button>
        {!current && <Button variant="ghost" onClick={() => setDate("")}>This week</Button>}
      </PageHeader>
      {!r.planned.count && !r.finished.count ? <Empty title="Nothing planned this week">Tasks you plan and finish show up here.</Empty> : (
        <div className="grid gap-x-10 gap-y-9 lg:grid-cols-2">
          <section aria-label="Planned against done" className="flex flex-wrap items-center gap-x-7 gap-y-4 lg:col-span-2">
            <Ring value={r.done.percent ?? 0} size={104} stroke={10} label={`${r.done.percent ?? 0}% of planned tasks done`}><span className="text-2xl font-bold">{r.done.percent ?? 0}%</span></Ring>
            <div className="min-w-0 flex-1 basis-56"><p className="text-lg font-semibold">{r.done.count} of {plural(r.planned.count, "planned task")} done</p>
              <p className="text-muted">{change === null ? "There was nothing planned the week before to compare with." : change === 0 ? "The same share as the week before." : `${Math.abs(change)} points ${change > 0 ? "up on" : "down from"} the week before.`}</p></div>
            <dl className="tnum grid grid-cols-2 gap-x-8 [&_dd]:text-2xl [&_dd]:font-bold [&_dt]:text-sm [&_dt]:text-muted"><div><dt>Time on finished tasks</dt><dd>{formatDuration(r.finished.minutes)}</dd></div><div><dt>Focus timer</dt><dd>{formatDuration(r.focusMinutes)}</dd></div></dl>
          </section>
          <section aria-labelledby="days-h"><h2 id="days-h" className="mb-3">Day by day</h2>
            <HeatStrip load={r.days} today={r.today} weekdays />
            <p className="mt-3 text-sm text-muted">Each bar is the work planned for that day; the dark part got done.{best.finished > 0 && <> Your best day was {formatDate(best.date, { weekday: "long" })}, with {plural(best.finished, "task")} finished.</>}{r.strongest && <> Over the last 8 weeks you finish most on {DAY[r.strongest.weekday]}.</>}</p>
          </section>
          <section aria-labelledby="cat-h"><h2 id="cat-h" className="mb-3">Time by category</h2>
            {r.categories.length ? <ul className="space-y-3">{r.categories.map((c) => { const cat = categoryOf(c.category); return (
              <li key={c.category}><p className="tnum mb-1 flex justify-between gap-3"><span className="font-medium">{cat.label}</span><span className="text-muted">{formatDuration(c.minutes)}, {plural(c.count, "task")}</span></p><Bar value={Math.round((c.minutes / most) * 100)} label={`${cat.label}, ${formatDuration(c.minutes)}`} color={cat.color} /></li>); })}</ul> : <p className="text-muted">Nothing finished yet.</p>}
          </section>
          <section aria-labelledby="pace-h"><h2 id="pace-h" className="mb-3">Planned and real time</h2>
            {r.pace.length ? <ul className="divide-y rounded-xl border bg-surface">{r.pace.map((p) => <li key={p.title} className="tnum flex items-baseline justify-between gap-4 px-4 py-2.5"><span className="min-w-0 font-medium break-words">{p.title}</span><span className="shrink-0 text-sm text-muted">{formatDuration(p.planned)} planned, <span className="font-semibold text-text">{formatDuration(p.actual)} spent</span></span></li>)}</ul>
              : <p className="text-muted">Start the timer on a task to see how long it really takes. New sprint plans use it too.</p>}
          </section>
          {r.missed.length > 0 && <section aria-labelledby="miss-h"><h2 id="miss-h" className="mb-3">Not done</h2><ul className="divide-y rounded-xl border bg-surface">{r.missed.slice(0, 8).map((t, i) => <li key={i} className="flex justify-between gap-4 px-4 py-2.5"><span className="min-w-0 break-words">{t.title}</span><span className="shrink-0 text-sm text-muted">{formatDate(t.date)}</span></li>)}</ul>{r.missed.length > 8 && <p className="mt-2 text-sm text-muted">And {r.missed.length - 8} more.</p>}</section>}
        </div>
      )}
    </>
  );
}
