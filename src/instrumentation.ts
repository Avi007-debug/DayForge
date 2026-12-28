/** Long-running servers schedule reminders themselves. On Vercel, call /api/cron/tick every minute instead. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && !process.env.VERCEL && process.env.DISABLE_SCHEDULER !== "1") {
    (await import("./server/scheduler")).startScheduler();
  }
}
