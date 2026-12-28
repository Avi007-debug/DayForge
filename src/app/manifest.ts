import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/", name: "DayForge", short_name: "DayForge", description: "Plan sprints, track daily tasks and stay accountable.",
    start_url: "/", display: "standalone", background_color: "#fff9fa", theme_color: "#fff9fa",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [{ name: "Add task", url: "/?new=1" }, { name: "Calendar", url: "/calendar" }, { name: "Sprint", url: "/sprint" }],
  };
}
