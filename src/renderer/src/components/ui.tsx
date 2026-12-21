import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Flag, TriangleAlert } from 'lucide-react';
import type { Priority } from '../../../shared/types';
import { useBack } from '../lib/back';

/** The only priority that gets a mark; medium and low stay quiet. */
export function HighMark({ priority, reason }: { priority: Priority; reason?: string }) {
  if (priority !== 'High') return null;
  return (
    <span title={['High priority', reason].filter(Boolean).join('\n')} className="ml-1.5 inline-block align-[-1px] text-alert">
      <Flag size={12} fill="currentColor" aria-label="High priority" />
    </span>
  );
}

export function Warn({ children }: { children: ReactNode }) {
  return (
    <p className="note-warn" role="note">
      <TriangleAlert size={13} className="mt-0.5 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

/** Round "done" button in the course's colour. */
export function Tick({ done, title, onChange }: { done: boolean; title: string; onChange: (done: boolean) => void }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={`${title}: done`}
      title={done ? 'Mark not done' : 'Mark done'}
      className={`tick ${done ? 'tick-on' : ''}`}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!done);
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <Check size={11} strokeWidth={3.5} aria-hidden />
    </button>
  );
}

/** A button that opens a small menu. Closes on a click elsewhere, Escape, or the phone's back button. */
export function Menu({ icon, label, children, wide, className = 'icon-btn' }: { icon: ReactNode; label: string; children: (close: () => void) => ReactNode; wide?: boolean; className?: string }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);
  useBack(close, open);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  return (
    <div ref={root} className="relative">
      <button type="button" className={className} aria-haspopup="true" aria-expanded={open} aria-label={label} title={label} onClick={() => setOpen((o) => !o)}>
        {icon}
      </button>
      {open && <div className={`menu ${wide ? 'w-72 p-3' : ''}`}>{children(close)}</div>}
    </div>
  );
}

/** Two or three choices side by side. */
export function Segmented<T extends string>({ value, options, onChange, label, small }: { value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void; label: string; small?: boolean }) {
  return (
    <div className="inline-flex w-fit shrink-0 rounded-lg bg-hover p-0.5" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          className={`rounded-md ${small ? 'px-2 py-0.5 text-xs' : 'px-3 py-1 text-sm'} transition-colors ${value === v ? 'bg-surface font-medium text-ink shadow-xs shadow-black/10' : 'text-muted hover:text-ink'}`}
          onClick={(e) => {
            e.stopPropagation();
            onChange(v);
          }}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="py-12 text-center">
      <p className="font-medium">{title}</p>
      {children && <div className="mx-auto mt-1 max-w-sm text-muted">{children}</div>}
    </div>
  );
}
