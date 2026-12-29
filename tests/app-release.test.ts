import { expect, test } from "vitest";
import { isNewer } from "@/lib/app-release";
test("versions compare by number, not by letter", () => {
  expect(isNewer("1.10", "1.9")).toBe(true);
  expect(isNewer("1.1", "1.0")).toBe(true);
  expect(isNewer("2.0", "1.9.9")).toBe(true);
  expect(isNewer("1.0", "1.0")).toBe(false);
  expect(isNewer("1.0", "1.0.1")).toBe(false);
  expect(isNewer("1.0", "1.1")).toBe(false);
});
