import { cn } from "@/lib/utils";

const LINKS = [
  { href: "https://github.com/Avi007-debug/DayForge", label: "GitHub" },
  { href: "https://www.linkedin.com/in/avishkarmore/", label: "LinkedIn" },
  { href: "https://portfolio-avishkar.vercel.app/", label: "Portfolio" },
  { href: "mailto:avimore088@gmail.com", label: "avimore088@gmail.com" },
];

export function Footer({ className }: { className?: string }) {
  return (
    <footer className={cn("flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-t py-4 text-sm text-muted", className)}>
      <p>© 2026 Avishkar More. MIT License.</p>
      <nav aria-label="Contact and links">
        <ul className="flex flex-wrap gap-x-5">
          {LINKS.map(({ href, label }) => (
            <li key={href}><a href={href} {...(href.startsWith("https") && { target: "_blank", rel: "noreferrer" })} className="inline-block py-2 hover:text-text hover:underline">{label}</a></li>
          ))}
        </ul>
      </nav>
    </footer>
  );
}
