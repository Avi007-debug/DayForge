import Link from "next/link";
import { redirect } from "next/navigation";
import { JoinButton } from "@/components/join-button";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui";
import { plural } from "@/lib/utils";
import { currentUser } from "@/server/auth";
import { findInvite } from "@/server/groups";
export const metadata = { title: "Join a group" };
export default async function Join({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const user = await currentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/join/${code}`)}`);
  const g = await findInvite(decodeURIComponent(code)).catch(() => null);
  return <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5"><Logo className="h-11" />
    {g ? <><h1 className="mt-8">Join {g.name}?</h1>{g.description && <p className="mt-2">{g.description}</p>}<p className="mt-2 mb-6 text-muted">{plural(g.members, "member")}. They&apos;ll see your name and the shared tasks you finish, plus your daily task count and streak unless you turn that off in Settings. Once you join, you can also choose to show them your own tasks and sprint.</p><JoinButton code={decodeURIComponent(code)} /></>
      : <><h1 className="mt-8">This invite link no longer works</h1><p className="mt-2 mb-6 text-muted">Ask someone in the group for a new one.</p><Button asChild variant="outline"><Link href="/groups">Go to your groups</Link></Button></>}</main>;
}
