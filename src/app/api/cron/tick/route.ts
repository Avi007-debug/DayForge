import { NextResponse, type NextRequest } from "next/server";
import { safeEqual } from "@/server/crypto";
import { tick } from "@/server/scheduler";
export const maxDuration = 60;
async function run(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !safeEqual(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json(await tick());
}
export { run as GET, run as POST };
