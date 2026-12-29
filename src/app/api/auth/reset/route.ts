import { z } from "zod";
import { allow } from "@/server/auth";
import { clientIp, HttpError, publicApi } from "@/server/http";
import { resetPassword } from "@/server/password-reset";

const schema = z.object({ token: z.string().min(20, "This link is incomplete. Open it from the email again.").max(100), password: z.string().min(8, "Use at least 8 characters.").max(200) });
export const POST = publicApi(schema, async ({ req, body }) => {
  if (!(await allow(`reset:${clientIp(req)}`, 30, 3600))) throw new HttpError(429, "Too many attempts. Try again in an hour.");
  await resetPassword(body.token, body.password);
});
