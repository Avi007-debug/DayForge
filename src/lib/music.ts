/** Background music, played by YouTube's own player. Recordings rather than live streams, whose links change. */
export const TRACKS = [
  { id: "quiet", name: "Quiet focus", about: "Soft, slow background music. No beat.", video: "sjkrrmBnpGE" },
  { id: "lofi", name: "Lo-fi hip hop", about: "Relaxed study beats.", video: "n61ULEU7CO0" },
  { id: "rain", name: "Gentle rain", about: "No music. Covers the noise around you.", video: "q76bMs-NwRk" },
] as const;

/** What to play: a video, a playlist, or a video within a playlist. */
export interface Source { name: string; video?: string; list?: string }

/** Reads a YouTube link of any usual kind. Null if it isn't one. */
export function parseYouTube(link: string): { video?: string; list?: string } | null {
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(link.trim()) ? link.trim() : `https://${link.trim()}`); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
  if (!["youtube.com", "youtube-nocookie.com", "youtu.be"].includes(host)) return null;
  const id = host === "youtu.be" ? u.pathname.slice(1) : u.searchParams.get("v") ?? /^\/(?:live|shorts|embed)\/([^/]+)/.exec(u.pathname)?.[1];
  const video = id && /^[\w-]{11}$/.test(id) ? id : undefined;
  const list = /^[\w-]{12,}$/.exec(u.searchParams.get("list") ?? "")?.[0];
  return video || list ? { ...(video && { video }), ...(list && { list }) } : null;
}

/** The player's address. It repeats, and takes commands from this page. */
export function playerUrl(s: Source, origin: string) {
  const q = new URLSearchParams({ autoplay: "1", loop: "1", playsinline: "1", rel: "0", enablejsapi: "1", origin });
  if (s.list) q.set("list", s.list); else q.set("playlist", s.video!);
  return `https://www.youtube-nocookie.com/embed/${s.video ?? "videoseries"}?${q}`;
}

/** Sent when an alarm starts ringing. */
export const PAUSE_MUSIC = "dayforge-pause-music";
