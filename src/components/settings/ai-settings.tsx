"use client";
import { ArrowDown, ArrowUp, Check, RefreshCw } from "lucide-react";
import { useState } from "react";
import { mutate } from "swr";
import type { AiSettings as Data } from "@/app/api/ai/route";
import type { Health } from "@/app/api/ai/health/[provider]/route";
import { act, request, useApi } from "@/lib/client";
import { PROVIDER_LABEL, type ProviderId } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button, ErrorNote, Input, Loading, Select, SwitchRow } from "../ui";

const KEY_URL = { gemini: "https://aistudio.google.com/apikey", groq: "https://console.groq.com/keys", openrouter: "https://openrouter.ai/keys" };
export function AiSettings() {
  const { data, error } = useApi<Data>("/api/ai", { revalidateOnFocus: false });
  if (!data) return error ? <ErrorNote error={error} /> : <Loading rows={3} />;
  const save = (patch: object, msg?: string) => act(() => request("/api/ai", "PATCH", patch), msg);
  const move = (i: number, by: number) => { const order = [...data.order]; [order[i], order[i + by]] = [order[i + by], order[i]]; void save({ order }); };
  return (
    <>
      <SwitchRow label="Use AI" hint="Reads sprint prompts and writes daily messages. When it's off or unavailable, the built-in planner does both." checked={data.enabled} onCheckedChange={(enabled) => save({ enabled })} />
      <p className="mt-3 mb-2 text-sm text-muted">Tried from top to bottom. The first one is your preferred provider.</p>
      <ol className={cn("divide-y rounded-xl border bg-surface", !data.enabled && "opacity-55")}>{data.order.map((id, i) => <Provider key={id} id={id} data={data} save={save} up={i > 0 ? () => move(i, -1) : undefined} down={i < data.order.length - 1 ? () => move(i, 1) : undefined} />)}
        <li className="px-4 py-3"><p className="font-semibold">Built-in planner</p><p className="text-sm text-muted">Always last. Works with no key and no connection to an AI service.</p></li></ol>
    </>
  );
}
function Provider({ id, data, save, up, down }: { id: ProviderId; data: Data; save: (p: object, m?: string) => Promise<unknown>; up?: () => void; down?: () => void }) {
  const key = data.keys[id];
  const url = `/api/ai/health/${id}`;
  const ready = id === "ollama" || key !== "none";
  const { data: health, isValidating } = useApi<Health>(ready ? url : null, { revalidateOnFocus: false, keepPreviousData: false });
  const [value, setValue] = useState("");
  const [editing, setEditing] = useState(false);
  const name = PROVIDER_LABEL[id];
  const saveKey = async (v: string | null) => { if (await save({ key: { provider: id, value: v } }, v ? "Key saved and encrypted" : "Key removed")) { setValue(""); setEditing(false); void mutate(url); } };
  return (
    <li className="px-4 py-3.5">
      <div className="flex items-center gap-1"><div className="min-w-0 flex-1"><p className="font-semibold">{name}{id === "ollama" && <span className="ml-2 text-sm font-normal text-muted">on this machine</span>}</p>
        <p className={cn("text-sm", health?.ok ? "font-medium text-success" : "text-muted")}>{!ready ? "No key yet" : isValidating ? "Checking…" : health?.ok ? <><Check className="mr-1 inline size-4" />Ready, {health.models.length} {health.models.length === 1 ? "model" : "models"}</> : health?.error ?? "Not checked"}</p></div>
        {ready && <Button size="icon" variant="ghost" aria-label={`Check ${name} again`} onClick={() => mutate(url)}><RefreshCw className={isValidating ? "animate-spin" : ""} /></Button>}
        <Button size="icon" variant="ghost" aria-label={`Move ${name} up`} disabled={!up} onClick={up}><ArrowUp /></Button><Button size="icon" variant="ghost" aria-label={`Move ${name} down`} disabled={!down} onClick={down}><ArrowDown /></Button></div>
      {health?.ok && <Select aria-label={`${name} model`} className="mt-2" value={data.models[id] ?? ""} onChange={(e) => save({ models: { [id]: e.target.value } }, "Model saved")}><option value="">Choose the best model automatically{id === "ollama" ? ` (${health.models[0].id})` : ""}</option>{health.models.map((m) => <option key={m.id} value={m.id}>{m.id}{m.note && id === "ollama" ? `, ${m.note}` : ""}{m.fits === false ? ", may be too large for this machine" : ""}</option>)}</Select>}
      {id === "ollama" ? !isValidating && health && !health.ok && <p className="mt-1.5 text-sm text-muted">Install it from <a className="font-medium text-strong underline" href="https://ollama.com/download" target="_blank" rel="noreferrer">ollama.com</a>. With {data.recommended.ramGb} GB of memory, good choices are {data.recommended.models.map((m) => `${m.id} (${m.size})`).join(" or ")}: run <code>ollama pull {data.recommended.models[0].id}</code>.</p>
        : key !== "none" && !editing ? <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted">{key === "own" ? "Your key is saved." : "Using the key provided by this server."}<Button size="sm" variant="ghost" onClick={() => setEditing(true)}>{key === "own" ? "Replace" : "Use my own"}</Button>{key === "own" && <Button size="sm" variant="ghost" className="text-danger" onClick={() => saveKey(null)}>Remove</Button>}</p>
        : <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); void saveKey(value); }}><Input type="password" autoComplete="off" aria-label={`${name} API key`} placeholder="Paste your API key" value={value} onChange={(e) => setValue(e.target.value)} /><Button type="submit" variant="outline" disabled={value.trim().length < 8}>Save key</Button><Button asChild variant="ghost" className="max-sm:hidden"><a href={KEY_URL[id]} target="_blank" rel="noreferrer">Get a key</a></Button></form>}
    </li>
  );
}
