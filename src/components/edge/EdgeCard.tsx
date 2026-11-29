import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

/** Card frame shared by the Edge Signals panels: title, one-line explanation, how to read it. */
export function EdgeCard({ icon: Icon, title, what, read, right, children }: {
  icon: LucideIcon;
  title: string;
  what: string;
  read?: string;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-lg border border-border bg-card p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <Icon className="w-4 h-4 text-prediction shrink-0" />
          <h2 className="text-sm font-semibold">{title}</h2>
        </div>
        {right}
      </div>
      <p className="text-xs text-muted-foreground">{what}</p>
      {children}
      {read && <p className="text-[10px] text-muted-foreground border-t border-border pt-2">{read}</p>}
    </section>
  );
}

export const signed = (x: number | null | undefined, d = 2) =>
  x == null ? '—' : `${x > 0 ? '+' : ''}${x.toFixed(d)}`;

export const toneClass = (x: number | null | undefined, band = 0.05) =>
  x == null ? 'text-muted-foreground' : x > band ? 'text-signal-hawkish' : x < -band ? 'text-signal-dovish' : 'text-signal-neutral';
