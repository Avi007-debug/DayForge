import { redirect } from "next/navigation";
import { Footer } from "@/components/footer";
import { Logo } from "@/components/logo";
import { currentUser } from "@/server/auth";
export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  if (await currentUser()) redirect("/");
  return <div className="flex min-h-dvh flex-col"><main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-5 py-10"><Logo className="h-14" /><p className="mt-3 mb-8 text-muted">Plan with purpose. Execute with discipline.</p>{children}</main><Footer className="mx-auto w-full max-w-sm px-5 sm:max-w-3xl" /></div>;
}
