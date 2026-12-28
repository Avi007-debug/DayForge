import type { Metadata, Viewport } from "next";
import { Toaster } from "sonner";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "DayForge", template: "%s - DayForge" },
  description: "Plan sprints, track daily tasks and stay accountable.",
  icons: { icon: [{ url: "/icons/icon.svg", type: "image/svg+xml" }], apple: "/icons/apple-touch.png" },
  appleWebApp: { capable: true, title: "DayForge", statusBarStyle: "default" },
};
export const viewport: Viewport = {
  width: "device-width", initialScale: 1, viewportFit: "cover",
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#fff9fa" }, { media: "(prefers-color-scheme: dark)", color: "#151316" }],
};
// Runs before paint so that the saved theme never flashes.
const theme = `try{var t=localStorage.theme;if(t==="dark"||((!t||t==="system")&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: theme }} /></head>
      <body>{children}<Toaster position="top-center" toastOptions={{ style: { background: "var(--surface)", color: "var(--text)", border: "1px solid var(--border)", fontFamily: "inherit", fontSize: 14 } }} /></body>
    </html>
  );
}
