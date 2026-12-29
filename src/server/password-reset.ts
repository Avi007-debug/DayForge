import "server-only";
import { and, eq, gt, lt } from "drizzle-orm";
import { getDb, passwordResets, sessions, users, type DB } from "@/db";
import { startSession } from "./auth";
import { hashPassword, randomToken, sha256 } from "./crypto";
import { HttpError } from "./http";
import { sendMail } from "./mail";

const MINUTES = 30;

/** Emails a link if the address has an account. Says nothing to the caller either way. */
export async function sendReset(email: string) {
  const db = await getDb();
  const [u] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (!u) return;
  const token = randomToken();
  await db.delete(passwordResets).where(lt(passwordResets.expiresAt, new Date()));
  await db.insert(passwordResets).values({ id: sha256(token), userId: u.id, expiresAt: new Date(Date.now() + MINUTES * 60_000) });
  // After the # so that the token never reaches a server log or another site.
  const link = `${process.env.APP_URL || "http://localhost:3000"}/reset#${token}`;
  await sendMail(email, "Reset your DayForge password",
    `Someone asked to reset the password of your DayForge account.\n\nChoose a new one here within ${MINUTES} minutes:\n${link}\n\nIf it wasn't you, ignore this email. Your password stays the same.`,
    `<div style="font:16px/1.5 system-ui,sans-serif;color:#252329;max-width:30rem"><p>Someone asked to reset the password of your DayForge account.</p><p><a href="${link}" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#c23457;color:#fff;font-weight:600;text-decoration:none">Choose a new password</a></p><p>The link works once, for ${MINUTES} minutes.</p><p style="color:#6d6570">If it wasn't you, ignore this email. Your password stays the same.</p></div>`);
}

export async function resetPassword(token: string, password: string) {
  const db = await getDb();
  const passwordHash = await hashPassword(password);
  const userId = await db.transaction(async (raw) => {
    const tx = raw as unknown as DB;
    const [r] = await tx.delete(passwordResets).where(and(eq(passwordResets.id, sha256(token)), gt(passwordResets.expiresAt, new Date()))).returning();
    if (!r) throw new HttpError(400, "This link has expired or was already used. Ask for a new one.");
    await tx.update(users).set({ passwordHash }).where(eq(users.id, r.userId));
    // Whoever knew the old password is signed out everywhere, and other links stop working.
    await tx.delete(passwordResets).where(eq(passwordResets.userId, r.userId));
    await tx.delete(sessions).where(eq(sessions.userId, r.userId));
    return r.userId;
  });
  await startSession(userId);
}
