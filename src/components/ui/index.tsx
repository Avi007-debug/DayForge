"use client";
import { cva, type VariantProps } from "class-variance-authority";
import { Check, Loader2, X } from "lucide-react";
import { Checkbox as RCheckbox, Dialog as RDialog, DropdownMenu, Popover as RPopover, Slot, Switch as RSwitch, ToggleGroup } from "radix-ui";
import { useId, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const button = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-lg font-semibold whitespace-nowrap transition-colors disabled:opacity-55 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-strong text-on-strong hover:bg-[color-mix(in_srgb,var(--strong)_88%,var(--text))]",
        outline: "border bg-surface hover:bg-tint",
        ghost: "hover:bg-tint",
        danger: "border border-danger/40 text-danger hover:bg-danger/10",
      },
      size: { md: "h-10 px-4 text-[15px]", sm: "h-9 px-3 text-sm", icon: "size-10 [&_svg]:size-[18px]" },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);
export function Button({ variant, size, className, asChild, busy, children, disabled, type = "button", ...p }: ComponentProps<"button"> & VariantProps<typeof button> & { asChild?: boolean; busy?: boolean }) {
  const cls = cn(button({ variant, size }), className);
  if (asChild) return <Slot.Root className={cls} {...p}>{children}</Slot.Root>;
  return <button type={type} className={cls} disabled={disabled || busy} aria-busy={busy || undefined} {...p}>{busy && <Loader2 className="animate-spin" />}{children}</button>;
}

const control = "w-full rounded-lg border bg-surface px-3 placeholder:text-muted/80 focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-primary/40 disabled:opacity-60";
export const Input = ({ className, ...p }: ComponentProps<"input">) => <input className={cn(control, "h-10", className)} {...p} />;
export const Textarea = ({ className, ...p }: ComponentProps<"textarea">) => <textarea className={cn(control, "min-h-20 py-2", className)} {...p} />;
export const Select = ({ className, ...p }: ComponentProps<"select">) => <select className={cn(control, "h-10 pr-8", className)} {...p} />;

export function Field({ label, hint, className, children }: { label: string; hint?: ReactNode; className?: string; children: ReactNode }) {
  return <label className={cn("block min-w-0", className)}><span className="mb-1.5 block text-sm font-medium">{label}</span>{children}{hint && <span className="mt-1 block text-[13px] text-muted">{hint}</span>}</label>;
}

export const Switch = ({ className, ...p }: ComponentProps<typeof RSwitch.Root>) => (
  <RSwitch.Root className={cn("relative h-6 w-10 shrink-0 rounded-full bg-muted/45 transition-colors before:absolute before:-inset-2.5 data-[state=checked]:bg-strong disabled:opacity-50", className)} {...p}>
    <RSwitch.Thumb className="block size-5 translate-x-0.5 rounded-full bg-white shadow-sm transition-transform data-[state=checked]:translate-x-[18px]" />
  </RSwitch.Root>
);
export function SwitchRow({ label, hint, ...p }: { label: string; hint?: ReactNode } & ComponentProps<typeof RSwitch.Root>) {
  const id = useId();
  return <div className="flex items-center justify-between gap-4 py-2.5"><div className="min-w-0"><label htmlFor={id} className="font-medium">{label}</label>{hint && <p className="text-[13px] text-muted">{hint}</p>}</div><Switch id={id} {...p} /></div>;
}

export const Checkbox = ({ className, color, ...p }: ComponentProps<typeof RCheckbox.Root> & { color?: string }) => (
  <RCheckbox.Root style={{ "--c": color ?? "var(--strong)" } as React.CSSProperties}
    className={cn("relative grid size-[22px] shrink-0 place-items-center rounded-md border-2 border-[var(--c)] text-surface transition-colors before:absolute before:-inset-2.5 data-[state=checked]:bg-[var(--c)]", className)} {...p}>
    <RCheckbox.Indicator><Check className="size-3.5" strokeWidth={3.5} /></RCheckbox.Indicator>
  </RCheckbox.Root>
);

export function Segmented<T extends string>({ value, onChange, options, label, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; label: string; className?: string }) {
  return (
    <ToggleGroup.Root type="single" value={value} onValueChange={(v) => v && onChange(v as T)} aria-label={label} className={cn("inline-flex rounded-lg border bg-surface p-0.5", className)}>
      {options.map((o) => <ToggleGroup.Item key={o.value} value={o.value} className="h-8 min-w-9 shrink-0 grow rounded-md px-3 text-sm font-medium whitespace-nowrap text-muted transition-colors hover:text-text data-[state=on]:bg-tint data-[state=on]:text-strong">{o.label}</ToggleGroup.Item>)}
    </ToggleGroup.Root>
  );
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export function WeekdayPicker({ value, onChange, label }: { value: number[]; onChange: (v: number[]) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {[1, 2, 3, 4, 5, 6, 0].map((d) => {
        const on = value.includes(d);
        return <button key={d} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== d) : [...value, d].sort())}
          className={cn("h-9 min-w-11 rounded-lg border px-2 text-sm font-medium transition-colors", on ? "border-strong bg-strong text-on-strong" : "bg-surface text-muted hover:bg-tint")}>{DAYS[d]}</button>;
      })}
    </div>
  );
}
export const repeatLabel = (r: number[]) => !r.length ? "Once" : r.length === 7 ? "Every day" : r.join() === "1,2,3,4,5" ? "Weekdays" : r.map((d) => DAYS[d]).join(", ");

/** A centred dialog; on phones it becomes a sheet that rises from the bottom. */
export function Modal({ open, onOpenChange, title, description, children, footer, wide }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  return (
    <RDialog.Root open={open} onOpenChange={onOpenChange}>
      <RDialog.Portal>
        <RDialog.Overlay className="fixed inset-0 z-40 bg-black/45" />
        <RDialog.Content {...(description ? {} : { "aria-describedby": undefined })}
          className={cn("fixed z-50 flex flex-col bg-surface shadow-2xl outline-none max-sm:inset-x-0 max-sm:bottom-0 max-sm:max-h-[92dvh] max-sm:rounded-t-2xl max-sm:animate-[sheet_.2s_ease-out] sm:top-1/2 sm:left-1/2 sm:max-h-[88dvh] sm:w-[calc(100%-2rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl sm:border", wide ? "sm:max-w-3xl" : "sm:max-w-lg")}>
          <div className="flex items-start justify-between gap-4 px-5 pt-4 pb-2">
            <div><RDialog.Title className="text-lg font-bold">{title}</RDialog.Title>{description && <RDialog.Description className="text-sm text-muted">{description}</RDialog.Description>}</div>
            <RDialog.Close asChild><Button variant="ghost" size="icon" className="-mr-2" aria-label="Close"><X /></Button></RDialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-1 pb-5">{children}</div>
          {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t px-5 py-3 pb-[max(.75rem,env(safe-area-inset-bottom))]">{footer}</div>}
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}

export function Menu({ trigger, children, align = "end" }: { trigger: ReactNode; children: ReactNode; align?: "start" | "end" }) {
  return <DropdownMenu.Root><DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger><DropdownMenu.Portal><DropdownMenu.Content align={align} sideOffset={6} className="z-50 min-w-44 rounded-lg border bg-surface p-1 shadow-lg animate-[pop_.12s_ease-out]">{children}</DropdownMenu.Content></DropdownMenu.Portal></DropdownMenu.Root>;
}
export const MenuItem = ({ danger, className, ...p }: ComponentProps<typeof DropdownMenu.Item> & { danger?: boolean }) => (
  <DropdownMenu.Item className={cn("flex min-h-10 cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-[15px] outline-none select-none data-[highlighted]:bg-tint md:min-h-9 [&_svg]:size-4", danger && "text-danger", className)} {...p} />
);
export function Popover({ trigger, children, className }: { trigger: ReactNode; children: ReactNode; className?: string }) {
  return <RPopover.Root><RPopover.Trigger asChild>{trigger}</RPopover.Trigger><RPopover.Portal><RPopover.Content align="end" sideOffset={8} collisionPadding={12} className={cn("z-50 w-[min(22rem,calc(100vw-1.5rem))] rounded-xl border bg-surface shadow-xl animate-[pop_.12s_ease-out]", className)}>{children}</RPopover.Content></RPopover.Portal></RPopover.Root>;
}

export const Skeleton = ({ className }: { className?: string }) => <div aria-hidden className={cn("animate-pulse rounded-lg bg-track/70", className)} />;
export function Loading({ rows = 4 }: { rows?: number }) { return <div role="status" aria-label="Loading" className="space-y-3">{Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-14" />)}</div>; }
export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="rounded-xl border border-dashed px-5 py-9 text-center"><p className="font-semibold">{title}</p>{children && <p className="mx-auto mt-1 max-w-md text-muted">{children}</p>}{action && <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div>}</div>;
}
export function ErrorNote({ error, retry }: { error: Error; retry?: () => void }) {
  return <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger/40 px-4 py-3"><p>{error.message}</p>{retry && <Button size="sm" variant="outline" onClick={retry}>Try again</Button>}</div>;
}
export const Notes = ({ items, tone = "warn" }: { items: string[]; tone?: "warn" | "info" }) => items.length ? (
  <ul className={cn("space-y-1 rounded-lg px-3.5 py-2.5 text-sm", tone === "warn" ? "bg-warn-bg text-warn" : "bg-tint")}>{items.map((w, i) => <li key={i}>{w}</li>)}</ul>
) : null;

export function Ring({ value, size = 92, stroke = 9, children, label }: { value: number; size?: number; stroke?: number; children?: ReactNode; label: string }) {
  const r = (size - stroke) / 2; const c = 2 * Math.PI * r;
  return (
    <div role="img" aria-label={label} className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="absolute -rotate-90"><circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--track)" strokeWidth={stroke} />
        {value > 0 && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--primary)" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(100, value) / 100)} className="transition-[stroke-dashoffset] duration-500" />}</svg>
      <div className="tnum">{children}</div>
    </div>
  );
}
export const Bar = ({ value, label, className, color }: { value: number; label: string; className?: string; color?: string }) => (
  <div role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} className={cn("h-2 overflow-hidden rounded-full bg-track", className)}><div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${value}%`, background: color }} /></div>
);
export const Avatar = ({ name, className }: { name: string; className?: string }) => (
  <span aria-hidden className={cn("grid size-8 shrink-0 place-items-center rounded-lg bg-track text-xs font-bold text-strong", className)}>{name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("")}</span>
);
export const PageHeader = ({ title, children, sub }: { title: string; children?: ReactNode; sub?: ReactNode }) => (
  <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div className="min-w-0"><h1>{title}</h1>{sub && <p className="mt-1 text-muted">{sub}</p>}</div>{children && <div className="flex flex-wrap items-center gap-2">{children}</div>}</div>
);
