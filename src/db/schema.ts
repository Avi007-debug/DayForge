import { sql } from "drizzle-orm";
import {
  boolean, date, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid,
} from "drizzle-orm/pg-core";
import type { AlarmPrefs, NotificationPrefs, ProviderId, QuotePrefs, Segment, SprintConstraints } from "@/lib/types";

// Row-level security is enabled with no policies on every table. The server connects as the owner,
// which bypasses RLS; Supabase's public Data API (anon key) therefore sees nothing.
const id = () => uuid("id").primaryKey().defaultRandom();
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const createdAt = () => ts("created_at").notNull().defaultNow();

/** Accounts, with each person's settings. */
export const users = pgTable("users", {
  id: id(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash"),
  timezone: text("timezone").notNull().default("Asia/Kolkata"),
  targetCtc: text("target_ctc"),
  careerGoal: text("career_goal"),
  onboardedAt: ts("onboarded_at"),
  theme: text("theme", { enum: ["light", "dark", "system"] }).notNull().default("system"),
  sprintDays: integer("sprint_days").notNull().default(14),
  dailyLimitMinutes: integer("daily_limit_minutes").notNull().default(180),
  /** Weekdays (0 = Sunday) on which nothing is planned. */
  offWeekdays: jsonb("off_weekdays").$type<number[]>().notNull().default([]),
  calendarView: text("calendar_view", { enum: ["day", "week", "month", "agenda"] }).notNull().default("week"),
  weekStart: integer("week_start").notNull().default(1),
  shareProgress: boolean("share_progress").notNull().default(true),
  quotePrefs: jsonb("quote_prefs").$type<QuotePrefs>().notNull(),
  notificationPrefs: jsonb("notification_prefs").$type<NotificationPrefs>().notNull(),
  alarmPrefs: jsonb("alarm_prefs").$type<AlarmPrefs>().notNull(),
  phone: text("phone"),
  phoneVerifiedAt: ts("phone_verified_at"),
  phoneConsentAt: ts("phone_consent_at"),
  phoneCodeHash: text("phone_code_hash"),
  phoneCodeExpiresAt: ts("phone_code_expires_at"),
  createdAt: createdAt(),
}).enableRLS();

/** Signed-in browsers and phones. */
export const sessions = pgTable("sessions", {
  /** SHA-256 of the cookie token, so a leaked table does not leak sessions. */
  id: text("id").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: ts("expires_at").notNull(),
}, (t) => [index().on(t.userId)]).enableRLS();

/** Links from "Forgot password?" emails. Only the hash is stored, and each works once. */
export const passwordResets = pgTable("password_resets", {
  id: text("id").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: ts("expires_at").notNull(),
}, (t) => [index().on(t.userId)]).enableRLS();

/** Counts recent attempts, such as sign-ins, to slow down abuse. */
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  resetAt: ts("reset_at").notNull(),
}).enableRLS();

/** Each person's AI settings and their own keys. */
export const aiConfigs = pgTable("ai_configs", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  enabled: boolean("enabled").notNull().default(true),
  order: jsonb("provider_order").$type<ProviderId[]>().notNull(),
  models: jsonb("models").$type<Partial<Record<ProviderId, string>>>().notNull().default({}),
  /** AES-256-GCM ciphertexts. */
  keys: jsonb("encrypted_keys").$type<Partial<Record<ProviderId, string>>>().notNull().default({}),
}).enableRLS();

/** Sprints and their planning rules. */
export const sprints = pgTable("sprints", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  startDate: date("start_date").notNull(),
  days: integer("days").notNull(),
  blockCount: integer("block_count").notNull(),
  constraints: jsonb("constraints").$type<SprintConstraints>().notNull(),
  prompts: jsonb("prompts").$type<string[]>().notNull().default([]),
  status: text("status", { enum: ["active", "closed"] }).notNull().default("active"),
  /** Bumped on every change so that a stale preview cannot be applied. */
  revision: integer("revision").notNull().default(1),
  createdAt: createdAt(),
}, (t) => [index().on(t.userId, t.status)]).enableRLS();

/** The work in a sprint, such as "CSES 1 to 40", before it is split over days. */
export const sprintItems = pgTable("sprint_items", {
  id: id(),
  sprintId: uuid("sprint_id").notNull().references(() => sprints.id, { onDelete: "cascade" }),
  key: text("key").notNull(),
  title: text("title").notNull(),
  /** Long form for the main task, e.g. "Binary Search Revision". */
  longTitle: text("long_title").notNull(),
  category: text("category").notNull(),
  kind: text("kind", { enum: ["range", "count", "topic", "single"] }).notNull(),
  segments: jsonb("segments").$type<Segment[]>(),
  count: integer("count"),
  unit: text("unit"),
  minutesPerUnit: integer("minutes_per_unit").notNull(),
  priority: text("priority", { enum: ["low", "medium", "high"] }).notNull().default("medium"),
  deadline: date("deadline"),
  dependsOn: text("depends_on"),
  spillover: boolean("spillover").notNull().default(false),
  position: integer("position").notNull(),
}, (t) => [uniqueIndex().on(t.sprintId, t.key)]).enableRLS();

/** Plan previews that haven't been applied yet. */
export const sprintDrafts = pgTable("sprint_drafts", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  sprintId: uuid("sprint_id").references(() => sprints.id, { onDelete: "cascade" }),
  revision: integer("revision"),
  plan: jsonb("plan").notNull(),
  createdAt: createdAt(),
}, (t) => [index().on(t.userId)]).enableRLS();

/** Repeating tasks: the rule that creates each day's task. */
export const taskSeries = pgTable("task_series", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  freq: text("freq", { enum: ["daily", "weekly"] }).notNull(),
  weekdays: jsonb("weekdays").$type<number[]>().notNull().default([]),
  startDate: date("start_date").notNull(),
  until: date("until"),
  /** Occurrences exist up to this date. Later ones are created when someone looks that far ahead. */
  generatedThrough: date("generated_through").notNull(),
  template: jsonb("template").notNull(),
}, (t) => [index().on(t.userId)]).enableRLS();

/** Tasks, both planned by a sprint and added by hand. */
export const tasks = pgTable("tasks", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  notes: text("notes").notNull().default(""),
  category: text("category").notNull().default("misc"),
  priority: text("priority", { enum: ["low", "medium", "high"] }).notNull().default("medium"),
  /** Wall-clock date and time in the user's timezone. */
  date: date("date").notNull(),
  startTime: text("start_time"),
  durationMinutes: integer("duration_minutes").notNull().default(30),
  completedAt: ts("completed_at"),
  /** Minutes before the start; null means no reminder. Untimed tasks use 09:00. */
  reminderMinutes: integer("reminder_minutes"),
  seriesId: uuid("series_id").references(() => taskSeries.id, { onDelete: "cascade" }),
  sprintId: uuid("sprint_id").references(() => sprints.id, { onDelete: "cascade" }),
  sprintItemKey: text("sprint_item_key"),
  block: integer("block"),
  segments: jsonb("segments").$type<Segment[]>(),
  units: integer("units"),
  /** Edited by hand: AI rebalancing leaves it alone. */
  locked: boolean("locked").notNull().default(false),
  /** Moved into a later sprint; hidden from the calendar. */
  spilledAt: ts("spilled_at"),
  createdAt: createdAt(),
}, (t) => [index().on(t.userId, t.date), index().on(t.sprintId), uniqueIndex().on(t.seriesId, t.date)]).enableRLS();

/** Checklist lines inside a task. */
export const subtasks = pgTable("subtasks", {
  id: id(),
  taskId: uuid("task_id").notNull().references(() => tasks.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  done: boolean("done").notNull().default(false),
  position: integer("position").notNull().default(0),
}, (t) => [index().on(t.taskId)]).enableRLS();

/** Completion history. Survives task deletion so streaks stay honest. */
export const completions = pgTable("completions", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  taskId: uuid("task_id"),
  title: text("title").notNull(),
  category: text("category").notNull(),
  minutes: integer("minutes").notNull(),
  /** Time measured with the focus timer, if it was used. */
  actualMinutes: integer("actual_minutes"),
  /** For sprint work: which item, and how many units, so that later plans can use the real pace. */
  paceKey: text("pace_key"),
  units: integer("units"),
  localDate: date("local_date").notNull(),
  createdAt: createdAt(),
}, (t) => [index().on(t.userId, t.localDate), uniqueIndex().on(t.userId, t.taskId)]).enableRLS();

/** Focus timer. The session without an end is the one running now. */
export const focusSessions = pgTable("focus_sessions", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  taskId: uuid("task_id").references(() => tasks.id, { onDelete: "set null" }),
  startedAt: ts("started_at").notNull(),
  endedAt: ts("ended_at"),
  seconds: integer("seconds").notNull().default(0),
  localDate: date("local_date").notNull(),
}, (t) => [index().on(t.userId, t.localDate), index().on(t.taskId), uniqueIndex("focus_sessions_running_index").on(t.userId).where(sql`${t.endedAt} is null`)]).enableRLS();

/** When to remind someone about a task. */
export const reminders = pgTable("reminders", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  taskId: uuid("task_id").notNull().references(() => tasks.id, { onDelete: "cascade" }),
  fireAt: ts("fire_at").notNull(),
  sentAt: ts("sent_at"),
}, (t) => [uniqueIndex().on(t.taskId), index().on(t.sentAt, t.fireAt)]).enableRLS();

/** Alarms and standalone reminders. */
export const alarms = pgTable("alarms", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  /** "alarm" rings until dismissed; "reminder" only notifies. */
  kind: text("kind", { enum: ["alarm", "reminder"] }).notNull(),
  time: text("time").notNull(),
  /** Weekdays to repeat on; empty means once. */
  repeat: jsonb("repeat").$type<number[]>().notNull().default([]),
  sound: text("sound").notNull().default("anvil"),
  volume: integer("volume").notNull().default(80),
  snoozeMinutes: integer("snooze_minutes").notNull().default(5),
  phoneCall: boolean("phone_call").notNull().default(false),
  enabled: boolean("enabled").notNull().default(true),
  nextFireAt: ts("next_fire_at"),
  /** Set when it fires, cleared on dismiss or snooze. */
  ringingSince: ts("ringing_since"),
  createdAt: createdAt(),
}, (t) => [index().on(t.userId), index().on(t.enabled, t.nextFireAt)]).enableRLS();

/** The in-app notification list. */
export const notifications = pgTable("notifications", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: ["task", "quote", "group", "alarm"] }).notNull(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  url: text("url").notNull().default("/"),
  readAt: ts("read_at"),
  createdAt: createdAt(),
}, (t) => [index().on(t.userId, t.createdAt)]).enableRLS();

/** Browsers that receive push notifications. */
export const pushSubscriptions = pgTable("push_subscriptions", {
  endpoint: text("endpoint").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  createdAt: createdAt(),
}, (t) => [index().on(t.userId)]).enableRLS();

/** One row per message sent. The unique slot stops two schedulers sending the same one. */
export const quotes = pgTable("quotes", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  localDate: date("local_date").notNull(),
  slot: text("slot").notNull(),
  text: text("text").notNull(),
  source: text("source").notNull(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex().on(t.userId, t.localDate, t.slot)]).enableRLS();

/** Accountability groups. */
export const groups = pgTable("groups", {
  id: id(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  inviteCode: text("invite_code").notNull().unique(),
  timezone: text("timezone").notNull(),
  createdAt: createdAt(),
}).enableRLS();

/** Who is in which group, and what they share there. */
export const groupMembers = pgTable("group_members", {
  groupId: uuid("group_id").notNull().references(() => groups.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: text("role", { enum: ["owner", "admin", "member"] }).notNull(),
  notifyCompletions: boolean("notify_completions").notNull().default(true),
  notifyReminders: boolean("notify_reminders").notNull().default(true),
  /** Opt-in, per group: members may read this person's own tasks or sprint, never change them. */
  shareTasks: boolean("share_tasks").notNull().default(false),
  shareSprint: boolean("share_sprint").notNull().default(false),
  /** Opt-in: this person's finished time and task count appear on the group's weekly leaderboard. */
  shareWeek: boolean("share_week").notNull().default(false),
  joinedAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.groupId, t.userId] }), index().on(t.userId)]).enableRLS();

/** Tasks set for a whole group. */
export const groupTasks = pgTable("group_tasks", {
  id: id(),
  groupId: uuid("group_id").notNull().references(() => groups.id, { onDelete: "cascade" }),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  category: text("category").notNull().default("misc"),
  dueAt: ts("due_at").notNull(),
  remindAt: ts("remind_at"),
  remindedAt: ts("reminded_at"),
  createdAt: createdAt(),
}, (t) => [index().on(t.groupId, t.dueAt)]).enableRLS();

/** Who has finished which group task. */
export const groupCompletions = pgTable("group_completions", {
  groupTaskId: uuid("group_task_id").notNull().references(() => groupTasks.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  completedAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.groupTaskId, t.userId] })]).enableRLS();

/** The group's activity feed. */
export const groupActivity = pgTable("group_activity", {
  id: id(),
  groupId: uuid("group_id").notNull().references(() => groups.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  text: text("text").notNull(),
  createdAt: createdAt(),
}, (t) => [index().on(t.groupId, t.createdAt)]).enableRLS();
