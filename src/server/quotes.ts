import "server-only";
import { and, asc, desc, eq, isNull, lte, ne, sql } from "drizzle-orm";
import { getDb, quotes, tasks } from "@/db";
import type { QuoteTone } from "@/lib/types";
import { generate } from "./ai";
import type { User } from "./auth";
import { alike, ANGLES, nextReady, TONES } from "./quote-list";
import { activeSprint, sprintView } from "./sprints";
import { localToday } from "./tasks";

export interface QuoteContext { ctc: string; goal: string | null; task: string | null; left: number; done: number; sprint: string | null; progress: number; daysLeft: number | null }
type Template = { id: string; needs?: (c: QuoteContext) => unknown; text: (c: QuoteContext) => string };

const s = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const T = (prefix: string, list: Omit<Template, "id">[]): Template[] => list.map((t, i) => ({ ...t, id: `${prefix}-${i}` }));
const hasTask = (c: QuoteContext) => c.task;
const inSprint = (c: QuoteContext) => c.sprint && c.progress > 0 && c.daysLeft !== null && c.daysLeft > 0;

const SHARED = T("shared", [
  { needs: (c) => c.left === 0 && c.done > 0, text: (c) => `Everything on today's list is done. That's what a ${c.ctc} routine looks like.` },
  { needs: (c) => c.left === 0 && c.done > 0, text: (c) => `${s(c.done, "task")} finished today. Rest properly; ${c.ctc} is built over months.` },
  { needs: (c) => c.goal, text: (c) => `${c.goal} at ${c.ctc}: keep the goal in view and the next step small.` },
]);
export const TEMPLATES: Record<QuoteTone, Template[]> = {
  steady: T("steady", [
    { needs: hasTask, text: (c) => `Start with ${c.task}. One finished task moves you closer to ${c.ctc} than a perfect plan.` },
    { needs: hasTask, text: (c) => `${c.task} is next. Work like this, repeated, is how ${c.ctc} offers happen.` },
    { needs: (c) => c.left > 1, text: (c) => `${s(c.left, "task")} left today. Take them one at a time; ${c.ctc} is a long game.` },
    { needs: inSprint, text: (c) => `Your sprint is ${c.progress}% done with ${s(c.daysLeft!, "day")} to go. Steady progress gets you to ${c.ctc}.` },
    { needs: hasTask, text: (c) => `Give ${c.task} 25 focused minutes. That's a fair trade for ${c.ctc}.` },
    { text: (c) => `Interviewers for ${c.ctc} roles notice depth. Build a little of it today.` },
    { text: (c) => `Consistency is the part of the ${c.ctc} plan you fully control.` },
  ]),
  direct: T("direct", [
    { needs: hasTask, text: (c) => `Your ${c.ctc} goal won't achieve itself. Finish ${c.task} and keep moving.` },
    { needs: (c) => c.left > 0, text: (c) => `${s(c.left, "task")} open. Close one before you check anything else. ${c.ctc} is earned on days like this.` },
    { needs: hasTask, text: (c) => `${c.task}. Now, not tonight. ${c.ctc} is waiting on work like this.` },
    { needs: inSprint, text: (c) => `${s(c.daysLeft!, "day")} left in the sprint, ${c.progress}% done. Does that pace match ${c.ctc}?` },
    { text: (c) => `You set the ${c.ctc} target. Today's work is how you back it up.` },
    { text: (c) => `Skip the motivation, do the first ten minutes. ${c.ctc} comes from starting.` },
    { needs: hasTask, text: (c) => `Someone else preparing for ${c.ctc} is practising right now. Open ${c.task}.` },
  ]),
  warm: T("warm", [
    { needs: hasTask, text: (c) => `Whenever you're ready, ${c.task} is a good place to begin. Every step counts towards ${c.ctc}.` },
    { needs: (c) => c.done > 0, text: (c) => `You've already finished ${s(c.done, "task")} today. That's real progress towards ${c.ctc}.` },
    { needs: (c) => c.left > 0, text: (c) => `Slow day? Pick the smallest of your ${s(c.left, "task")}. ${c.ctc} still gets closer.` },
    { needs: inSprint, text: (c) => `${c.progress}% of the sprint is behind you. Be proud of it, then take one more step towards ${c.ctc}.` },
    { text: (c) => `Hard topics feel hard right up until they don't. Keep going, ${c.ctc} is within reach.` },
    { text: (c) => `You don't need a perfect day to reach ${c.ctc}, just an honest one.` },
    { needs: hasTask, text: (c) => `Be patient with ${c.task}. Understanding it once will help in every ${c.ctc} interview.` },
  ]),
  playful: T("playful", [
    { needs: hasTask, text: (c) => `${c.task} called. It says it knows the way to ${c.ctc}.` },
    { needs: (c) => c.left > 0, text: (c) => `${s(c.left, "checkbox").replace("boxs", "boxes")} would love to be ticked. ${c.ctc} approves.` },
    { needs: hasTask, text: (c) => `Future you, on ${c.ctc}, says thanks in advance for ${c.task}.` },
    { needs: inSprint, text: (c) => `Sprint at ${c.progress}%. The ${c.ctc} loading bar is moving.` },
    { text: (c) => `Tea first, then twenty minutes of work. ${c.ctc} runs on both.` },
    { text: (c) => `Off-by-one errors are fine. Off-by-one days add up. Keep the ${c.ctc} streak alive.` },
    { text: (c) => `Today's forecast: focused, with a strong chance of ${c.ctc}.` },
  ]),
};

/** Mostly one of the 100 ready messages; about one in four is about today's own work. `history` is newest first. */
export function withoutAi(c: QuoteContext, tone: QuoteTone, history: string[]) {
  const recent = history.slice(0, 20);
  const fits = [...TEMPLATES[tone], ...SHARED].filter((t) => (!t.needs || t.needs(c)) && !recent.includes(`template:${t.id}`));
  if (!fits.length || Math.random() > 0.25) return nextReady(c.ctc, history);
  const pick = fits[Math.floor(Math.random() * fits.length)];
  return { text: pick.text(c), source: `template:${pick.id}` };
}

async function context(user: User): Promise<QuoteContext> {
  const db = await getDb();
  const today = localToday(user);
  const list = await db.select().from(tasks).where(and(eq(tasks.userId, user.id), eq(tasks.date, today), isNull(tasks.spilledAt))).orderBy(asc(tasks.startTime));
  const open = list.filter((t) => !t.completedAt);
  let next = open.find((t) => t.priority === "high") ?? open[0];
  if (!next && !list.length) [next] = await db.select().from(tasks).where(and(eq(tasks.userId, user.id), isNull(tasks.completedAt), isNull(tasks.spilledAt), lte(tasks.date, today))).orderBy(desc(tasks.date)).limit(1);
  const active = await activeSprint(user.id);
  const view = active && (await sprintView(active));
  const daysLeft = view ? Math.round((Date.parse(view.endDate) - Date.parse(today)) / 864e5) + 1 : null;
  return {
    ctc: user.targetCtc!, goal: user.careerGoal, task: next?.title.replace(" — ", " ") ?? null, left: open.length, done: list.length - open.length,
    sprint: view?.name ?? null, progress: view?.progress ?? 0, daysLeft,
  };
}

export async function makeQuote(user: User) {
  const db = await getDb();
  const c = await context(user);
  // Enough to know which ready messages have been used, even when AI wrote many in between.
  const history = await db.select({ text: quotes.text, source: quotes.source }).from(quotes).where(and(eq(quotes.userId, user.id), ne(quotes.source, "pending"))).orderBy(desc(quotes.createdAt)).limit(600);
  const recent = history.slice(0, 20);
  const ready = () => withoutAi(c, user.quotePrefs.tone, history.map((r) => r.source));
  // Every other message is a ready one, because AI messages in a row start to sound alike.
  if (history[0] && !/^(ready|template)/.test(history[0].source)) return ready();
  const { value, source } = await generate(user.id, {
    temperature: 0.9,
    system: `Write one motivational message for a student or developer. One or two sentences, at most 160 characters, ${TONES[user.quotePrefs.tone]}. It must contain the exact text "${c.ctc}". Only mention work, topics or projects that are listed below; never make any up. If none are listed, write about how to study or work. Vary where the package appears, and don't end with "a role", "an offer" or "a position". No clichés, hashtags, emoji, quotation marks or threats. Reply with the message only.`,
    prompt: [
      `Theme: ${ANGLES[Math.floor(Math.random() * ANGLES.length)]}`,
      `Match the style of these, not their content:\n${[1, 2, 3].map(() => `- ${nextReady(c.ctc, []).text}`).join("\n")}`,
      c.goal && `Career goal: ${c.goal}`, c.task ? `Next task: ${c.task}` : "No tasks are listed.", `Tasks today: ${c.done} done, ${c.left} left`,
      c.sprint && `Sprint: ${c.progress}% done, ${c.daysLeft} days left`,
      recent.length && `Don't repeat or paraphrase these, and don't open the same way:\n${recent.map((r) => `- ${r.text}`).join("\n")}`,
    ].filter(Boolean).join("\n"),
  }, (text) => {
    const t = text.replace(/<think>[\s\S]*?<\/think>/g, "").trim().replace(/^["“]|["”]$/g, "");
    if (!t.includes(c.ctc) || t.length > 240 || history.some((r) => r.text === t) || recent.some((r) => alike(r.text.replaceAll(c.ctc, ""), t.replaceAll(c.ctc, "")))) throw new Error("mismatch");
    return t;
  });
  return value ? { text: value, source } : ready();
}

/** Today's message for the home page; made once a day unless refreshed. */
export async function homeQuote(user: User, refresh: boolean) {
  if (!user.targetCtc) return null;
  const db = await getDb();
  const at = and(eq(quotes.userId, user.id), eq(quotes.localDate, localToday(user)), eq(quotes.slot, "home"));
  if (!refresh) {
    const [q] = await db.select().from(quotes).where(at);
    if (q?.text.includes(user.targetCtc)) return { text: q.text };
  }
  const made = await makeQuote(user);
  // The message it replaces stays in the history, so that it doesn't come straight back.
  await db.update(quotes).set({ slot: sql`'home-' || ${quotes.id}` }).where(at);
  await db.insert(quotes).values({ userId: user.id, localDate: localToday(user), slot: "home", ...made })
    .onConflictDoUpdate({ target: [quotes.userId, quotes.localDate, quotes.slot], set: { ...made, createdAt: new Date() } });
  return { text: made.text };
}
