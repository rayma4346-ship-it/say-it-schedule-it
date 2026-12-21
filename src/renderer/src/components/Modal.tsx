import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useBack } from '../lib/back';

/** A dialog on the computer, a full-height sheet on the phone. */
export function Modal({ title, onClose, children, footer, wide, bare }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean; bare?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useBack(onClose);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      // Only the dialog on top reacts.
      const all = document.querySelectorAll('[role="dialog"]');
      if (all[all.length - 1] !== ref.current) return;
      e.stopPropagation();
      close.current();
    };
    window.addEventListener('keydown', onKey);
    if (!ref.current?.contains(document.activeElement)) (ref.current?.querySelector<HTMLElement>('[data-autofocus]') ?? ref.current)?.focus();
    return () => {
      window.removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
  }, []);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 sm:items-start sm:overflow-y-auto sm:p-6 sm:pt-[10vh] dark:bg-black/55" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={`flex max-h-[calc(100dvh-env(safe-area-inset-top)-1rem)] w-full flex-col rounded-t-2xl bg-surface shadow-2xl shadow-black/20 outline-none sm:max-h-none sm:rounded-2xl ${wide ? 'sm:max-w-2xl' : 'sm:max-w-lg'}`}
      >
        {!bare && (
          <div className="flex shrink-0 items-center justify-between pt-3 pr-3 pl-5">
            <h2 className="font-semibold">{title}</h2>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          </div>
        )}
        <div className={`min-h-0 flex-1 overflow-y-auto sm:overflow-visible ${bare ? 'p-3' : 'px-5 pt-2 pb-5'}`}>{children}</div>
        {footer && <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </div>
  );
}
