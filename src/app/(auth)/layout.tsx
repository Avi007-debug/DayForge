import { redirect } from "next/navigation";
import { Logo } from "@/components/logo";
import { currentUser } from "@/server/auth";
export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  if (await currentUser()) redirect("/");
  return <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-5 py-10"><Logo className="h-14" /><p className="mt-3 mb-8 text-muted">Plan with purpose. Execute with discipline.</p>{children}</main>;
}
