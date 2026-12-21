import { useState } from 'react';
import { DateTime } from 'luxon';
import { ChevronDown } from 'lucide-react';
import type { Flag, Priority } from '../../../shared/types';
import { setUserPriority } from '../../../shared/priority';
import { WEEKDAY_CODES, describeRRule, type Freq, type SimpleRecurrence } from '../../../shared/recurrence';
import { findCourse } from '../../../shared/grades';
import { matchCategory } from '../../../shared/worth';
import { useCourses } from '../lib/courses';
import type { FormState } from '../lib/form';
import { Segmented, Warn } from './ui';

interface Props {
  form: FormState;
  onChange: (f: FormState) => void;
  flags?: Flag[];
  autoFocusTitle?: boolean;
}

const DAY_LABEL: Record<string, string> = { MO: 'M', TU: 'T', WE: 'W', TH: 'T', FR: 'F', SA: 'S', SU: 'S' };
const flagFor = (flags: Flag[] | undefined, ...fields: string[]) => (flags ?? []).filter((f) => fields.includes(f.field));

export function FlagNote({ flags }: { flags: Flag[] }) {
  if (!flags.length) return null;
  return (
    <div className="mt-1 grid gap-0.5">
      {flags.map((f, i) => (f.level === 'check' ? <Warn key={i}>{f.message}</Warn> : <span key={i} className="text-xs text-faint">{f.message}</span>))}
    </div>
  );
}

/** Editable fields shared by the review panel and the event dialog. The rarely used ones stay folded away. */
export function EventForm({ form, onChange, flags, autoFocusTitle }: Props) {
  const courses = useCourses();
  const set = (patch: Partial<FormState>) => onChange({ ...form, ...patch });
  const rep = form.repeat;
  const isDeadline = form.kind === 'deadline';
  const [more, setMore] = useState(() => !!(form.notes || rep || form.priorityUserSet || flagFor(flags, 'recurrence', 'priority').length));
  const otherFlags = (flags ?? []).filter((f) => !['title', 'date', 'time', 'end', 'location', 'recurrence', 'priority'].includes(f.field));

  const course = findCourse(courses, form.course);
  const guessed = course && !(rep && !isDeadline) ? matchCategory(form.title, course) : null;

  const setRepeat = (freq: Freq | '') => {
    if (!freq) return set({ repeat: null });
    const weekday = WEEKDAY_CODES[DateTime.fromISO(form.date).weekday - 1];
    set({ repeat: { freq, interval: 1, byDay: freq === 'WEEKLY' ? [weekday] : [], until: null, count: null } });
  };
  const setRec = (patch: Partial<SimpleRecurrence>) => rep && rep !== 'custom' && set({ repeat: { ...rep, ...patch } });

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <div>
        <input className="input py-2 text-base font-medium" value={form.title} autoFocus={autoFocusTitle} data-autofocus={autoFocusTitle || undefined} onChange={(e) => set({ title: e.target.value })} placeholder="Title" aria-label="Title" />
        <FlagNote flags={flagFor(flags, 'title')} />
      </div>
      <Segmented value={form.kind} options={[['event', 'Event'], ['deadline', 'Deadline']] as const} onChange={(kind) => set({ kind })} label="Type" />

      <div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="field">
            <span className="label">{isDeadline ? 'Due' : 'Date'}</span>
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
            <label className="field">
              <span className="label">{isDeadline ? 'At' : 'From'}</span>
              <input type="time" className="input" value={form.startTime} onChange={(e) => set({ startTime: e.target.value })} />
            </label>
          )}
          {!form.allDay && !isDeadline && (
            <label className="field">
              <span className="label">To</span>
              <input type="time" className="input" value={form.endTime} onChange={(e) => set({ endTime: e.target.value })} />
            </label>
          )}
          {!isDeadline && (form.allDay || form.endDate !== form.date) && (
            <label className="field">
              <span className="label">{form.allDay ? 'Last day' : 'Ends on'}</span>
              <input type="date" className="input" value={form.endDate} min={form.date} onChange={(e) => set({ endDate: e.target.value })} />
            </label>
          )}
          <label className="mb-2 flex items-center gap-2 text-muted">
            <input type="checkbox" checked={form.allDay} onChange={(e) => set({ allDay: e.target.checked, endDate: form.date })} />
            {isDeadline ? 'No time' : 'All day'}
          </label>
        </div>
        <FlagNote flags={flagFor(flags, 'date', 'time', 'end')} />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="field">
          <span className="label">Course</span>
          <input className="input" list="course-options" value={form.course} onChange={(e) => set({ course: e.target.value, gradeCategoryId: '' })} placeholder="None" />
        </label>
        {course && course.categories.length > 0 ? (
          <label className="field">
            <span className="label">Counts toward</span>
            <select className="input" value={form.gradeCategoryId} onChange={(e) => set({ gradeCategoryId: e.target.value })}>
              <option value="">{guessed ? `${guessed.name} (${guessed.weight}%)` : 'Not matched'}</option>
              {course.categories.filter((c) => c.id !== guessed?.id).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.weight}%)
                </option>
              ))}
              {guessed && <option value="none">Doesn't count</option>}
            </select>
          </label>
        ) : null}
        {!isDeadline || form.location ? (
          <label className="field">
            <span className="label">Location</span>
            <input className="input" value={form.location} onChange={(e) => set({ location: e.target.value })} placeholder="None" />
            <FlagNote flags={flagFor(flags, 'location')} />
          </label>
        ) : null}
      </div>
      <FlagNote flags={otherFlags} />

      {!more ? (
        <button type="button" className="btn-quiet -ml-2 w-fit" onClick={() => setMore(true)}>
          <ChevronDown size={15} /> Repeat, priority, notes
        </button>
      ) : (
        <>
          <div>
            <div className="flex flex-wrap items-end gap-2">
              <label className="field">
                <span className="label">Repeat</span>
                <select className="input w-auto" value={rep === 'custom' ? 'custom' : (rep?.freq ?? '')} onChange={(e) => (e.target.value === 'custom' ? undefined : setRepeat(e.target.value as Freq | ''))}>
                  <option value="">Never</option>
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
                  <label className="field">
                    <span className="label">Until</span>
                    <input type="date" className="input" value={rep.until ?? ''} min={form.date} onChange={(e) => setRec({ until: e.target.value || null, count: null })} />
                  </label>
                  {rep.freq === 'WEEKLY' && (
                    <div className="flex gap-1" role="group" aria-label="Repeat on">
                      {WEEKDAY_CODES.map((d) => {
                        const on = rep.byDay.includes(d);
                        return (
                          <button key={d} type="button" aria-pressed={on} aria-label={d} className={`size-8 rounded-full text-xs font-medium ${on ? 'bg-ink text-on-ink' : 'text-muted hover:bg-hover'}`} onClick={() => setRec({ byDay: on ? rep.byDay.filter((x) => x !== d) : WEEKDAY_CODES.filter((x) => x === d || rep.byDay.includes(x)) })}>
                            {DAY_LABEL[d]}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
            <FlagNote flags={flagFor(flags, 'recurrence')} />
          </div>

          <div className="field">
            <span className="label">Priority</span>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Segmented value={form.priority} options={[['High', 'High'], ['Medium', 'Medium'], ['Low', 'Low']] as const} onChange={(p: Priority) => onChange({ ...form, ...setUserPriority(form, p) })} label="Priority" small />
              <span className="min-w-0 flex-1 text-xs text-faint">{form.priorityUserSet ? 'Set by you; the AI leaves it alone' : form.priorityReason}</span>
            </div>
            <FlagNote flags={flagFor(flags, 'priority')} />
          </div>

          <label className="field">
            <span className="label">Notes</span>
            <textarea className="input min-h-16" value={form.notes} onChange={(e) => set({ notes: e.target.value })} />
          </label>
        </>
      )}
    </div>
  );
}
