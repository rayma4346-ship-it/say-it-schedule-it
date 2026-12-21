import { useMemo, useState, type ReactNode } from 'react';
import { DateTime } from 'luxon';
import { kindOf, type Occurrence } from '../../../shared/types';
import { expandAll } from '../../../shared/recurrence';
import { findConflicts } from '../../../shared/conflicts';
import { worthOf } from '../../../shared/worth';
import { localDay, outreachDue, type Outreach } from '../../../shared/research';
import { useApp, useNow } from '../lib/app';
import { TZ } from '../lib/form';
import { dayLabel, daysAway, dueAt, fmtDay, fmtTime } from '../lib/format';
import { ItemRow } from './ItemRow';
import { Warn } from './ui';

const DAYS = 7;
const BIG_PERCENT = 15;

function onDay(o: Occurrence, day: DateTime): boolean {
  const date = day.toISODate()!;
  if (o.allDay) return o.start <= date && o.end > date;
  const s = Date.parse(o.start);
  const from = day.toMillis();
  const to = day.plus({ days: 1 }).toMillis();
  return (s >= from && s < to) || (s < from && Date.parse(o.end) > from);
}

const byTime = (a: Occurrence, b: Occurrence) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start) || a.event.title.localeCompare(b.event.title);
const isDue = (o: Occurrence) => kindOf(o.event) === 'deadline';
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Unfinished deadlines from the past. For repeating ones only the last week, so an unticked habit doesn't pile up. */
export function overdue(occs: Occurrence[], now: DateTime): Occurrence[] {
  return occs
    .filter((o) => isDue(o) && !o.done && dueAt(o) < now && dueAt(o) > now.minus({ days: o.event.rrule ? 7 : 60 }))
    .sort((a, b) => dueAt(a).toMillis() - dueAt(b).toMillis());
}

export function TodayView({ composer, notices, people, onPerson, onResearch }: { composer: ReactNode; notices: ReactNode; people: Outreach[]; onPerson: (o: Outreach) => void; onResearch: () => void }) {
  const { events, courses, open } = useApp();
  const now = useNow();
  const [allConflicts, setAllConflicts] = useState(false);

  const v = useMemo(() => {
    const today = now.startOf('day');
    const occs = expandAll(events, today.minus({ days: 60 }).toJSDate(), today.plus({ days: 31 }).toJSDate(), TZ);
    const late = overdue(occs, now);
    const lateKeys = new Set(late.map((o) => o.key));
    const days = Array.from({ length: DAYS }, (_, i) => {
      const d = today.plus({ days: i });
      // Finished work disappears from the days ahead, but stays visible today so you can see what you got done.
      return { date: d.toISODate()!, items: occs.filter((o) => onDay(o, d) && !lateKeys.has(o.key) && (i === 0 || !o.done)).sort(byTime) };
    });
    const from = today.plus({ days: DAYS });
    const big = occs
      .filter((o) => !o.done && (o.allDay ? o.start >= from.toISODate()! : Date.parse(o.start) >= from.toMillis()))
      .filter((o) => {
        const w = worthOf(o.event, courses);
        return (o.event.priority === 'High' && (!o.event.rrule || isDue(o))) || (w?.percent ?? 0) >= BIG_PERCENT;
      })
      .sort((a, b) => a.start.localeCompare(b.start))
      .slice(0, 4);
    const week = occs.filter((o) => Date.parse(o.end) > now.toMillis() && Date.parse(o.start) < from.toMillis());
    return { late, days, big, conflicts: findConflicts(week, TZ) };
  }, [events, courses, now]);

  const followUps = useMemo(() => {
    const t = localDay(now.toJSDate());
    return people.map((o) => ({ o, due: outreachDue(o, t) })).filter((x) => x.due).sort((a, b) => a.due!.on.localeCompare(b.due!.on));
  }, [people, now]);

  const [today, ...ahead] = v.days;
  const over = (o: Occurrence) => !isDue(o) && !o.allDay && Date.parse(o.end) <= now.toMillis();
  const left = today.items.filter((o) => !over(o) && !o.done);
  const nEvents = left.filter((o) => !isDue(o)).length;
  const nDue = left.filter(isDue).length;
  const summary = left.length ? [nEvents && plural(nEvents, 'event'), nDue && plural(nDue, 'deadline')].filter(Boolean).join(', ') + (left.length < today.items.length ? ' left today' : ' today') : today.items.length ? 'All done for today' : 'Nothing on today';
  const shownConflicts = allConflicts ? v.conflicts : v.conflicts.slice(0, 1);
  const next = ahead.filter((d) => d.items.length);
  const when = (o: Occurrence, date: string) => (o.allDay ? (isDue(o) ? 'Any time' : 'All day') : !isDue(o) && DateTime.fromISO(o.start).setZone(TZ).toISODate()! < date ? 'All day' : fmtTime(o.start));

  return (
    <div className="page grid grid-cols-[minmax(0,1fr)] gap-5">
      <header>
        <h1 className="page-title">{now.toFormat('cccc, LLLL d')}</h1>
        <p className="mt-0.5 text-muted">{summary}</p>
      </header>
      {composer}
      {notices}
      {v.conflicts.length > 0 && (
        <div className="grid gap-1">
          {shownConflicts.map((c, i) => (
            <button key={i} type="button" className="text-left hover:underline" onClick={() => open(c.suggestMoveEventId === c.b.eventId ? c.b : c.a)}>
              <Warn>{c.message}</Warn>
            </button>
          ))}
          {!allConflicts && v.conflicts.length > 1 && (
            <button type="button" className="link w-fit pl-5 text-xs text-muted" onClick={() => setAllConflicts(true)}>
              {plural(v.conflicts.length - 1, 'more overlap')} this week
            </button>
          )}
        </div>
      )}

      {v.late.length > 0 && (
        <Section title="Overdue" alert>
          {v.late.map((o) => (
            <ItemRow key={o.key} o={o} when={fmtDay(o.start)} late />
          ))}
        </Section>
      )}
      <Section title="Today">
        {today.items.map((o) => (
          <ItemRow key={o.key} o={o} when={when(o, today.date)} dim={over(o)} />
        ))}
        {!today.items.length && <li className="py-1 text-faint">Free day</li>}
      </Section>
      {followUps.length > 0 && (
        <Section title="Research">
          {followUps.slice(0, 3).map(({ o, due }) => (
            <li key={o.id} className="row" role="button" tabIndex={0} onClick={() => onPerson(o)} onKeyDown={(e) => e.key === 'Enter' && onPerson(o)}>
              <span className="w-16 shrink-0 text-right text-xs leading-5 text-muted">{fmtDay(due!.on)}</span>
              <span className="cc flex w-4.5 shrink-0 justify-center">
                <span className="bar" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{o.name}</span>
                <span className="block truncate text-xs text-muted">{[due!.label, o.institution].filter(Boolean).join(' · ')}</span>
              </span>
            </li>
          ))}
          {followUps.length > 3 && (
            <li>
              <button type="button" className="link ml-26 text-xs text-muted" onClick={onResearch}>
                {followUps.length - 3} more in Research
              </button>
            </li>
          )}
        </Section>
      )}
      {next.map((d) => (
        <Section key={d.date} title={dayLabel(d.date)}>
          {d.items.map((o) => (
            <ItemRow key={o.key} o={o} when={when(o, d.date)} />
          ))}
        </Section>
      ))}
      {v.big.length > 0 && (
        <Section title="Coming up">
          {v.big.map((o) => (
            <ItemRow key={o.key} o={o} when={fmtDay(o.start)} extra={daysAway(o.start)} />
          ))}
        </Section>
      )}
    </div>
  );
}

function Section({ title, alert, children }: { title: string; alert?: boolean; children: ReactNode }) {
  return (
    <section>
      <h2 className={`section-title mb-1 ${alert ? 'text-alert' : ''}`}>{title}</h2>
      <ul>{children}</ul>
    </section>
  );
}
