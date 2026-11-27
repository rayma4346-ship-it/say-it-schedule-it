import { DateTime } from 'luxon';
import { kindOf, type CalEvent, type Occurrence } from './types';
import { comparePriority } from './priority';
import { expandAll } from './recurrence';

export interface Conflict {
  a: Occurrence;
  b: Occurrence;
  /** The event we suggest moving (the lower-priority one), or null when priorities are equal. */
  suggestMoveEventId: string | null;
  message: string;
}

/** Find overlapping timed occurrences. All-day items don't conflict with timed ones. */
export function findConflicts(occs: Occurrence[], tz: string, onlyInvolving?: Set<string>): Conflict[] {
  // Deadlines are moments, not blocks of time, so they never "overlap" anything.
  const timed = occs.filter((o) => !o.allDay && kindOf(o.event) === 'event').sort((x, y) => x.start.localeCompare(y.start));
  const out: Conflict[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < timed.length; i++) {
    const a = timed[i];
    const aEnd = new Date(a.end).getTime();
    for (let j = i + 1; j < timed.length; j++) {
      const b = timed[j];
      if (new Date(b.start).getTime() >= aEnd) break;
      if (a.eventId === b.eventId) continue;
      if (onlyInvolving && !onlyInvolving.has(a.eventId) && !onlyInvolving.has(b.eventId)) continue;
      const pairKey = [a.key, b.key].sort().join('|');
      if (seen.has(pairKey)) continue;
      seen.add(pairKey);
      out.push(describeConflict(a, b, tz));
    }
  }
  return out;
}

export function describeConflict(a: Occurrence, b: Occurrence, tz: string): Conflict {
  const when = DateTime.fromISO(a.start > b.start ? a.start : b.start, { zone: 'utc' }).setZone(tz).toFormat('ccc LLL d, h:mm a');
  if (a.start === b.start && a.end === b.end && a.event.title.trim().toLowerCase() === b.event.title.trim().toLowerCase()) {
    return { a, b, suggestMoveEventId: null, message: `"${a.event.title}" on ${when} looks like a duplicate.` };
  }
  const cmp = comparePriority(a.event.priority, b.event.priority);
  if (cmp === 0) {
    return {
      a,
      b,
      suggestMoveEventId: null,
      message: `"${a.event.title}" and "${b.event.title}" overlap (${when}, both ${a.event.priority}) - consider moving one.`,
    };
  }
  const [hi, lo] = cmp < 0 ? [a, b] : [b, a];
  return {
    a: hi,
    b: lo,
    suggestMoveEventId: lo.eventId,
    message: `${hi.event.priority} "${hi.event.title}" overlaps ${lo.event.priority} "${lo.event.title}" (${when}) - suggest moving "${lo.event.title}".`,
  };
}

/** Conflicts that involve at least one of `drafts`, checked against each other and against saved events. */
export function conflictsForDrafts(drafts: CalEvent[], existing: CalEvent[], tz: string, horizonDays = 60): Conflict[] {
  if (!drafts.length) return [];
  const starts = drafts.map((d) => DateTime.fromISO(d.start, { zone: d.allDay ? tz : 'utc' }).toJSDate().getTime());
  const from = new Date(Math.min(...starts) - 86_400_000);
  const hasRecurring = drafts.some((d) => d.rrule);
  const ends = drafts.map((d) => DateTime.fromISO(d.end, { zone: d.allDay ? tz : 'utc' }).toJSDate().getTime());
  const to = new Date(Math.max(...ends, hasRecurring ? from.getTime() + horizonDays * 86_400_000 : 0) + 86_400_000);
  const ids = new Set(drafts.map((d) => d.id));
  const occs = expandAll([...existing.filter((e) => !ids.has(e.id)), ...drafts], from, to, tz);
  return findConflicts(occs, tz, ids);
}
