"use client";
import { ArrowRight, ChartColumn, Plus, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import type { Overview } from "@/app/api/overview/route";
import { HeatStrip } from "@/components/sprint/heat-strip";
import { useTaskEditor } from "@/components/tasks/editor";
import { firstAskToday, markAsked, MissedDialog } from "@/components/tasks/missed";
import { QuickAdd } from "@/components/tasks/quick-add";
import { TaskRow } from "@/components/tasks/task-row";
import type { Task } from "@/components/tasks/types";
import { Button, Checkbox, Empty, ErrorNote, Loading, Ring, Skeleton } from "@/components/ui";
import { act, request, useApi, useMe } from "@/lib/client";
import { formatDate, formatTime, zoned } from "@/lib/dates";
import { plural } from "@/lib/utils";

export default function Today() {
  const me = useMe();
  const { data, error, mutate } = useApi<Overview>("/api/overview", { refreshInterval: 60_000 });
  const { create } = useTaskEditor();
  const [showDone, setShowDone] = useState(true);
  const router = useRouter();
  const linked = useSearchParams().has("missed");
  // null until the person opens or closes it, so the first visit of the day can decide.
  const [sorting, setSorting] = useState<boolean | null>(null);
  const hour = Number(zoned(me.timezone).time.slice(0, 2));
  const greeting = `${hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening"}, ${me.name.split(" ")[0]}`;
  if (!data) return <><h1 className="mb-5">{greeting}</h1>{error ? <ErrorNote error={error} retry={() => mutate()} /> : <Loading rows={5} />}</>;

  const tasks = data.tasks as unknown as Task[];
  const overdue = data.overdue as unknown as Task[];
  const total = tasks.length + data.shared.length;
  const done = tasks.filter((t) => t.completedAt).length + data.shared.filter((s) => s.done).length;
  const percent = total ? Math.round((done / total) * 100) : 0;
  const open = tasks.filter((t) => !t.completedAt);
  const finished = tasks.filter((t) => t.completedAt);

  const asking = overdue.length > 0 && (sorting ?? (linked || firstAskToday(data.today)));
  const doneAsking = () => { markAsked(data.today); setSorting(false); if (linked) router.replace("/"); };

  return (
    <>
      {asking && <MissedDialog tasks={overdue} close={doneAsking} />}
      <div className="mb-5"><h1>{greeting}</h1><p className="text-muted md:hidden">{formatDate(data.today, { weekday: "long", day: "numeric", month: "long" })}</p></div>
      <Quote />

      <section aria-label="Today's overview" className="my-6 flex flex-wrap items-center gap-x-8 gap-y-5">
        <Ring value={percent} size={104} stroke={10} label={`${percent}% of today's tasks done`}><span className="text-2xl font-bold">{percent}%</span></Ring>
        <dl className="tnum grid flex-1 grid-cols-2 gap-x-6 gap-y-3 min-[420px]:grid-cols-4 [&_dd]:text-2xl [&_dd]:font-bold [&_dt]:text-sm [&_dt]:text-muted">
          <div><dt>Tasks today</dt><dd>{total}</dd></div><div><dt>Completed</dt><dd>{done}</dd></div>
          <div><dt>Pending</dt><dd>{total - done}</dd></div><div><dt>Streak</dt><dd>{plural(data.streak, "day")}</dd></div>
        </dl>
      </section>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-7">
          <section aria-labelledby="tasks-h">
            <div className="mb-3 flex items-center justify-between"><h2 id="tasks-h">Today&apos;s tasks</h2>{finished.length > 0 && <Button size="sm" variant="ghost" onClick={() => setShowDone(!showDone)}>{showDone ? "Hide" : "Show"} completed</Button>}</div>
            <div className="mb-3"><QuickAdd /></div>
            {total ? (
              <ul className="divide-y rounded-xl border bg-surface">
                {open.map((t) => <TaskRow key={t.id} task={t} />)}
                {data.shared.map((s) => (
                  <li key={s.id} className="flex items-start gap-3 px-3 py-3 sm:px-4"><Checkbox className="mt-px" checked={s.done} aria-label={`Complete ${s.title}`} onCheckedChange={(v) => act(() => request(`/api/groups/${s.groupId}/tasks/${s.id}`, "POST", { done: !!v }))} />
                    <Link href={`/groups/${s.groupId}`} className="min-w-0 flex-1"><span className={s.done ? "block font-medium text-muted line-through" : "block font-medium"}>{s.title}</span><span className="text-[13px] text-muted">Due {formatTime(s.time)} with {s.groupName}</span></Link></li>
                ))}
                {showDone && finished.map((t) => <TaskRow key={t.id} task={t} />)}
                {!open.length && !showDone && data.shared.every((s) => s.done) && <li className="px-4 py-6 text-center font-medium">All done for today.</li>}
              </ul>
            ) : <Empty title="Nothing planned for today" action={<><Button onClick={() => create()}><Plus /> Add task</Button>{!data.sprint && <Button asChild variant="outline"><Link href="/sprint">Plan a sprint</Link></Button>}</>}>Add a task above, or let the sprint planner fill your days.</Empty>}
          </section>
          {overdue.length > 0 && (
            <section aria-labelledby="overdue-h">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 id="overdue-h">Left from earlier days</h2>
                <Button size="sm" variant="outline" onClick={() => setSorting(true)}>Sort these out</Button></div>
              <ul className="divide-y rounded-xl border bg-surface">{overdue.map((t) => <TaskRow key={t.id} task={t} showDate />)}</ul>
            </section>
          )}
        </div>

        <aside className="min-w-0">
          <section aria-labelledby="sprint-h">
            <div className="mb-3 flex items-center justify-between"><h2 id="sprint-h">Current sprint</h2>{data.sprint && <Button asChild size="sm" variant="ghost"><Link href="/sprint">Open <ArrowRight /></Link></Button>}</div>
            {data.sprint ? <SprintSummary sprint={data.sprint} today={data.today} /> : <Empty title="No sprint yet" action={<Button asChild variant="outline"><Link href="/sprint">Plan a sprint</Link></Button>}>Describe your work and get a day-by-day plan.</Empty>}
            <Button asChild variant="outline" className="mt-3 w-full"><Link href="/review"><ChartColumn /> Weekly review</Link></Button>
          </section>
        </aside>
      </div>
    </>
  );
}

function SprintSummary({ sprint, today }: { sprint: NonNullable<Overview["sprint"]>; today: string }) {
  const block = sprint.blocks.find((b) => today >= b.from && today <= b.to);
  const left = Math.max(0, sprint.load.filter((d) => d.date >= today).length);
  return (
    <div className="rounded-xl border bg-surface p-4">
      <p className="font-semibold">{sprint.name}</p>
      <p className="tnum mb-4 text-sm text-muted">{sprint.progress}% done, {left ? `${plural(left, "day")} left` : "finished"}{block ? `, in subtask ${block.index} of ${sprint.blocks.length}` : ""}</p>
      <HeatStrip load={sprint.load} today={today} />
    </div>
  );
}

function Quote() {
  const me = useMe();
  const { data, mutate, isLoading } = useApi<{ quote: { text: string } | null }>("/api/quote", { revalidateOnFocus: false });
  const [busy, setBusy] = useState(false);
  if (!me.targetCtc) return <p className="text-muted"><Link href="/settings#goal" className="font-medium text-strong underline underline-offset-2">Set a target package</Link> to get a daily message about your goal.</p>;
  if (isLoading || !data) return <Skeleton className="h-13" />;
  return (
    <figure className="flex items-start gap-3 border-l-[3px] border-primary pl-4">
      <blockquote className="flex-1 text-lg leading-snug font-medium text-pretty">{data.quote?.text}</blockquote>
      <Button size="icon" variant="ghost" className="-my-1.5 text-muted" aria-label="New message" busy={busy} onClick={async () => { setBusy(true); await act(async () => mutate(await request("/api/quote", "POST"), false)); setBusy(false); }}>{!busy && <RefreshCw />}</Button>
    </figure>
  );
}
