import type { Flag, Priority } from '../../../shared/types';
import { setUserPriority } from '../../../shared/priority';
import { WEEKDAY_CODES, describeRRule, type Freq, type SimpleRecurrence } from '../../../shared/recurrence';
import { DateTime } from 'luxon';
import type { FormState } from '../lib/form';
import { PrioritySelect } from './PriorityBadge';

interface Props {
  form: FormState;
  onChange: (f: FormState) => void;
  flags?: Flag[];
  autoFocusTitle?: boolean;
}

const DAY_LABEL: Record<string, string> = { MO: 'M', TU: 'T', WE: 'W', TH: 'T', FR: 'F', SA: 'S', SU: 'S' };

export function flagFor(flags: Flag[] | undefined, ...fields: string[]): Flag[] {
  return (flags ?? []).filter((f) => fields.includes(f.field));
}

export function FlagNote({ flags }: { flags: Flag[] }) {
  if (!flags.length) return null;
  return (
    <div className="mt-1 flex flex-col gap-0.5">
      {flags.map((f, i) =>
        f.level === 'check' ? (
          <span key={i} className="badge-check" role="note">
            ⚠ Check this: {f.message}
          </span>
        ) : (
          <span key={i} className="text-xs text-slate-500 dark:text-slate-400" role="note">
            ⓘ {f.message}
          </span>
        ),
      )}
    </div>
  );
}

/** Editable fields shared by the confirmation panel and the event dialog. */
export function EventForm({ form, onChange, flags, autoFocusTitle }: Props) {
  const set = (patch: Partial<FormState>) => onChange({ ...form, ...patch });
  const setPriority = (p: Priority) => onChange({ ...form, ...setUserPriority(form, p) });
  const rep = form.repeat;
  const otherFlags = (flags ?? []).filter((f) => !['title', 'date', 'time', 'end', 'location', 'recurrence', 'priority'].includes(f.field));

  const setRepeat = (freq: Freq | '') => {
    if (!freq) return set({ repeat: null });
    const weekday = WEEKDAY_CODES[DateTime.fromISO(form.date).weekday - 1];
    set({ repeat: { freq, interval: 1, byDay: freq === 'WEEKLY' ? [weekday] : [], until: null, count: null } });
  };
  const setRec = (patch: Partial<SimpleRecurrence>) => rep && rep !== 'custom' && set({ repeat: { ...rep, ...patch } });

  const isDeadline = form.kind === 'deadline';
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-end gap-2">
        <div className="field">
          <span className="label">Type</span>
          <KindToggle kind={form.kind} onChange={(kind) => set({ kind })} />
        </div>
        <label className="field min-w-40 flex-1">
          <span className="label">Course (optional)</span>
          <input className="input" list="course-options" value={form.course} onChange={(e) => set({ course: e.target.value })} placeholder="e.g. BIOL 201" />
        </label>
        {isDeadline && (
          <label className="mb-2 flex items-center gap-1.5 text-sm">
            <input type="checkbox" checked={form.done} onChange={(e) => set({ done: e.target.checked })} />
            Done
          </label>
        )}
      </div>
      <label className="field">
        <span className="label">Title</span>
        <input className="input" value={form.title} autoFocus={autoFocusTitle} onChange={(e) => set({ title: e.target.value })} placeholder="What is it?" />
        <FlagNote flags={flagFor(flags, 'title')} />
      </label>

      <div className="flex flex-wrap items-end gap-2">
        <label className="field">
          <span className="label">{isDeadline ? 'Due date' : 'Date'}</span>
          <input
            type="date"
            className="input"
            value={form.date}
            onChange={(e) => {
              const d = e.target.value;
              const shift = form.endDate && form.date ? DateTime.fromISO(form.endDate).diff(DateTime.fromISO(form.date), 'days').days : 0;
              set({ date: d, endDate: d ? DateTime.fromISO(d).plus({ days: Math.max(0, shift) }).toISODate()! : d });
            }}
          />
        </label>
        {!form.allDay && (
          <>
            <label className="field">
              <span className="label">{isDeadline ? 'Due time' : 'Start'}</span>
              <input type="time" className="input" value={form.startTime} onChange={(e) => set({ startTime: e.target.value })} />
            </label>
            {!isDeadline && (
              <label className="field">
                <span className="label">End</span>
                <input type="time" className="input" value={form.endTime} onChange={(e) => set({ endTime: e.target.value })} />
              </label>
            )}
          </>
        )}
        {!isDeadline && (form.allDay || form.endDate !== form.date) && (
          <label className="field">
            <span className="label">{form.allDay ? 'Last day' : 'End date'}</span>
            <input type="date" className="input" value={form.endDate} min={form.date} onChange={(e) => set({ endDate: e.target.value })} />
          </label>
        )}
        <label className="mb-2 flex items-center gap-1.5 text-sm">
          <input type="checkbox" checked={form.allDay} onChange={(e) => set({ allDay: e.target.checked, endDate: form.date })} />
          {isDeadline ? 'No specific time' : 'All day'}
        </label>
      </div>
      <FlagNote flags={flagFor(flags, 'date', 'time', 'end')} />

      <div className="flex flex-wrap items-end gap-2">
        <label className="field">
          <span className="label">Repeat</span>
          <select className="input w-auto" value={rep === 'custom' ? 'custom' : (rep?.freq ?? '')} onChange={(e) => (e.target.value === 'custom' ? undefined : setRepeat(e.target.value as Freq | ''))}>
            <option value="">Does not repeat</option>
            <option value="DAILY">Daily</option>
            <option value="WEEKLY">Weekly</option>
            <option value="MONTHLY">Monthly</option>
            <option value="YEARLY">Yearly</option>
            {rep === 'custom' && <option value="custom">{describeRRule(form.rrule)}</option>}
          </select>
        </label>
        {rep && rep !== 'custom' && (
          <>
            <label className="field">
              <span className="label">Every</span>
              <input type="number" min={1} max={99} className="input w-16" value={rep.interval} onChange={(e) => setRec({ interval: Math.max(1, Number(e.target.value) || 1) })} />
            </label>
            {rep.freq === 'WEEKLY' && (
              <div className="field">
                <span className="label">On</span>
                <div className="flex gap-1">
                  {WEEKDAY_CODES.map((d) => {
                    const on = rep.byDay.includes(d);
                    return (
                      <button
                        key={d}
                        type="button"
                        aria-pressed={on}
                        aria-label={d}
                        className={`h-8 w-8 rounded-full text-xs font-semibold ring-1 ring-inset ${on ? 'bg-indigo-600 text-white ring-indigo-600' : 'ring-slate-300 dark:ring-slate-600'}`}
                        onClick={() => setRec({ byDay: on ? rep.byDay.filter((x) => x !== d) : WEEKDAY_CODES.filter((x) => x === d || rep.byDay.includes(x)) })}
                      >
                        {DAY_LABEL[d]}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <label className="field">
              <span className="label">Until</span>
              <input type="date" className="input" value={rep.until ?? ''} min={form.date} onChange={(e) => setRec({ until: e.target.value || null, count: null })} />
            </label>
          </>
        )}
      </div>
      <FlagNote flags={flagFor(flags, 'recurrence')} />

      <label className="field">
        <span className="label">Location</span>
        <input className="input" value={form.location} onChange={(e) => set({ location: e.target.value })} placeholder="Optional" />
        <FlagNote flags={flagFor(flags, 'location')} />
      </label>

      <div className="flex flex-wrap items-center gap-2">
        <span className="label">Priority</span>
        <PrioritySelect value={form.priority} onChange={setPriority} />
        {form.priorityUserSet && <span className="text-xs text-slate-500">user-set</span>}
        <span className="text-xs text-slate-500 dark:text-slate-400" title="Why this priority">
          {form.priorityReason}
        </span>
      </div>
      <FlagNote flags={flagFor(flags, 'priority')} />

      <label className="field">
        <span className="label">Notes</span>
        <textarea className="input min-h-14" value={form.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="Optional" />
      </label>
      <FlagNote flags={otherFlags} />
    </div>
  );
}

/** Event / Deadline switch (icon + text, so it reads without color). */
export function KindToggle({ kind, onChange, small }: { kind: 'event' | 'deadline'; onChange: (k: 'event' | 'deadline') => void; small?: boolean }) {
  const btn = (k: 'event' | 'deadline', label: string) => (
    <button
      type="button"
      aria-pressed={kind === k}
      onClick={(e) => {
        e.stopPropagation();
        onChange(k);
      }}
      className={`${small ? 'px-2 py-0.5 text-xs' : 'px-3 py-1.5 text-sm'} font-medium ${kind === k ? 'bg-indigo-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'}`}
    >
      {label}
    </button>
  );
  return (
    <div className="inline-flex overflow-hidden rounded-md ring-1 ring-slate-300 ring-inset dark:ring-slate-700" role="group" aria-label="Type">
      {btn('event', '📅 Event')}
      {btn('deadline', '⏰ Deadline')}
    </div>
  );
}
