import { redirect } from "next/navigation";
import { Shell } from "@/components/shell/shell";
import { currentUser } from "@/server/auth";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (!user.onboardedAt) redirect("/onboarding");
  return <Shell>{children}</Shell>;
}
