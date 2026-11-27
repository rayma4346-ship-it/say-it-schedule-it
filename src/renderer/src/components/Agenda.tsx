import { useEffect, useMemo, useState } from 'react';
import { DateTime } from 'luxon';
import { kindOf, type CalEvent, type Occurrence, type Priority } from '../../../shared/types';
import { comparePriority } from '../../../shared/priority';
import { expandAll } from '../../../shared/recurrence';
import { findConflicts } from '../../../shared/conflicts';
import { TZ } from '../lib/form';
import { dayLabel, fmtTimeRange } from '../lib/format';
import { PriorityBadge } from './PriorityBadge';

type SortMode = 'pinned' | 'priority';

interface Props {
  events: CalEvent[];
  visible: Set<Priority>;
  onOpen: (o: Occurrence) => void;
  onReassess: () => void;
  reassessing: boolean;
  canReassess: boolean;
}

function readSort(): SortMode {
  try {
    return (localStorage.getItem('agendaSort') as SortMode) || 'pinned';
  } catch {
    return 'pinned';
  }
}

/** Next 7 days. High items are pinned to the top of each day. */
export function Agenda({ events, visible, onOpen, onReassess, reassessing, canReassess }: Props) {
  const [sort, setSort] = useState<SortMode>(readSort);
  const [tick, setTick] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setTick(Date.now()), 5 * 60_000);
    return () => clearInterval(t);
  }, []);

  const { days, conflicts } = useMemo(() => {
    const start = DateTime.fromMillis(tick).setZone(TZ).startOf('day');
    const end = start.plus({ days: 7 });
    const occs = expandAll(events, start.toJSDate(), end.toJSDate(), TZ);
    const conflicts = findConflicts(occs, TZ);
    const shown = occs.filter((o) => visible.has(o.event.priority) && !o.event.done);
    const days: { date: string; items: Occurrence[] }[] = [];
    for (let i = 0; i < 7; i++) {
      const d = start.plus({ days: i });
      const dStart = d.toJSDate().getTime();
      const dEnd = d.plus({ days: 1 }).toJSDate().getTime();
      const dateStr = d.toISODate()!;
      const items = shown.filter((o) => {
        if (o.allDay) return o.start <= dateStr && o.end > dateStr;
        const s = Date.parse(o.start);
        const e = Date.parse(o.end);
        return (s < dEnd && e > dStart) || (s === e && s >= dStart && s < dEnd);
      });
      const time = (o: Occurrence) => (o.allDay ? '' : o.start);
      items.sort((a, b) => {
        if (sort === 'priority') return comparePriority(a.event.priority, b.event.priority) || time(a).localeCompare(time(b));
        const ah = a.event.priority === 'High' ? 0 : 1;
        const bh = b.event.priority === 'High' ? 0 : 1;
        return ah - bh || Number(b.allDay) - Number(a.allDay) || time(a).localeCompare(time(b));
      });
      days.push({ date: dateStr, items });
    }
    return { days, conflicts };
  }, [events, visible, sort, tick]);

  const changeSort = (s: SortMode) => {
    setSort(s);
    try {
      localStorage.setItem('agendaSort', s);
    } catch {
      /* ignore */
    }
  };

  return (
    <aside className="flex h-full flex-col overflow-hidden" aria-label="Upcoming 7 days">
      <div className="flex items-center justify-between gap-2 px-3 pt-3 pb-2">
        <h2 className="text-xs text-slate-500">Next 7 days</h2>
        <select className="input w-auto py-0.5 text-xs" value={sort} onChange={(e) => changeSort(e.target.value as SortMode)} aria-label="Sort">
          <option value="pinned">Time (High pinned)</option>
          <option value="priority">Priority</option>
        </select>
      </div>
      <div className="flex-1 overflow-y-auto px-3 pb-3">
        {conflicts.length > 0 && (
          <ul className="mb-3 grid gap-1">
            {conflicts.slice(0, 6).map((c, i) => (
              <li key={i}>
                <button type="button" className="badge-conflict w-full text-left" onClick={() => onOpen(c.suggestMoveEventId === c.b.eventId ? c.b : c.a)}>
                  ⚠ {c.message}
                </button>
              </li>
            ))}
          </ul>
        )}
        {days.map((d) => (
          <section key={d.date} className="mb-3">
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{dayLabel(d.date)}</h3>
            {d.items.length === 0 ? (
              <p className="text-xs text-slate-400 dark:text-slate-500">Nothing scheduled</p>
            ) : (
              <ul className="grid gap-1">
                {d.items.map((o) => (
                  <li key={o.key}>
                    <div
                      role="button"
                      tabIndex={0}
                      className={`agenda-item ${o.event.priority === 'High' ? 'agenda-high' : ''}`}
                      onClick={() => onOpen(o)}
                      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onOpen(o)}
                    >
                      <PriorityBadge
                        priority={o.event.priority}
                        reason={o.event.priorityReason}
                        userSet={o.event.priorityUserSet}
                        compact
                        onCycle={(p) => window.api.setPriority(o.eventId, p)}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium">
                          {kindOf(o.event) === 'deadline' && <span aria-label="deadline">⏰ </span>}
                          {o.event.title}
                        </div>
                        <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                          {kindOf(o.event) === 'deadline' ? (o.allDay ? 'Due' : `Due ${DateTime.fromISO(o.start).setZone(TZ).toFormat('h:mm a')}`) : fmtTimeRange(o)}
                          {o.event.course && ` · ${o.event.course}`}
                          {o.event.location && ` · ${o.event.location}`}
                        </div>
                      </div>
                      {kindOf(o.event) === 'deadline' && (
                        <input
                          type="checkbox"
                          className="mt-1 h-4 w-4 shrink-0"
                          title="Mark done"
                          aria-label={`Mark "${o.event.title}" done`}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => void window.api.setDone(o.eventId, e.target.checked)}
                        />
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
        <button type="button" className="btn mt-1 w-full text-xs" onClick={onReassess} disabled={reassessing || !canReassess} title="Ask the AI to update priorities for the next 30 days based on time pressure. User-set priorities are never changed.">
          {reassessing ? 'Re-assessing…' : '✨ Re-assess priorities with AI'}
        </button>
        <p className="mt-1 text-[11px] text-slate-400">User-set priorities are locked and never changed by AI.</p>
      </div>
    </aside>
  );
}
