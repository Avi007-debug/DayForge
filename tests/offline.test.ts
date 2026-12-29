import { describe, expect, it } from "vitest";
import { applyChange, asChange, rollOver, type Change, type Json } from "@/lib/offline-changes";

const A = "aaaaaaaa-0000-4000-8000-000000000001", B = "bbbbbbbb-0000-4000-8000-000000000002";
const now = "2026-12-28T10:00:00.000Z";
const task = (id: string, date = "2026-12-28", more: Json = {}): Json => ({ id, title: "T", date, startTime: null, durationMinutes: 30, completedAt: null, seriesId: null, spentSeconds: 0, category: "dsa", subtasks: [{ id: `${id}-s`, title: "s", done: false }], ...more });
const overview = () => ({ today: "2026-12-28", tasks: [task(A)], overdue: [task(B, "2026-12-27")], shared: [], sprint: null });
const change = (url: string, method: string, body?: Json) => asChange(url, method, body, now, B)!;

describe("changes that can wait for a connection", () => {
  it("covers one-time task and timer changes only", () => {
    expect(change(`/api/tasks/${A}/complete`, "POST", { done: true })).toMatchObject({ kind: "complete", id: A, body: { done: true, at: now } });
    expect(change("/api/tasks", "POST", { title: "New", date: "2026-12-28" })).toMatchObject({ kind: "create", body: { id: B } });
    expect(change(`/api/tasks/${A}?scope=one`, "DELETE")).toMatchObject({ kind: "delete", id: A });
    for (const [url, method, body] of [["/api/tasks", "POST", { title: "x", recurrence: { freq: "daily" } }], [`/api/tasks/${A}`, "PATCH", { scope: "following" }], [`/api/tasks/${A}?scope=following`, "DELETE", undefined], ["/api/tasks/quick", "POST", { text: "x" }], ["/api/me", "PATCH", { name: "x" }]] as const) expect(change(url, method, body)).toBeNull();
  });
  it("shows them in every saved list", () => {
    const run = (c: Change, key = "/api/overview", v: Json = overview()) => applyChange(key, v, c, task(c.kind === "create" ? B : A)) as Json;
    expect(run(change(`/api/tasks/${A}/complete`, "POST", { done: true })).tasks[0].completedAt).toBe(now);
    expect(run(change(`/api/tasks/${A}`, "DELETE")).tasks).toEqual([]);
    const moved = change(`/api/tasks/${A}`, "PATCH", { title: "Moved", date: "2026-12-30" });
    expect(run(moved).tasks).toEqual([]);
    expect(run(moved, "/api/tasks?from=2026-12-28&to=2027-01-03", { tasks: [task(A)], shared: [] }).tasks).toMatchObject([{ id: A, title: "Moved", date: "2026-12-30" }]);
    expect(run(change("/api/tasks", "POST", { title: "Early", date: "2026-12-28", startTime: "07:00" })).tasks.map((t: Json) => t.title)).toEqual(["Early", "T"]);
    const sprint = run(change(`/api/tasks/${A}/complete`, "POST", { done: true }), "/api/sprints", { active: { completedTasks: 0, progress: 0, tasks: [task(A), task(B)] }, past: [] });
    expect(sprint.active).toMatchObject({ completedTasks: 1, progress: 50 });
    expect(run(change("/api/focus", "POST", { taskId: A }), "/api/focus", { running: null }).running).toMatchObject({ taskId: A, startedAt: now });
  });
  it("starts a new day from saved days", () => {
    const next = rollOver(overview(), "2026-12-29", [task("c", "2026-12-29"), task(A)]);
    expect(next.tasks.map((t: Json) => t.id)).toEqual(["c"]);
    expect(next.overdue.map((t: Json) => t.id).sort()).toEqual([A, B]);
  });
});
