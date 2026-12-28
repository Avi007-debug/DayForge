import { allow } from "@/server/auth";
import { api, HttpError } from "@/server/http";
import { homeQuote } from "@/server/quotes";
export const GET = api(null, async ({ user }) => ({ quote: await homeQuote(user, false) }));
export const POST = api(null, async ({ user }) => {
  if (!(await allow(`quote:${user.id}`, 30, 3600))) throw new HttpError(429, "That's enough new messages for this hour.");
  return { quote: await homeQuote(user, true) };
});
