import { redirect } from "next/navigation";
import { Onboarding } from "@/components/onboarding";
import { currentUser } from "@/server/auth";
export const metadata = { title: "Set up" };
export default async function Page() {
  const u = await currentUser();
  if (!u) redirect("/login");
  if (u.onboardedAt) redirect("/");
  return <Onboarding name={u.name.split(" ")[0]} />;
}
