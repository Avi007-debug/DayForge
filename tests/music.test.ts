import { expect, it } from "vitest";
import { parseYouTube, playerUrl } from "@/lib/music";

it("reads YouTube links", () => {
  const v = { video: "jfKfPfyJRdk" };
  for (const l of ["https://www.youtube.com/watch?v=jfKfPfyJRdk&t=30s", "youtu.be/jfKfPfyJRdk?si=abc", "https://m.youtube.com/live/jfKfPfyJRdk", "https://music.youtube.com/watch?v=jfKfPfyJRdk", " https://youtube.com/shorts/jfKfPfyJRdk "]) expect(parseYouTube(l), l).toEqual(v);
  expect(parseYouTube("https://www.youtube.com/playlist?list=PLofht4PTcKYnaH8w5olJCI-wUVxuoMHqM")).toEqual({ list: "PLofht4PTcKYnaH8w5olJCI-wUVxuoMHqM" });
  for (const l of ["", "lofi", "https://example.com/watch?v=jfKfPfyJRdk", "https://youtube.com.evil.com/watch?v=jfKfPfyJRdk", "https://youtube.com/watch?v=short", "https://youtube.com/@LofiGirl", "javascript:alert(1)"]) expect(parseYouTube(l), l).toBeNull();
  expect(playerUrl({ name: "x", video: "jfKfPfyJRdk" }, "https://a.b")).toContain("/embed/jfKfPfyJRdk?autoplay=1&loop=1");
});
