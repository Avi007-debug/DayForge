import type { Segment } from "@/lib/types";

/** Sorted, merged, non-overlapping copy. */
export function normalize(segs: Segment[]): Segment[] {
  const sorted = segs.map(([a, b]): Segment => (a <= b ? [a, b] : [b, a])).sort((x, y) => x[0] - y[0]);
  const out: Segment[] = [];
  for (const [a, b] of sorted) {
    const last = out.at(-1);
    if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}
export const size = (segs: Segment[]) => normalize(segs).reduce((n, [a, b]) => n + b - a + 1, 0);
export const union = (a: Segment[], b: Segment[]) => normalize([...a, ...b]);

export function subtract(from: Segment[], remove: Segment[]): Segment[] {
  let out = normalize(from);
  for (const [ra, rb] of normalize(remove)) {
    out = out.flatMap(([a, b]): Segment[] => {
      if (rb < a || ra > b) return [[a, b]];
      const rest: Segment[] = [];
      if (a < ra) rest.push([a, ra - 1]);
      if (b > rb) rest.push([rb + 1, b]);
      return rest;
    });
  }
  return out;
}

/** The first `n` numbers, and what is left. */
export function take(segs: Segment[], n: number): [taken: Segment[], rest: Segment[]] {
  const taken: Segment[] = [];
  const rest: Segment[] = [];
  for (const [a, b] of normalize(segs)) {
    const len = b - a + 1;
    if (n >= len) { taken.push([a, b]); n -= len; }
    else if (n > 0) { taken.push([a, a + n - 1]); rest.push([a + n, b]); n = 0; }
    else rest.push([a, b]);
  }
  return [taken, rest];
}

export const formatSegments = (segs: Segment[]) =>
  normalize(segs).map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(", ");
