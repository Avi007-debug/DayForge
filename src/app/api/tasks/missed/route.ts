import { api } from "@/server/http";
import { missedSchema, settleMissed } from "@/server/missed";
export const POST = api(missedSchema, async ({ user, body }) => settleMissed(user, body));
