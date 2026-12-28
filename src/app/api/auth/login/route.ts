import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, users } from "@/db";
import { allow, startSession } from "@/server/auth";
import { hashPassword, verifyPassword } from "@/server/crypto";
import { clientIp, HttpError, publicApi } from "@/server/http";

const schema = z.object({ email: z.string().trim().max(200).transform((e) => e.toLowerCase()), password: z.string().max(200) });
export const POST = publicApi(schema, async ({ req, body }) => {
  // The second limit holds even if someone rotates or fakes addresses.
  if (!(await allow(`login:${body.email}:${clientIp(req)}`, 10, 900)) || !(await allow(`login:${body.email}`, 60, 900))) throw new HttpError(429, "Too many attempts. Try again in 15 minutes.");
  const [u] = await (await getDb()).select().from(users).where(eq(users.email, body.email));
  // Hash even when there is no account, so response time doesn't reveal which emails exist.
  const ok = u?.passwordHash ? await verifyPassword(body.password, u.passwordHash) : (await hashPassword(body.password), false);
  if (!u || !ok) throw new HttpError(401, "Email or password is incorrect.");
  await startSession(u.id);
});
