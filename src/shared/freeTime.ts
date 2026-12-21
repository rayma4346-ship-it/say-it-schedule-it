import { DateTime } from 'luxon';
import { kindOf, type CalEvent } from './types';
import { expandAll } from './recurrence';

export interface FreeSlot {
  date: string;
  start: string;
  end: string;
  minutes: number;
}

/** Open stretches between timed events, day by day, inside waking hours. Deadlines and all-day items don't block time. */
export function freeSlots(events: CalEvent[], from: DateTime, to: DateTime, opts: { dayStart: string; dayEnd: string; minMinutes: number }): FreeSlot[] {
  const tz = from.zoneName ?? 'UTC';
  const busy = expandAll(
    events.filter((e) => !e.allDay && kindOf(e) === 'event'),
    from.startOf('day').toJSDate(),
    to.endOf('day').toJSDate(),
    tz,
  )
    .map((o) => ({ s: Date.parse(o.start), e: Date.parse(o.end) }))
    .sort((a, b) => a.s - b.s);
  const at = (day: DateTime, hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    return day.set({ hour: h, minute: m, second: 0, millisecond: 0 }).toMillis();
  };
  const out: FreeSlot[] = [];
  for (let day = from.startOf('day'); day <= to; day = day.plus({ days: 1 })) {
    let cursor = Math.max(at(day, opts.dayStart), from.toMillis());
    const dayEnd = at(day, opts.dayEnd);
    const add = (s: number, e: number) => {
      const minutes = Math.floor((e - s) / 60_000);
      if (minutes >= opts.minMinutes) out.push({ date: day.toISODate()!, start: DateTime.fromMillis(s, { zone: tz }).toFormat('HH:mm'), end: DateTime.fromMillis(e, { zone: tz }).toFormat('HH:mm'), minutes });
    };
    for (const b of busy) {
      if (b.e <= cursor) continue;
      if (b.s >= dayEnd) break;
      add(cursor, b.s);
      cursor = Math.max(cursor, b.e);
    }
    add(cursor, dayEnd);
  }
  return out;
}
