import { redirect } from "next/navigation";
import { AuthFrame } from "@/components/auth-frame";
import { currentUser } from "@/server/auth";
export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  if (await currentUser()) redirect("/");
  return <AuthFrame>{children}</AuthFrame>;
}
