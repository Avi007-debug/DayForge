import { nudge } from "@/server/groups";
import { api } from "@/server/http";
/** Reminds a member who shares their work about what is still open today. */
export const POST = api(null, async ({ user, params }) => nudge(user, params.id, params.userId));
