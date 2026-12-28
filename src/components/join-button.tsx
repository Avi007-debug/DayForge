"use client";
import { useState } from "react";
import { request } from "@/lib/client";
import { Button } from "./ui";
export function JoinButton({ code }: { code: string }) {
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  return <>{error && <p role="alert" className="mb-3 font-medium text-danger">{error}</p>}<Button busy={busy} onClick={async () => { setBusy(true); try { const g = await request<{ id: string }>("/api/groups/join", "POST", { code }); window.location.href = `/groups/${g.id}`; } catch (e) { setError((e as Error).message); setBusy(false); } }}>Join group</Button></>;
}
