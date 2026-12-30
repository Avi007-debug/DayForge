import { expect, it } from "vitest";
import { parseQuickAdd } from "@/server/quick-add";
import { findDate } from "@/server/planner/interpret";
import { formatCtc } from "@/lib/ctc";
const now = { date: "2026-12-28", time: "10:00" };
it("reads quick-add sentences", () => {
  expect(parseQuickAdd("Complete 5 CSES questions tomorrow at 7 PM.", now)).toMatchObject({ title: "Complete 5 CSES questions", date: "2026-12-29", startTime: "19:00", category: "dsa" });
  expect(parseQuickAdd("Gym every day at 6am for 45 min", now)).toMatchObject({ title: "Gym", startTime: "06:00", durationMinutes: 45, recurrence: { freq: "daily" } });
  expect(parseQuickAdd("Mock interview Friday 3pm to 4:30pm !high", now)).toMatchObject({ title: "Mock interview", date: "2027-01-01", startTime: "15:00", durationMinutes: 90, priority: "high" });
  expect(parseQuickAdd("Submit report 10/01/27 at 5pm", now)).toMatchObject({ title: "Submit report", date: "2027-01-10", startTime: "17:00" });
  expect(findDate("by 05/02/27", now.date)).toBe("2027-02-05");
  expect(parseQuickAdd("Read chapter 4", now)).toMatchObject({ title: "Read chapter 4", date: "2026-12-28", startTime: null });
});
it("formats packages", () => { expect(["20", "30 lpa", "₹50 LPA", "1.2 cr", "$150k"].map(formatCtc)).toEqual(["₹20 LPA", "₹30 LPA", "₹50 LPA", "₹1.2 Cr", "$150k"]); });
