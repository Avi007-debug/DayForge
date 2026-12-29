import "server-only";
import { and, asc, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { completions, getDb, groupActivity, groupCompletions, groupMembers, groups, groupTasks, tasks, users } from "@/db";
import { addDays, zoned } from "@/lib/dates";
import { CATEGORY_IDS } from "@/lib/types";
import { allow, type User } from "./auth";
import { randomToken } from "./crypto";
import { HttpError, notFound } from "./http";
import { notify } from "./notify";
import { weekStartOf } from "./review";
import { activeSprint, sprintView } from "./sprints";
import { listTasks, localToday, streakFrom } from "./tasks";

export const groupSchema = z.object({ name: z.string().trim().min(1, "Give the group a name.").max(60), description: z.string().trim().max(300) });
export const groupTaskSchema = z.object({
  title: z.string().trim().min(1, "Give the task a title.").max(200), description: z.string().trim().max(2000),
  category: z.enum(CATEGORY_IDS), dueAt: z.iso.datetime({ message: "Choose a deadline." }), remindAt: z.iso.datetime().nullable(),
}).refine((t) => !t.remindAt || t.remindAt <= t.dueAt, { message: "The reminder must come before the deadline.", path: ["remindAt"] });

const RANK = { member: 0, admin: 1, owner: 2 };
export type Role = keyof typeof RANK;

/** Loads the caller's membership. Outsiders get "not found", so group ids can't be probed. */
export async function membership(user: User, groupId: string, atLeast: Role = "member") {
  const [m] = await (await getDb()).select().from(groupMembers).where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, user.id)));
  if (!m) throw notFound("Group");
  if (RANK[m.role] < RANK[atLeast]) throw new HttpError(403, `Only a group ${atLeast === "owner" ? "owner" : "admin"} can do that.`);
  return m;
}
export const newInvite = () => randomToken(12);
export const log = async (groupId: string, userId: string, text: string) => { await (await getDb()).insert(groupActivity).values({ groupId, userId, text }); };

export async function createGroup(user: User, input: z.infer<typeof groupSchema>) {
  const db = await getDb();
  const id = await db.transaction(async (tx) => {
    const [g] = await tx.insert(groups).values({ ...input, inviteCode: newInvite(), timezone: user.timezone }).returning();
    await tx.insert(groupMembers).values({ groupId: g.id, userId: user.id, role: "owner" });
    return g.id;
  });
  await log(id, user.id, "created the group");
  return { id };
}
export async function findInvite(code: string) {
  const db = await getDb();
  const [g] = await db.select().from(groups).where(eq(groups.inviteCode, code));
  if (!g) throw new HttpError(404, "This invite link is no longer valid. Ask for a new one.");
  return { id: g.id, name: g.name, description: g.description, members: await db.$count(groupMembers, eq(groupMembers.groupId, g.id)) };
}
export async function joinGroup(user: User, code: string) {
  const g = await findInvite(code);
  if (g.members >= 50) throw new HttpError(409, "This group is full (50 members).");
  const [added] = await (await getDb()).insert(groupMembers).values({ groupId: g.id, userId: user.id, role: "member" }).onConflictDoNothing().returning();
  if (added) { await log(g.id, user.id, "joined the group"); await tellGroup(g.id, user.id, `${user.name} joined`, g.name); }
  return { id: g.id };
}
async function tellGroup(groupId: string, exceptUserId: string, title: string, body: string) {
  const rows = await (await getDb()).select().from(groupMembers).where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.notifyCompletions, true)));
  await Promise.all(rows.filter((m) => m.userId !== exceptUserId).map((m) => notify(m.userId, { kind: "group", title, body, url: `/groups/${groupId}` })));
}

export async function listGroups(user: User) {
  const db = await getDb();
  const mine = await db.select({ group: groups, role: groupMembers.role }).from(groupMembers).innerJoin(groups, eq(groups.id, groupMembers.groupId)).where(eq(groupMembers.userId, user.id)).orderBy(asc(groups.createdAt));
  return Promise.all(mine.map(async ({ group, role }) => {
    const open = await db.select().from(groupTasks).where(and(eq(groupTasks.groupId, group.id), gte(groupTasks.dueAt, new Date())));
    const done = open.length ? await db.select().from(groupCompletions).where(and(inArray(groupCompletions.groupTaskId, open.map((t) => t.id)), eq(groupCompletions.userId, user.id))) : [];
    return { id: group.id, name: group.name, description: group.description, role, members: await db.$count(groupMembers, eq(groupMembers.groupId, group.id)), openTasks: open.length - done.length };
  }));
}

export async function groupView(user: User, groupId: string) {
  const me = await membership(user, groupId);
  const db = await getDb();
  const [[group], members, list, activity] = await Promise.all([
    db.select().from(groups).where(eq(groups.id, groupId)),
    db.select({ userId: users.id, name: users.name, role: groupMembers.role, shareTasks: groupMembers.shareTasks, shareSprint: groupMembers.shareSprint, shareWeek: groupMembers.shareWeek, share: users.shareProgress, timezone: users.timezone }).from(groupMembers).innerJoin(users, eq(users.id, groupMembers.userId)).where(eq(groupMembers.groupId, groupId)).orderBy(asc(groupMembers.joinedAt)),
    db.select().from(groupTasks).where(and(eq(groupTasks.groupId, groupId), gte(groupTasks.dueAt, new Date(Date.now() - 30 * 864e5)))).orderBy(asc(groupTasks.dueAt)),
    db.select({ id: groupActivity.id, text: groupActivity.text, createdAt: groupActivity.createdAt, name: users.name }).from(groupActivity).leftJoin(users, eq(users.id, groupActivity.userId)).where(eq(groupActivity.groupId, groupId)).orderBy(desc(groupActivity.createdAt)).limit(30),
  ]);
  const ids = new Set(members.map((m) => m.userId));
  const done = list.length ? (await db.select().from(groupCompletions).where(inArray(groupCompletions.groupTaskId, list.map((t) => t.id)))).filter((c) => ids.has(c.userId)) : [];
  const days = new Set((await db.select({ at: groupCompletions.completedAt }).from(groupCompletions).innerJoin(groupTasks, eq(groupTasks.id, groupCompletions.groupTaskId)).where(eq(groupTasks.groupId, groupId))).map((c) => zoned(group.timezone, c.at).date));

  // This view carries only counts. The content of private tasks comes from sharedWork, for members who opted in.
  const sharing = members.filter((m) => m.share);
  const oldest = addDays(zoned("UTC").date, -120);
  const [history, today] = sharing.length ? await Promise.all([
    db.selectDistinct({ userId: completions.userId, date: completions.localDate }).from(completions).where(and(inArray(completions.userId, sharing.map((m) => m.userId)), gte(completions.localDate, oldest))),
    db.select({ userId: tasks.userId, date: tasks.date, completedAt: tasks.completedAt, spilledAt: tasks.spilledAt }).from(tasks).where(and(inArray(tasks.userId, sharing.map((m) => m.userId)), gte(tasks.date, addDays(zoned("UTC").date, -1)), lt(tasks.date, addDays(zoned("UTC").date, 2)))),
  ]) : [[], []];

  // The weekly leaderboard, Monday to Sunday, for members who joined it.
  const racing = members.filter((m) => m.shareWeek);
  const totals = racing.length ? await db.select({ userId: completions.userId, tasks: sql<number>`count(*)::int`, minutes: sql<number>`sum(coalesce(${completions.actualMinutes}, ${completions.minutes}))::int` })
    .from(completions).where(and(inArray(completions.userId, racing.map((m) => m.userId)), gte(completions.localDate, weekStartOf(zoned(group.timezone).date, 1)))).groupBy(completions.userId) : [];
  const board = racing.map((m) => ({ userId: m.userId, name: m.name, minutes: 0, tasks: 0, ...totals.find((t) => t.userId === m.userId) })).sort((a, b) => b.minutes - a.minutes || b.tasks - a.tasks);

  return {
    board,
    id: group.id, name: group.name, description: group.description,
    inviteCode: group.inviteCode, role: me.role, me: { userId: user.id, notifyCompletions: me.notifyCompletions, notifyReminders: me.notifyReminders, shareTasks: me.shareTasks, shareSprint: me.shareSprint, shareWeek: me.shareWeek },
    streak: streakFrom(days, zoned(group.timezone).date),
    progress: list.length ? Math.round((done.length / (list.length * members.length)) * 100) : 0,
    tasks: list.map((t) => ({ id: t.id, title: t.title, description: t.description, category: t.category, dueAt: t.dueAt, remindAt: t.remindAt, createdBy: t.createdBy, doneBy: done.filter((c) => c.groupTaskId === t.id).map((c) => c.userId) })),
    members: members.map(({ share, timezone, ...m }) => {
      const day = zoned(timezone).date;
      const mine = today.filter((t) => t.userId === m.userId && t.date === day && !t.spilledAt);
      return {
        ...m, sharedDone: done.filter((c) => c.userId === m.userId).length,
        personal: share ? { done: mine.filter((t) => t.completedAt).length, total: mine.length, streak: streakFrom(new Set(history.filter((h) => h.userId === m.userId).map((h) => h.date)), day) } : null,
      };
    }),
    activity,
  };
}

const HISTORY_DAYS = 6;
/** What a member chose to show this group. Read only, and without notes, descriptions, subtasks or prompts. */
export async function sharedWork(user: User, groupId: string, memberId: string) {
  await membership(user, groupId);
  const db = await getDb();
  const [row] = await db.select({ owner: users, shareTasks: groupMembers.shareTasks, shareSprint: groupMembers.shareSprint }).from(groupMembers)
    .innerJoin(users, eq(users.id, groupMembers.userId)).where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, memberId)));
  if (!row) throw notFound("Member");
  const { owner, shareTasks, shareSprint } = row;
  if (!shareTasks && !shareSprint) throw new HttpError(403, `${owner.name} isn't sharing their own work with this group.`);
  const today = localToday(owner);
  const brief = (t: typeof tasks.$inferSelect) => ({ id: t.id, title: t.title, category: t.category, date: t.date, startTime: t.startTime, minutes: t.durationMinutes, done: !!t.completedAt });
  const [list, active] = await Promise.all([
    shareTasks ? listTasks(owner, addDays(today, -HISTORY_DAYS), today) : null,
    shareSprint ? activeSprint(owner.id) : null,
  ]);
  const s = active && await sprintView(active);
  return {
    name: owner.name, today, shareTasks, shareSprint, tasks: list?.map(brief) ?? [],
    sprint: s && { name: s.name, startDate: s.startDate, endDate: s.endDate, days: s.days, progress: s.progress, tasks: s.tasks.map(brief) },
  };
}

/** Only about work the member chose to share, and at most a few times a day, so it can't become spam. */
export async function nudge(user: User, groupId: string, memberId: string) {
  if (memberId === user.id) throw new HttpError(400, "You can't nudge yourself.");
  const work = await sharedWork(user, groupId, memberId);
  const open = (work.shareTasks ? work.tasks : work.sprint?.tasks ?? []).filter((t) => t.date === work.today && !t.done);
  if (!open.length) throw new HttpError(409, `${work.name} has nothing left to do today.`);
  const [them] = await (await getDb()).select({ prefs: users.notificationPrefs }).from(users).where(eq(users.id, memberId));
  if (!them?.prefs.groups) throw new HttpError(409, `${work.name} has turned off group notifications.`);
  const day = 86_400;
  if (!(await allow(`nudge:${user.id}:${memberId}`, 3, day))) throw new HttpError(429, `You've nudged ${work.name} 3 times today. Try again tomorrow.`);
  if (!(await allow(`nudged:${memberId}`, 10, day))) throw new HttpError(429, `${work.name} has had enough nudges for today.`);
  await notify(memberId, { kind: "group", title: `${user.name} nudged you`, body: `${open.length === 1 ? "1 task" : `${open.length} tasks`} left today: ${open[0].title}${open.length > 1 ? ` and ${open.length - 1} more` : ""}`, url: "/", tag: `nudge-${user.id}` });
}

export async function groupTask(groupId: string, taskId: string) {
  const [t] = await (await getDb()).select().from(groupTasks).where(and(eq(groupTasks.id, taskId), eq(groupTasks.groupId, groupId)));
  if (!t) throw notFound("Shared task");
  return t;
}
/** Shared tasks can be changed by whoever made them, or by an admin. */
export async function editableTask(user: User, groupId: string, taskId: string) {
  const me = await membership(user, groupId);
  const t = await groupTask(groupId, taskId);
  if (t.createdBy !== user.id && me.role === "member") throw new HttpError(403, "Only the person who added this task or an admin can change it.");
  return t;
}
export async function completeShared(user: User, groupId: string, taskId: string, done: boolean) {
  await membership(user, groupId);
  const t = await groupTask(groupId, taskId);
  const db = await getDb();
  if (!done) { await db.delete(groupCompletions).where(and(eq(groupCompletions.groupTaskId, taskId), eq(groupCompletions.userId, user.id))); return; }
  const [added] = await db.insert(groupCompletions).values({ groupTaskId: taskId, userId: user.id }).onConflictDoNothing().returning();
  if (!added) return;
  await log(groupId, user.id, `completed “${t.title}”`);
  const [n, of] = await Promise.all([db.$count(groupCompletions, eq(groupCompletions.groupTaskId, taskId)), db.$count(groupMembers, eq(groupMembers.groupId, groupId))]);
  await tellGroup(groupId, user.id, `${user.name} completed “${t.title}”`, n >= of ? "Everyone is done." : `${n} of ${of} done.`);
}

/** Shared tasks from all of a user's groups in a time window, for Today and the calendar. */
export async function sharedTasksBetween(user: User, from: Date, to: Date) {
  const db = await getDb();
  const list = await db.select({ task: groupTasks, groupName: groups.name }).from(groupTasks).innerJoin(groups, eq(groups.id, groupTasks.groupId))
    .innerJoin(groupMembers, and(eq(groupMembers.groupId, groups.id), eq(groupMembers.userId, user.id))).where(and(gte(groupTasks.dueAt, from), lt(groupTasks.dueAt, to))).orderBy(asc(groupTasks.dueAt));
  if (!list.length) return [];
  const mine = new Set((await db.select().from(groupCompletions).where(and(eq(groupCompletions.userId, user.id), inArray(groupCompletions.groupTaskId, list.map((x) => x.task.id))))).map((c) => c.groupTaskId));
  return list.map(({ task: t, groupName }) => { const at = zoned(user.timezone, t.dueAt); return { id: t.id, groupId: t.groupId, groupName, title: t.title, category: t.category, date: at.date, time: at.time, done: mine.has(t.id) }; });
}
