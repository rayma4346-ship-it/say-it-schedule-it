import { useMemo, useState } from 'react';
import { ChevronRight, Ellipsis, Plus, Sparkles } from 'lucide-react';
import { kindOf, type Occurrence } from '../../../shared/types';
import { comparePriority } from '../../../shared/priority';
import { expandAll } from '../../../shared/recurrence';
import { useApp, useNow } from '../lib/app';
import { TZ } from '../lib/form';
import { daysAway, dueAt, fmtDay, fmtTime } from '../lib/format';
import { ItemRow } from './ItemRow';
import { overdue } from './TodayView';
import { Empty, Menu } from './ui';

const GROUPS = ['Overdue', 'Today', 'Tomorrow', 'This week', 'Later'] as const;
type Group = (typeof GROUPS)[number];

export function DeadlinesView({ onNew }: { onNew: () => void }) {
  const { events, tint, hasKey, flash } = useApp();
  const now = useNow();
  const [picked, setPicked] = useState<string>('all');
  const [showDone, setShowDone] = useState(false);
  const [checking, setChecking] = useState(false);

  const deadlines = useMemo(() => events.filter((e) => kindOf(e) === 'deadline'), [events]);
  const courses = useMemo(() => [...new Set(deadlines.map((e) => e.course).filter((c): c is string => !!c))].sort(), [deadlines]);
  const course = picked !== 'all' && !courses.includes(picked) ? 'all' : picked;

  const { groups, done, open } = useMemo(() => {
    const today = now.startOf('day');
    const occs = expandAll(deadlines.filter((e) => course === 'all' || e.course === course), now.minus({ days: 60 }).toJSDate(), now.plus({ days: 365 }).toJSDate(), TZ);
    const groups = new Map<Group, Occurrence[]>(GROUPS.map((g) => [g, []]));
    groups.set('Overdue', overdue(occs, now));
    // A weekly deadline would fill "Later" with the whole year: show its next three.
    const repeats = new Map<string, number>();
    for (const o of occs.filter((x) => !x.done && dueAt(x) >= now).sort((a, b) => dueAt(a).toMillis() - dueAt(b).toMillis() || comparePriority(a.event.priority, b.event.priority))) {
      if (o.event.rrule) {
        const n = (repeats.get(o.eventId) ?? 0) + 1;
        repeats.set(o.eventId, n);
        if (n > 3) continue;
      }
      const due = dueAt(o);
      groups.get(due.hasSame(today, 'day') ? 'Today' : due.hasSame(today.plus({ days: 1 }), 'day') ? 'Tomorrow' : due < today.plus({ days: 7 }) ? 'This week' : 'Later')!.push(o);
    }
    const done = occs.filter((o) => o.done && dueAt(o) > now.minus({ days: 30 })).sort((a, b) => dueAt(b).toMillis() - dueAt(a).toMillis());
    return { groups, done, open: GROUPS.reduce((n, g) => n + groups.get(g)!.length, 0) };
  }, [deadlines, course, now]);

  const recheck = async () => {
    setChecking(true);
    try {
      const r = await window.api.reassess();
      if (r.ok) flash(r.changed ? `Changed ${r.changed} ${r.changed === 1 ? 'priority' : 'priorities'}` : 'Priorities still look right', r.changed ? 'events' : undefined);
      else flash(r.error ?? "Couldn't check priorities.");
    } finally {
      setChecking(false);
    }
  };

  const when = (g: Group, o: Occurrence) => {
    if (g === 'Today' || g === 'Tomorrow') return o.allDay ? 'Any time' : fmtTime(o.start);
    if (g === 'This week') return dueAt(o).toFormat('ccc');
    return fmtDay(o.start);
  };

  return (
    <div className="page">
      <header className="mb-4 flex items-center gap-1">
        <h1 className="page-title mr-auto">Deadlines</h1>
        <button type="button" className="icon-btn" onClick={onNew} aria-label="New deadline" title="New deadline">
          <Plus size={18} />
        </button>
        <Menu icon={checking ? <span className="spinner" /> : <Ellipsis size={18} />} label="More">
          {(close) => (
            <button
              type="button"
              className="menu-item"
              disabled={!hasKey || checking}
              onClick={() => {
                close();
                void recheck();
              }}
            >
              <Sparkles size={15} className="text-muted" /> Re-check priorities with AI
            </button>
          )}
        </Menu>
      </header>

      {courses.length > 1 && (
        <div className="no-bar -mx-4 mb-6 flex gap-1.5 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0" role="group" aria-label="Filter by course">
          <button type="button" aria-pressed={course === 'all'} className={`pill ${course === 'all' ? 'pill-on' : ''}`} onClick={() => setPicked('all')}>
            All
          </button>
          {courses.map((c) => (
            <button key={c} type="button" aria-pressed={course === c} className={`pill ${tint(c)} ${course === c ? 'pill-on' : ''}`} onClick={() => setPicked(course === c ? 'all' : c)}>
              <span className="dot" /> {c}
            </button>
          ))}
        </div>
      )}

      {!open && !done.length && <Empty title="No deadlines">Add one on Today, import a syllabus in Grades, or connect Brightspace in Settings.</Empty>}
      {!open && done.length > 0 && <Empty title="You're all caught up" />}
      <div className="grid gap-5">
        {GROUPS.map((g) => {
          const list = groups.get(g)!;
          if (!list.length) return null;
          return (
            <section key={g}>
              <h2 className={`section-title mb-1 ${g === 'Overdue' ? 'text-alert' : ''}`}>{g}</h2>
              <ul>
                {list.map((o) => (
                  <ItemRow key={o.key} o={o} when={when(g, o)} late={g === 'Overdue'} extra={g === 'This week' && !o.allDay ? fmtTime(o.start) : g === 'Later' || g === 'Overdue' ? daysAway(o.start) : undefined} />
                ))}
              </ul>
            </section>
          );
        })}
        {done.length > 0 && (
          <section>
            <button type="button" className="section-title mb-1 flex items-center gap-1 hover:text-ink" aria-expanded={showDone} onClick={() => setShowDone((s) => !s)}>
              <ChevronRight size={13} className={`transition-transform ${showDone ? 'rotate-90' : ''}`} /> Done in the last month ({done.length})
            </button>
            {showDone && (
              <ul>
                {done.map((o) => (
                  <ItemRow key={o.key} o={o} when={fmtDay(o.start)} />
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
