import { useEffect, useMemo, useState } from 'react';
import type { CalEvent, DraftEvent } from '../../../shared/types';
import { conflictsForDrafts } from '../../../shared/conflicts';
import { setUserPriority } from '../../../shared/priority';
import { describeRRule } from '../../../shared/recurrence';
import { applyForm, toForm, TZ, type FormState } from '../lib/form';
import { fmtItemWhen } from '../lib/format';
import { EventForm, FlagNote, KindToggle } from './EventForm';
import { PriorityBadge } from './PriorityBadge';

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
  compact?: boolean;
}

function materialize(it: Item): { draft: DraftEvent; error: string | null } {
  try {
    const d = applyForm(it.draft, it.form);
    return { draft: d, error: null };
  } catch (e) {
    return { draft: it.draft, error: (e as Error).message };
  }
}

/** Nothing is saved until the user approves. */
export function ConfirmPanel({ drafts, existing, onApprove, onDiscard, compact }: Props) {
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setItems(drafts.map((d) => ({ draft: d, form: toForm(d), editing: false })));
  }, [drafts]);

  const materialized = useMemo(() => items.map(materialize), [items]);
  const conflicts = useMemo(
    () => conflictsForDrafts(materialized.map((m) => ({ ...m.draft, createdAt: '', updatedAt: '' })), existing, TZ),
    [materialized, existing],
  );
  const hasErrors = materialized.some((m) => m.error);

  const update = (i: number, patch: Partial<Item>) => setItems((xs) => xs.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  if (!items.length) return null;

  const approve = async () => {
    if (hasErrors) return;
    setBusy(true);
    try {
      await onApprove(materialized.map((m) => m.draft));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel" aria-label="Review before saving" onKeyDown={(e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && approve()}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">
          Review {items.length} item{items.length === 1 ? '' : 's'} <span className="font-normal text-slate-500">· nothing is saved until you approve</span>
        </h2>
        <div className="flex gap-2">
          <button type="button" className="btn" onClick={onDiscard} disabled={busy}>
            Discard
          </button>
          <button type="button" className="btn-primary" onClick={approve} disabled={busy || hasErrors} title="Ctrl+Enter">
            {items.length === 1 ? 'Approve' : 'Approve all'}
          </button>
        </div>
      </div>

      {conflicts.length > 0 && (
        <ul className="mb-2 grid gap-1">
          {conflicts.slice(0, 5).map((c, i) => (
            <li key={i} className="badge-conflict" role="alert">
              ⚠ Conflict: {c.message}
            </li>
          ))}
        </ul>
      )}

      <ul className={`grid gap-2 ${compact ? '' : 'max-h-[45vh] overflow-y-auto pr-1'}`}>
        {items.map((it, i) => {
          const m = materialized[i];
          const checks = it.draft.flags.filter((f) => f.level === 'check');
          return (
            <li key={it.draft.id} className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
              <div className="flex flex-wrap items-start gap-2">
                <PriorityBadge
                  priority={it.form.priority}
                  reason={it.form.priorityReason}
                  userSet={it.form.priorityUserSet}
                  onCycle={(p) => update(i, { form: { ...it.form, ...setUserPriority(it.form, p) } })}
                />
                <div className="min-w-0 flex-1 basis-48">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-medium">{it.form.title || 'Untitled'}</span>
                    {it.form.course && <span className="course-tag">{it.form.course}</span>}
                    {checks.length > 0 && <span className="badge-check">⚠ check this</span>}
                  </div>
                  <div className="text-sm text-slate-600 dark:text-slate-300">
                    {fmtItemWhen(m.draft)}
                    {m.draft.rrule && <> · {describeRRule(m.draft.rrule)}</>}
                    {m.draft.location && <> · {m.draft.location}</>}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400" title="Why this priority">
                    {it.form.priorityReason}
                  </div>
                  {!it.editing && <FlagNote flags={it.draft.flags} />}
                  {m.error && <div className="mt-1 text-sm text-red-600">{m.error}</div>}
                </div>
                <div className="ml-auto flex shrink-0 items-start gap-1">
                  <KindToggle small kind={it.form.kind} onChange={(kind) => update(i, { form: { ...it.form, kind } })} />
                  <button type="button" className="btn-ghost" onClick={() => update(i, { editing: !it.editing })} aria-expanded={it.editing}>
                    {it.editing ? 'Done' : 'Edit'}
                  </button>
                  <button type="button" className="btn-ghost text-red-600" onClick={() => setItems((xs) => xs.filter((_, j) => j !== i))} aria-label={`Remove ${it.form.title}`}>
                    ✕
                  </button>
                </div>
              </div>
              {it.editing && (
                <div className="mt-3 border-t border-slate-200 pt-3 dark:border-slate-700">
                  <EventForm form={it.form} flags={it.draft.flags} onChange={(f) => update(i, { form: f })} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
