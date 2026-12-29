"use client";
import useSWR from "swr";

const REPO = "Avi007-debug/DayForge";
export const RELEASES = `https://github.com/${REPO}/releases/latest`;
interface Release { version: string; url: string }

/** 1.10 is newer than 1.9. */
export function isNewer(a: string, b: string) {
  const x = a.split(".").map(Number), y = b.split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] ?? 0) - (y[i] ?? 0); if (d) return d > 0; }
  return false;
}
async function latest(): Promise<Release> {
  const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`);
  if (!res.ok) throw new Error("GitHub didn't answer.");
  const r = await res.json() as { tag_name: string; assets: { name: string; browser_download_url: string }[] };
  return { version: r.tag_name.replace(/^v/, ""), url: r.assets.find((a) => a.name.endsWith(".apk"))?.browser_download_url ?? RELEASES };
}
/** The newest Android app on GitHub. The key isn't a string, so refresh() leaves it alone: GitHub limits how often it can be asked. */
export const useRelease = (on = true) => useSWR<Release, Error>(on ? ["app-release"] : null, latest, { revalidateOnFocus: false, revalidateOnReconnect: false, shouldRetryOnError: false, dedupingInterval: 36e5 });
