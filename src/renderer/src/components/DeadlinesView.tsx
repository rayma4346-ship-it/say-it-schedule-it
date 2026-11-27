import { useEffect, useMemo, useState } from 'react';
import { DateTime } from 'luxon';
import { kindOf, type CalEvent, type CalendarSource, type Occurrence, type Priority } from '../../../shared/types';
import { comparePriority } from '../../../shared/priority';
import { expandAll } from '../../../shared/recurrence';
import { TZ } from '../lib/form';
import { fmtCountdown, fmtDue } from '../lib/format';
import { PriorityBadge } from './PriorityBadge';

interface Props {
  events: CalEvent[];
  visible: Set<Priority>;
  sources: CalendarSource[];
  onOpen: (o: Occurrence) => void;
  onNew: () => void;
}

type Group = 'Overdue' | 'Today' | 'Tomorrow' | 'Next 7 days' | 'Later' | 'Done';
const GROUPS: Group[] = ['Overdue', 'Today', 'Tomorrow', 'Next 7 days', 'Later', 'Done'];

/** Moment a deadline is due (all-day = end of that day). */
function dueAt(o: Occurrence): DateTime {
  return o.allDay ? DateTime.fromISO(o.start, { zone: TZ }).endOf('day') : DateTime.fromISO(o.start).setZone(TZ);
}

export function DeadlinesView({ events, visible, sources, onOpen, onNew }: Props) {
  const [now, setNow] = useState(() => DateTime.now().setZone(TZ));
  const [course, setCourse] = useState<string>('all');
  const [showDone, setShowDone] = useState(false);
  useEffect(() => {
    const t = setInterval(() => setNow(DateTime.now().setZone(TZ)), 60_000);
    return () => clearInterval(t);
  }, []);

  const deadlines = useMemo(() => events.filter((e) => kindOf(e) === 'deadline'), [events]);
  const courses = useMemo(() => [...new Set(deadlines.map((e) => e.course).filter((c): c is string => !!c))].sort(), [deadlines]);
  const sourceName = useMemo(() => new Map(sources.map((s) => [s.id, s.name])), [sources]);

  const groups = useMemo(() => {
    const from = now.minus({ days: 60 }).toJSDate();
    const to = now.plus({ days: 365 }).toJSDate();
    const occs = expandAll(
      deadlines.filter((e) => visible.has(e.priority) && (course === 'all' || (course === 'none' ? !e.course : e.course === course))),
      from,
      to,
      TZ,
    );
    const today = now.startOf('day');
    const out = new Map<Group, Occurrence[]>(GROUPS.map((g) => [g, []]));
    for (const o of occs) {
      const due = dueAt(o);
      if (o.event.done) {
        if (due > now.minus({ days: 30 })) out.get('Done')!.push(o);
        continue;
      }
      const g: Group =
        due < now ? 'Overdue' : due.hasSame(today, 'day') ? 'Today' : due.hasSame(today.plus({ days: 1 }), 'day') ? 'Tomorrow' : due < today.plus({ days: 8 }) ? 'Next 7 days' : 'Later';
      out.get(g)!.push(o);
    }
    for (const [g, list] of out) {
      list.sort((a, b) => (g === 'Done' ? dueAt(b).toMillis() - dueAt(a).toMillis() : dueAt(a).toMillis() - dueAt(b).toMillis() || comparePriority(a.event.priority, b.event.priority)));
    }
    return out;
  }, [deadlines, visible, course, now]);

  const open = GROUPS.filter((g) => g !== 'Done').reduce((n, g) => n + groups.get(g)!.length, 0);

  return (
    <div className="flex h-full flex-col">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold">Deadlines</h2>
        <span className="text-sm text-slate-500">{open} to do</span>
        <select className="input ml-auto w-auto py-1 text-sm" value={course} onChange={(e) => setCourse(e.target.value)} aria-label="Filter by course">
          <option value="all">All courses</option>
          {courses.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
          <option value="none">No course</option>
        </select>
        <button type="button" className="btn-primary" onClick={onNew}>
          + Add deadline
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        {open === 0 && !groups.get('Done')!.length && (
          <div className="mt-8 text-center text-sm text-slate-500">
            <p className="mb-1 text-base font-medium text-slate-700 dark:text-slate-200">No deadlines yet 🎉</p>
            <p>Type something like "lab report due Friday 11:59pm", paste a screenshot of Brightspace, import a syllabus in Grades, or connect Brightspace in Settings.</p>
          </div>
        )}
        {GROUPS.map((g) => {
          const list = groups.get(g)!;
          if (!list.length) return null;
          if (g === 'Done')
            return (
              <section key={g} className="mt-4">
                <button type="button" className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500 hover:underline" onClick={() => setShowDone((s) => !s)}>
                  {showDone ? '▾' : '▸'} Done ({list.length})
                </button>
                {showDone && <ul className="grid gap-1">{list.map((o) => <Row key={o.key} o={o} onOpen={onOpen} sourceName={sourceName} />)}</ul>}
              </section>
            );
          return (
            <section key={g} className="mb-4">
              <h3 className={`mb-1 text-xs font-semibold uppercase tracking-wide ${g === 'Overdue' ? 'text-red-600 dark:text-red-400' : 'text-slate-500'}`}>
                {g} <span className="font-normal">({list.length})</span>
              </h3>
              <ul className="grid gap-1">
                {list.map((o) => (
                  <Row key={o.key} o={o} onOpen={onOpen} sourceName={sourceName} overdue={g === 'Overdue'} />
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function Row({ o, onOpen, sourceName, overdue }: { o: Occurrence; onOpen: (o: Occurrence) => void; sourceName: Map<string, string>; overdue?: boolean }) {
  const e = o.event;
  return (
    <li
      className={`flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-900 ${e.priority === 'High' && !e.done ? 'border-l-4 border-slate-200 border-l-red-500 dark:border-slate-800 dark:border-l-red-500' : 'border-slate-200 dark:border-slate-800'} ${e.done ? 'opacity-60' : ''}`}
      onClick={() => onOpen(o)}
    >
      <input
        type="checkbox"
        className="h-4 w-4 shrink-0"
        checked={!!e.done}
        aria-label={e.done ? `Mark "${e.title}" not done` : `Mark "${e.title}" done`}
        onClick={(ev) => ev.stopPropagation()}
        onChange={(ev) => void window.api.setDone(e.id, ev.target.checked)}
      />
      <PriorityBadge priority={e.priority} reason={e.priorityReason} userSet={e.priorityUserSet} compact onCycle={(p) => window.api.setPriority(e.id, p)} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2">
          <span className={`font-medium ${e.done ? 'line-through' : ''}`}>{e.title}</span>
          {e.course && <span className="course-tag">{e.course}</span>}
          {e.sourceId && <span className="text-[11px] text-slate-400">from {sourceName.get(e.sourceId) ?? 'a connected calendar'}</span>}
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400">{fmtDue(o)}</div>
      </div>
      {!e.done && <span className={`shrink-0 text-xs font-medium ${overdue ? 'text-red-600 dark:text-red-400' : 'text-slate-500'}`}>{fmtCountdown(o)}</span>}
    </li>
  );
}
