import { after } from "next/server";
import { z } from "zod";
import { allow } from "@/server/auth";
import { clientIp, HttpError, publicApi } from "@/server/http";
import { mailReady } from "@/server/mail";
import { sendReset } from "@/server/password-reset";

const schema = z.object({ email: z.email("Enter a valid email address.").max(200).transform((e) => e.toLowerCase()) });
export const POST = publicApi(schema, async ({ req, body }) => {
  if (!mailReady()) throw new HttpError(503, "Password emails aren't set up on this site yet.");
  if (!(await allow(`forgot:${clientIp(req)}`, 20, 3600))) throw new HttpError(429, "Too many requests from this network. Try again in an hour.");
  // Over the limit for one address looks like success, so it doesn't reveal anything.
  if (!(await allow(`forgot:${body.email}`, 3, 3600))) return;
  // Sent after the answer, so that response time doesn't show which addresses have accounts.
  after(() => sendReset(body.email).catch((e) => console.error("Reset email failed", (e as Error).message)));
});
