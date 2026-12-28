/** The DayForge mark, redrawn as a vector so that it stays sharp and follows the theme. */
export const MARK = (c: { ink: string; gap: string }) => `
<path fill="#EC6272" d="M252 170c37 22 52 56 40 88-3 9-9 17-15 24 24 9 45-3 47-30 22 26 30 64 15 108H141l-6 32c-24-40-15-88 26-121 42-32 104-38 91-101Z"/>
<path fill="#DD3E5C" d="M281 205c14 19 17 37 11 53-3 9-9 17-15 24 24 9 45-3 47-30 22 26 30 64 15 108H137c-8-46 25-66 66-79 48-15 82-33 78-76Z"/>
<rect x="136" y="320" width="200" height="164" rx="31" fill="${c.gap}"/>
<path fill="${c.ink}" fill-rule="evenodd" d="M169 327h134c15 0 26 11 26 26v98c0 15-11 26-26 26H169c-15 0-26-11-26-26v-98c0-15 11-26 26-26Zm-6 35v90c0 5 4 9 9 9h128c5 0 9-4 9-9v-90H163Z"/>
<g fill="${c.ink}" stroke="${c.gap}" stroke-width="7"><rect x="180" y="303" width="24" height="46" rx="12"/><rect x="268" y="303" width="24" height="46" rx="12"/></g>
<path fill="none" stroke="#C93A54" stroke-width="18" stroke-linecap="round" stroke-linejoin="round" d="m206 410 22 21 45-42"/>
<path fill="${c.gap}" d="M200 500c70-20 120-55 146-95v95Z"/>
<path fill="#EE7587" stroke="${c.gap}" stroke-width="8" paint-order="stroke" d="M135 446c-40 33-37 63 9 63 83 0 224-62 225-151-17 53-94 95-172 116-52 14-82 8-62-28Z"/>
<path fill="#DF4A64" d="M135 446c-40 33-37 63 9 63 4 0 9 0 14-1-34-3-49-23-23-62Z"/>`;

export function LogoMark({ className }: { className?: string }) {
  return <svg viewBox="100 164 276 350" aria-hidden className={className} dangerouslySetInnerHTML={{ __html: MARK({ ink: "var(--logo-ink)", gap: "var(--logo-gap, var(--bg))" }) }} />;
}
export function Logo({ className = "h-8" }: { className?: string }) {
  return <span className="inline-flex items-center gap-1.5"><LogoMark className={className} /><span className="text-[1.375rem] leading-none font-bold tracking-[-0.035em] text-[var(--logo-word)]">Day<span className="text-[var(--logo-forge)]">Forge</span></span></span>;
}
