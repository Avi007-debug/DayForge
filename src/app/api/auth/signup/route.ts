import { z } from "zod";
import { getDb, users } from "@/db";
import { isTimezone } from "@/lib/dates";
import { allow, newUserDefaults, startSession } from "@/server/auth";
import { hashPassword } from "@/server/crypto";
import { clientIp, HttpError, publicApi } from "@/server/http";

const schema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(60),
  email: z.email("Enter a valid email address.").max(200).transform((e) => e.toLowerCase()),
  password: z.string().min(8, "Use at least 8 characters.").max(200),
  timezone: z.string().refine(isTimezone).catch("Asia/Kolkata"),
});
export const POST = publicApi(schema, async ({ req, body }) => {
  if (!(await allow(`signup:${clientIp(req)}`, 20, 3600))) throw new HttpError(429, "Too many sign-ups from this network. Try again in an hour.");
  const { password, ...rest } = body;
  const [u] = await (await getDb()).insert(users).values({ ...rest, ...newUserDefaults, passwordHash: await hashPassword(password) }).onConflictDoNothing().returning();
  if (!u) throw new HttpError(409, "An account with this email already exists. Sign in instead.");
  await startSession(u.id);
});
