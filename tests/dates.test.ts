import { expect, it } from "vitest";
import { addDays, formatDate, formatDay, parseDay, toInstant, zoned } from "@/lib/dates";
it("round-trips wall clock and instant", () => {
  expect(toInstant("2026-12-28", "07:00", "Asia/Kolkata").toISOString()).toBe("2026-12-28T01:30:00.000Z");
  expect(toInstant("2026-07-01", "09:00", "America/New_York").toISOString()).toBe("2026-07-01T13:00:00.000Z");
  expect(toInstant("2026-11-01", "09:00", "America/New_York").toISOString()).toBe("2026-11-01T14:00:00.000Z");
  expect(zoned("Asia/Kolkata", new Date("2026-12-28T20:00:00Z"))).toEqual({ date: "2026-12-29", time: "01:30" });
  expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
});
it("writes and reads dd/mm/yy", () => {
  expect([formatDay("2027-01-05"), formatDate("2026-12-30"), formatDate("2026-12-30", "long")]).toEqual(["05/01/27", "Wed, 30/12/26", "Wednesday, 30/12/26"]);
  expect(["05/01/27", "5-1-2027", "050127", "5 1 27", "31/02/27", "12/30/26", "5/1", "soon"].map(parseDay)).toEqual(["2027-01-05", "2027-01-05", "2027-01-05", "2027-01-05", null, null, null, null]);
});
