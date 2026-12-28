"use client";
import { ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, Empty, ErrorNote, Field, Input, Loading, Modal, PageHeader } from "@/components/ui";
import { act, request, useApi } from "@/lib/client";
import { plural } from "@/lib/utils";

interface Row { id: string; name: string; description: string; role: string; members: number; openTasks: number }
export default function Groups() {
  const { data, error, mutate } = useApi<{ groups: Row[] }>("/api/groups");
  const [dialog, setDialog] = useState<"" | "new" | "join">("");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    const g = await act(() => request<{ id: string }>("/api/groups", "POST", { name: f.get("name"), description: f.get("description") }), "Group created");
    setBusy(false);
    if (g) router.push(`/groups/${g.id}`);
  }
  const join = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const v = String(new FormData(e.currentTarget).get("code")).trim(); router.push(`/join/${encodeURIComponent(v.split("/").filter(Boolean).pop() ?? "")}`); };
  const actions = <><Button variant="outline" onClick={() => setDialog("join")}>Join with a link</Button><Button onClick={() => setDialog("new")}><Plus /> New group</Button></>;
  return (
    <>
      <PageHeader title="Groups" sub="Share deadlines with friends and see who has finished.">{!!data?.groups.length && actions}</PageHeader>
      {!data ? error ? <ErrorNote error={error} retry={() => mutate()} /> : <Loading rows={3} /> : !data.groups.length ? <Empty title="You're not in a group yet" action={actions}>Create one and send the invite link, or join with a link from a friend.</Empty> : (
        <ul className="divide-y rounded-xl border bg-surface">{data.groups.map((g) => (
          <li key={g.id}><Link href={`/groups/${g.id}`} className="flex items-center gap-4 px-4 py-3.5 hover:bg-tint"><span className="min-w-0 flex-1"><span className="block font-semibold">{g.name}</span><span className="block truncate text-sm text-muted">{g.description || plural(g.members, "member")}</span></span><span className="text-sm text-muted">{g.openTasks ? `${g.openTasks} to do` : "Up to date"}</span><ChevronRight className="size-5 text-muted" /></Link></li>
        ))}</ul>)}
      <Modal open={dialog === "new"} onOpenChange={() => setDialog("")} title="New group" footer={<Button type="submit" form="new-group" busy={busy}>Create group</Button>}>
        <form id="new-group" onSubmit={create} className="space-y-4"><Field label="Name"><Input name="name" required maxLength={60} placeholder="DSA Grind" /></Field><Field label="Description (optional)"><Input name="description" maxLength={300} placeholder="Ten problems a day until placements" /></Field></form>
      </Modal>
      <Modal open={dialog === "join"} onOpenChange={() => setDialog("")} title="Join a group" footer={<Button type="submit" form="join-group">Continue</Button>}>
        <form id="join-group" onSubmit={join}><Field label="Invite link or code"><Input name="code" required /></Field></form>
      </Modal>
    </>
  );
}
