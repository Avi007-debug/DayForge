"use client";
import { Music, Play, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { PAUSE_MUSIC, parseYouTube, playerUrl, TRACKS, type Source } from "@/lib/music";
import { native } from "@/lib/native";
import { cn } from "@/lib/utils";
import { Button, Input, Popover } from "../ui";
import { useOffline } from "./offline-banner";

const YOUTUBE = "https://www.youtube-nocookie.com";
const OWN = "music-link";
const saved = () => { try { return localStorage.getItem(OWN) ?? ""; } catch { return ""; } };

export function MusicButton({ playing, onPlay }: { playing: Source | null; onPlay: (s: Source | null) => void }) {
  const offline = useOffline();
  return (
    <Popover trigger={<Button variant="ghost" size="icon" aria-label={playing ? `Music, ${playing.name} is on` : "Music"} className={cn(playing && "bg-tint text-strong")}><Music /></Button>}>
      <div className="p-4">
        <h2 className="text-base">Study music</h2>
        {offline ? <p className="mt-1 text-sm text-muted">Music comes from YouTube, so it needs a connection.</p> : <>
          <ul className="-mx-2 mt-2">{TRACKS.map((t) => {
            const on = playing?.name === t.name;
            return <li key={t.id}><button aria-pressed={on} onClick={() => onPlay(on ? null : { name: t.name, video: t.video })} className={cn("flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-tint", on && "bg-tint")}>
              <span className={cn("grid size-9 shrink-0 place-items-center rounded-full border [&_svg]:size-4", on && "border-transparent bg-strong text-on-strong")}>{on ? <X /> : <Play />}</span>
              <span className="min-w-0"><span className="block font-medium">{t.name}</span><span className="block text-[13px] text-muted">{on ? "Playing. Press to close." : t.about}</span></span></button></li>;
          })}</ul>
          <OwnLink onPlay={onPlay} />
        </>}
      </div>
    </Popover>
  );
}

function OwnLink({ onPlay }: { onPlay: (s: Source) => void }) {
  const [link, setLink] = useState(saved);
  const [error, setError] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const found = parseYouTube(link);
    if (!found) return setError("That isn't a link to a YouTube video or playlist.");
    try { localStorage.setItem(OWN, link.trim()); } catch { /* It still plays. */ }
    setError(""); onPlay({ name: "Your link", ...found });
  };
  return (
    <form onSubmit={submit} noValidate className="mt-3 border-t pt-3">
      <label htmlFor="music-link" className="mb-1.5 block text-sm font-medium">Or play your own</label>
      <div className="flex gap-2"><Input id="music-link" type="url" value={link} placeholder="Paste a YouTube link" aria-invalid={!!error || undefined} aria-describedby={error ? "music-error" : undefined} onChange={(e) => { setLink(e.target.value); setError(""); }} /><Button type="submit" variant="outline" disabled={!link.trim()}>Play</Button></div>
      {error && <p id="music-error" role="alert" className="mt-1.5 text-sm font-medium text-danger">{error}</p>}
    </form>
  );
}

/** Stays on every screen, so music carries on while moving around the app. YouTube requires its player to be visible and at least 200 px. */
export function MusicPlayer({ source, onClose }: { source: Source; onClose: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const tell = (message: object) => frame.current?.contentWindow?.postMessage(JSON.stringify(message), YOUTUBE);
  useEffect(() => {
    const pause = () => tell({ event: "command", func: "pauseVideo", args: [] });
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== YOUTUBE || e.source !== frame.current?.contentWindow) return;
      try {
        const state = JSON.parse(e.data)?.info?.playerState;
        if (typeof state === "number") native()?.awake?.(state === 1 || state === 3); // Playing, or loading more.
      } catch { /* Not a message about the player. */ }
    };
    window.addEventListener(PAUSE_MUSIC, pause); window.addEventListener("message", onMessage);
    return () => { window.removeEventListener(PAUSE_MUSIC, pause); window.removeEventListener("message", onMessage); native()?.awake?.(false); };
  }, []);
  return (
    <section aria-label="Music player" className="mx-4 mt-4 overflow-hidden rounded-xl border bg-surface md:fixed md:bottom-3 md:left-3 md:z-40 md:mx-0 md:mt-0 md:w-[202px] md:[@media(max-height:760px)]:right-3 md:[@media(max-height:760px)]:left-auto">
      <div className="flex items-center justify-between gap-2 pl-3"><p className="truncate text-sm font-medium">{source.name}</p><Button variant="ghost" size="icon" aria-label="Close music" onClick={onClose}><X /></Button></div>
      <iframe key={playerUrl(source, "")} ref={frame} onLoad={() => tell({ event: "listening" })} src={playerUrl(source, window.location.origin)} title={`${source.name}, on YouTube`} allow="autoplay; encrypted-media; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" className="block h-[200px] w-full bg-black" />
    </section>
  );
}
