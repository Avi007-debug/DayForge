import { api } from "@/server/http";
import { weekReview } from "@/server/review";
import { localToday, zDate } from "@/server/tasks";
export type Review = Awaited<ReturnType<typeof weekReview>>;
/** The week that contains ?date=, or this week. */
export const GET = api(null, async ({ user, query }) => {
  const today = localToday(user);
  const date = query.get("date") ? zDate.parse(query.get("date")) : today;
  return weekReview(user, date > today ? today : date);
});
