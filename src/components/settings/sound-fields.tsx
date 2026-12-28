"use client";
import { Play } from "lucide-react";
import { play, SOUNDS } from "@/lib/sounds";
import { Button, Field, Select } from "../ui";

export function SoundFields({ value, onChange }: { value: { sound: string; volume: number; snoozeMinutes: number }; onChange: (p: Partial<{ sound: string; volume: number; snoozeMinutes: number }>) => void }) {
  return <>
    <div className="grid grid-cols-2 gap-3"><Field label="Sound"><Select value={value.sound} onChange={(e) => { onChange({ sound: e.target.value }); play(e.target.value, value.volume, 1); }}>{Object.entries(SOUNDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
      <Field label="Snooze"><Select value={value.snoozeMinutes} onChange={(e) => onChange({ snoozeMinutes: Number(e.target.value) })}>{[1, 5, 10, 15, 30].map((m) => <option key={m} value={m}>{m} min</option>)}</Select></Field></div>
    <div className="flex items-end gap-3"><Field label={`Volume, ${value.volume}%`} className="flex-1"><input type="range" min={10} max={100} step={5} value={value.volume} onChange={(e) => onChange({ volume: Number(e.target.value) })} className="h-10 w-full accent-[var(--strong)]" /></Field><Button variant="outline" onClick={() => play(value.sound, value.volume, 1)}><Play /> Play</Button></div></>;
}
