import { expect, it } from "vitest";
import { alike, nextReady, READY } from "@/server/quote-list";

it("has 100 different messages that name the package", () => {
  expect(new Set(READY.map((q) => q.text)).size).toBe(100);
  for (const q of READY) { expect(q.text).toContain("{ctc}"); expect(q.text.length).toBeLessThanOrEqual(160); }
  for (const [i, a] of READY.entries()) for (const b of READY.slice(i + 1)) expect(alike(a.text, b.text), `${a.text} / ${b.text}`).toBe(false);
});
it("repeats a message only after all 100, oldest first", () => {
  const history: string[] = [];
  for (let i = 0; i < 200; i++) { const q = nextReady("₹20 LPA", history); expect(q.text).toContain("₹20 LPA"); history.unshift(q.source); if (i % 3 === 0) history.unshift("gemini"); }
  const used = history.filter((s) => s !== "gemini").reverse();
  expect(new Set(used.slice(0, 100)).size).toBe(100);
  expect(used.slice(100)).toEqual(used.slice(0, 100));
});
