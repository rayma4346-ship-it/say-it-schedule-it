import { useEffect, useMemo, useState } from 'react';
import { Pencil, X } from 'lucide-react';
import type { CalEvent, DraftEvent } from '../../../shared/types';
import { conflictsForDrafts } from '../../../shared/conflicts';
import { describeRRule } from '../../../shared/recurrence';
import { applyForm, toForm, TZ, type FormState } from '../lib/form';
import { fmtItemWhen } from '../lib/format';
import { EventForm, FlagNote } from './EventForm';
import { HighMark, Warn } from './ui';

interface Item {
  draft: DraftEvent;
  form: FormState;
  editing: boolean;
}

interface Props {
  drafts: DraftEvent[];
  existing: CalEvent[];
  onApprove: (drafts: DraftEvent[]) => void | Promise<void>;
  onDiscard: () => void;
}

function materialize(it: Item): { draft: DraftEvent; error: string | null } {
  try {
    return { draft: applyForm(it.draft, it.form), error: null };
  } catch (e) {
    return { draft: it.draft, error: (e as Error).message };
  }
}

/** Nothing is saved until you approve. */
export function ConfirmPanel({ drafts, existing, onApprove, onDiscard }: Props) {
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setItems(drafts.map((d) => ({ draft: d, form: toForm(d), editing: false })));
  }, [drafts]);

  const materialized = useMemo(() => items.map(materialize), [items]);
  const conflicts = useMemo(() => conflictsForDrafts(materialized.map((m) => ({ ...m.draft, createdAt: '', updatedAt: '' })), existing, TZ), [materialized, existing]);
  const hasErrors = materialized.some((m) => m.error);
  const update = (i: number, patch: Partial<Item>) => setItems((xs) => xs.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const remove = (i: number) => (items.length === 1 ? onDiscard() : setItems((xs) => xs.filter((_, j) => j !== i)));

  if (!items.length) return null;

  const approve = async () => {
    if (hasErrors || busy) return;
    setBusy(true);
    try {
      await onApprove(materialized.map((m) => m.draft));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-line bg-surface" aria-label="Check before saving" onKeyDown={(e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && void approve()}>
      <ul className="max-h-[55vh] divide-y divide-line overflow-y-auto px-4">
        {items.map((it, i) => {
          const m = materialized[i];
          return (
            <li key={it.draft.id} className="py-3">
              <div className="flex items-start gap-1">
                <div className="min-w-0 flex-1">
                  <div className="font-medium">
                    {it.form.title || 'Untitled'}
                    <HighMark priority={it.form.priority} reason={it.form.priorityReason} />
                  </div>
                  <div className="text-muted">
                    {[fmtItemWhen(m.draft), m.draft.rrule && describeRRule(m.draft.rrule), m.draft.location, it.form.course].filter(Boolean).join(' · ')}
                  </div>
                  {!it.editing && <FlagNote flags={it.draft.flags} />}
                  {m.error && <div className="mt-1 text-alert">{m.error}</div>}
                </div>
                <button type="button" className="icon-btn" onClick={() => update(i, { editing: !it.editing })} aria-expanded={it.editing} aria-label={`Edit ${it.form.title}`} title="Edit">
                  <Pencil size={15} />
                </button>
                <button type="button" className="icon-btn" onClick={() => remove(i)} aria-label={`Leave out ${it.form.title}`} title="Leave out">
                  <X size={16} />
                </button>
              </div>
              {it.editing && (
                <div className="mt-3 pb-1">
                  <EventForm form={it.form} flags={it.draft.flags} onChange={(f) => update(i, { form: f })} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3">
        <div className="min-w-40 flex-1">
          {conflicts.slice(0, 3).map((c, i) => (
            <Warn key={i}>{c.message}</Warn>
          ))}
        </div>
        <button type="button" className="btn-quiet" onClick={onDiscard} disabled={busy}>
          Discard
        </button>
        <button type="button" className="btn-primary" onClick={() => void approve()} disabled={busy || hasErrors} title="Ctrl+Enter" autoFocus>
          {items.length === 1 ? 'Add' : `Add all ${items.length}`}
        </button>
      </div>
    </section>
  );
}
