import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import * as webpush from "web-push";
import { getDb, notifications, pushSubscriptions, users } from "@/db";

export interface Message {
  kind: "task" | "quote" | "group" | "alarm";
  title: string; body: string; url?: string;
  /** Replaces an earlier notification with the same tag. */
  tag?: string; alarmId?: string; taskId?: string;
  /** A repeat of an alarm that is still ringing. */
  again?: boolean;
}
export const pushReady = () => !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);

/** Only real push services, so a stored endpoint can't be used to make the server call arbitrary hosts. */
export function isPushEndpoint(url: string) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && /(^|\.)(googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)$/.test(u.hostname);
  } catch { return false; }
}

export async function pushTo(userId: string, message: Message) {
  if (!pushReady()) return 0;
  const db = await getDb();
  const subs = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:admin@example.com", process.env.VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  const gone: string[] = [];
  const sent = await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(message),
        { TTL: message.again ? 30 : message.kind === "alarm" ? 600 : 3600, urgency: message.kind === "alarm" ? "high" : "normal", timeout: 10_000 });
      return 1;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) gone.push(s.endpoint);
      else console.error("Push failed", code ?? (e as Error).message);
      return 0;
    }
  }));
  if (gone.length) await db.delete(pushSubscriptions).where(inArray(pushSubscriptions.endpoint, gone));
  return sent.reduce<number>((a, b) => a + b, 0);
}

/** Records an in-app notification and pushes it to the user's devices, respecting their preferences. */
export async function notify(userId: string, message: Message) {
  const db = await getDb();
  const [u] = await db.select({ prefs: users.notificationPrefs }).from(users).where(and(eq(users.id, userId)));
  if (!u || (message.kind === "task" && !u.prefs.tasks) || (message.kind === "group" && !u.prefs.groups)) return;
  await db.insert(notifications).values({ userId, kind: message.kind, title: message.title, body: message.body, url: message.url ?? "/" });
  if (u.prefs.push) await pushTo(userId, message);
}
