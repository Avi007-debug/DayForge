import { z } from "zod";

/** When something happened, for changes sent late by a device that was offline. */
export const zAt = z.iso.datetime().optional();
/** The device's time if it is believable, otherwise now. */
export function happenedAt(at: string | undefined, maxAgeDays = 7) {
  const now = Date.now();
  const t = at ? Date.parse(at) : now;
  return new Date(t <= now && t > now - maxAgeDays * 864e5 ? t : now);
}
