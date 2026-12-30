"use client";
import { Calendar } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { formatDay, parseDay } from "@/lib/dates";
import { Input } from ".";

/** A date box that always reads dd/mm/yy. The browser's own one follows the device's language, so it only supplies the calendar. */
export function DateInput({ value, defaultValue = "", onChange, name, min, required, disabled }: { value?: string; defaultValue?: string; onChange?: (iso: string) => void; name?: string; min?: string; required?: boolean; disabled?: boolean }) {
  const [own, setOwn] = useState(defaultValue);
  const [draft, setDraft] = useState<string | null>(null);
  const box = useRef<HTMLInputElement>(null), picker = useRef<HTMLInputElement>(null);
  const iso = value ?? own;
  const typed = draft === null ? iso : draft.trim() ? parseDay(draft) : "";
  const problem = typed === null ? "Enter a date as dd/mm/yy, such as 05/01/27." : typed && min && typed < min ? `Choose ${formatDay(min)} or later.` : "";
  useEffect(() => { box.current?.setCustomValidity(problem); }, [problem]);
  const set = (v: string) => { setDraft(null); if (v !== iso) { setOwn(v); onChange?.(v); } };
  // Applied on leaving the box, because a half-typed year can already look like a date.
  const apply = () => { if (draft !== null && typed !== null && !problem && (typed || !required)) set(typed); };
  const pick = () => { try { picker.current?.showPicker(); } catch { if (box.current) { box.current.inputMode = "text"; box.current.blur(); box.current.focus(); } } };
  return (
    <span className="relative block">
      <Input ref={box} value={draft ?? (iso && formatDay(iso))} placeholder="dd/mm/yy" autoComplete="off" required={required} disabled={disabled} className="tnum pr-10"
        aria-invalid={!!problem || undefined} onChange={(e) => setDraft(e.target.value)} onBlur={apply} onKeyDown={(e: KeyboardEvent) => { if (e.key === "Enter") apply(); }}
        onPointerDown={(e) => { e.currentTarget.inputMode = e.pointerType === "touch" ? "none" : "text"; }} onClick={(e) => { if (e.currentTarget.inputMode === "none") pick(); }} />
      <input ref={picker} type="date" name={name} value={iso} min={min} disabled={disabled} tabIndex={-1} aria-hidden onChange={(e) => { if (e.target.value || !required) set(e.target.value); }} className="pointer-events-none absolute inset-x-0 bottom-0 h-px opacity-0" />
      <button type="button" aria-label="Open calendar" disabled={disabled} onClick={pick} className="absolute inset-y-0 right-0 grid w-10 place-content-center text-muted hover:text-text disabled:opacity-60"><Calendar className="size-4" /></button>
    </span>
  );
}
