import { eq } from "drizzle-orm";
import { z } from "zod";
import { alarms, getDb, users } from "@/db";
import { allow } from "@/server/auth";
import { hmac, safeEqual } from "@/server/crypto";
import { randomInt } from "node:crypto";
import { api, HttpError } from "@/server/http";
import { phoneReady, placeCall } from "@/server/phone";

/** Step 1: with consent, call the number and read out a code. */
export const POST = api(z.object({
  phone: z.string().trim().regex(/^\+[1-9]\d{7,14}$/, "Use the international format, for example +919876543210."),
  consent: z.literal(true, "Confirm that you agree to receive automated calls."),
}), async ({ user, body }) => {
  if (!phoneReady()) throw new HttpError(400, "Phone calls aren't set up on this server.");
  if (!(await allow(`phone:${user.id}`, 3, 3600)) || !(await allow(`phone:${body.phone}`, 3, 3600))) throw new HttpError(429, "Too many calls requested. Try again in an hour.");
  const code = String(randomInt(100000, 1000000));
  await (await getDb()).update(users).set({ phone: body.phone, phoneVerifiedAt: null, phoneConsentAt: new Date(), phoneCodeHash: hmac(`${user.id}:${code}`), phoneCodeExpiresAt: new Date(Date.now() + 600_000) }).where(eq(users.id, user.id));
  try { await placeCall(body.phone, `Your DayForge code is ${code.split("").join(", ")}.`); } catch { throw new HttpError(502, "The call could not be placed. Check the number and try again."); }
});
/** Step 2: confirm the code. */
export const PUT = api(z.object({ code: z.string().trim() }), async ({ user, body }) => {
  if (!(await allow(`phone-code:${user.id}`, 5, 600))) throw new HttpError(429, "Too many attempts. Request a new code in 10 minutes.");
  if (!user.phoneCodeHash || !user.phoneCodeExpiresAt || user.phoneCodeExpiresAt < new Date() || !safeEqual(hmac(`${user.id}:${body.code}`), user.phoneCodeHash)) throw new HttpError(400, "That code is wrong or has expired.");
  await (await getDb()).update(users).set({ phoneVerifiedAt: new Date(), phoneCodeHash: null }).where(eq(users.id, user.id));
});
/** Withdraws consent and forgets the number. */
export const DELETE = api(null, async ({ user }) => {
  const db = await getDb();
  await db.update(users).set({ phone: null, phoneVerifiedAt: null, phoneConsentAt: null, phoneCodeHash: null }).where(eq(users.id, user.id));
  await db.update(alarms).set({ phoneCall: false }).where(eq(alarms.userId, user.id));
});
