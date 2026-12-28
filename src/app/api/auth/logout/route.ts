import { endSession } from "@/server/auth";
import { publicApi } from "@/server/http";
export const POST = publicApi(null, async () => { await endSession(); });
