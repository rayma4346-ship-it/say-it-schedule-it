import { DateTime } from 'luxon';
import { RRule } from 'rrule';
import type { CalEvent, Occurrence } from './types';
import type { AiEvent } from './schema';

export type Freq = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
export const WEEKDAY_CODES = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'] as const;
export type WeekdayCode = (typeof WEEKDAY_CODES)[number];

export interface SimpleRecurrence {
  freq: Freq;
  interval: number;
  byDay: WeekdayCode[];
  /** Inclusive last date YYYY-MM-DD, local. */
  until: string | null;
  count: number | null;
}

export function simpleToRRule(r: SimpleRecurrence): string {
  const parts = [`FREQ=${r.freq}`];
  if (r.interval && r.interval > 1) parts.push(`INTERVAL=${Math.floor(r.interval)}`);
  if (r.byDay.length && r.freq === 'WEEKLY') parts.push(`BYDAY=${r.byDay.join(',')}`);
  if (r.until) parts.push(`UNTIL=${r.until.replace(/-/g, '')}T235959`);
  else if (r.count && r.count > 0) parts.push(`COUNT=${Math.floor(r.count)}`);
  return parts.join(';');
}

export function aiRecurrenceToRRule(rec: AiEvent['recurrence']): string | null {
  if (!rec) return null;
  return simpleToRRule({
    freq: rec.freq,
    interval: rec.interval > 0 ? rec.interval : 1,
    byDay: rec.byDay,
    until: rec.until,
    count: rec.count,
  });
}

export function parseRRuleParts(rrule: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of rrule.replace(/^RRULE:/i, '').split(';')) {
    const [k, v] = part.split('=');
    if (k && v !== undefined) out[k.toUpperCase()] = v;
  }
  return out;
}

/** Best-effort conversion of an RRULE into the simple editor model. Returns null if it has unsupported parts. */
export function rruleToSimple(rrule: string): SimpleRecurrence | null {
  const p = parseRRuleParts(rrule);
  const freq = p.FREQ as Freq;
  if (!['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(freq)) return null;
  const supported = new Set(['FREQ', 'INTERVAL', 'BYDAY', 'UNTIL', 'COUNT', 'WKST']);
  if (Object.keys(p).some((k) => !supported.has(k))) return null;
  const byDay = (p.BYDAY ? p.BYDAY.split(',') : []) as WeekdayCode[];
  if (byDay.some((d) => !WEEKDAY_CODES.includes(d))) return null;
  const until = p.UNTIL ? `${p.UNTIL.slice(0, 4)}-${p.UNTIL.slice(4, 6)}-${p.UNTIL.slice(6, 8)}` : null;
  return { freq, interval: p.INTERVAL ? Number(p.INTERVAL) : 1, byDay, until, count: p.COUNT ? Number(p.COUNT) : null };
}

const DAY_NAMES: Record<string, string> = { MO: 'Mon', TU: 'Tue', WE: 'Wed', TH: 'Thu', FR: 'Fri', SA: 'Sat', SU: 'Sun' };

export function describeRRule(rrule: string | null): string {
  if (!rrule) return '';
  const s = rruleToSimple(rrule);
  if (!s) return 'Repeats (custom rule)';
  const unit = { DAILY: 'day', WEEKLY: 'week', MONTHLY: 'month', YEARLY: 'year' }[s.freq];
  let text = s.interval > 1 ? `Every ${s.interval} ${unit}s` : `Every ${unit}`;
  if (s.freq === 'WEEKLY' && s.byDay.length) text = (s.interval > 1 ? `Every ${s.interval} weeks on ` : 'Every ') + s.byDay.map((d) => DAY_NAMES[d]).join(', ');
  if (s.until) text += ` until ${DateTime.fromISO(s.until).toFormat('LLL d, yyyy')}`;
  else if (s.count) text += `, ${s.count} times`;
  return text;
}

/** Wall-clock DateTime -> "floating" Date whose UTC fields equal the wall-clock fields (rrule.js convention). */
function toFloating(dt: DateTime): Date {
  return new Date(Date.UTC(dt.year, dt.month - 1, dt.day, dt.hour, dt.minute, dt.second));
}
function fromFloating(d: Date, tz: string): DateTime {
  return DateTime.fromObject(
    {
      year: d.getUTCFullYear(),
      month: d.getUTCMonth() + 1,
      day: d.getUTCDate(),
      hour: d.getUTCHours(),
      minute: d.getUTCMinutes(),
      second: d.getUTCSeconds(),
    },
    { zone: tz },
  );
}

export function normalizeInstant(iso: string): string {
  return new Date(iso).toISOString();
}

/** Real start/end instants of an all-day date range in a zone. */
export function allDayBounds(startDate: string, endDate: string, tz: string): { start: Date; end: Date } {
  return {
    start: DateTime.fromISO(startDate, { zone: tz }).startOf('day').toJSDate(),
    end: DateTime.fromISO(endDate, { zone: tz }).startOf('day').toJSDate(),
  };
}

export function occurrenceBounds(o: { start: string; end: string; allDay: boolean }, tz: string): { start: Date; end: Date } {
  if (o.allDay) return allDayBounds(o.start, o.end, tz);
  return { start: new Date(o.start), end: new Date(o.end) };
}

/**
 * Expand an event into the occurrences that overlap [rangeStart, rangeEnd).
 * Recurrence is evaluated on wall-clock time in the event's zone, so a 10:00 class stays at 10:00 across DST.
 * All-day occurrences are compared against the range in `viewZone` (defaults to the event's zone).
 */
export function expandEvent(event: CalEvent, rangeStart: Date, rangeEnd: Date, viewZone?: string, limit = 2000): Occurrence[] {
  const tz = event.timeZone || 'UTC';
  const vz = viewZone ?? tz;
  const out: Occurrence[] = [];
  const exdates = new Set(event.exdates.map((x) => (event.allDay ? x : normalizeInstant(x))));
  const doneDates = new Set(event.rrule ? (event.doneDates ?? []) : []);
  const push = (start: string, end: string) => {
    if (exdates.has(start)) return;
    const b = occurrenceBounds({ start, end, allDay: event.allDay }, vz);
    if (b.start < rangeEnd && b.end > rangeStart) {
      out.push({ key: `${event.id}::${start}`, eventId: event.id, start, end, allDay: event.allDay, done: !!event.done || doneDates.has(start), event });
    }
  };

  if (!event.rrule) {
    push(event.allDay ? event.start : normalizeInstant(event.start), event.allDay ? event.end : normalizeInstant(event.end));
    return out;
  }

  let opts;
  try {
    opts = RRule.parseString(event.rrule.replace(/^RRULE:/i, ''));
  } catch {
    push(event.allDay ? event.start : normalizeInstant(event.start), event.allDay ? event.end : normalizeInstant(event.end));
    return out;
  }

  if (event.allDay) {
    const spanDays = Math.max(1, Math.round(DateTime.fromISO(event.end).diff(DateTime.fromISO(event.start), 'days').days));
    const dtstart = toFloating(DateTime.fromISO(event.start, { zone: 'utc' }));
    const rule = new RRule({ ...opts, dtstart });
    const from = toFloating(DateTime.fromJSDate(rangeStart, { zone: vz }).minus({ days: spanDays + 1 }));
    const to = toFloating(DateTime.fromJSDate(rangeEnd, { zone: vz }).plus({ days: 1 }));
    for (const d of rule.between(from, to, true).slice(0, limit)) {
      const startDate = DateTime.fromJSDate(d, { zone: 'utc' }).toISODate()!;
      push(startDate, DateTime.fromISO(startDate, { zone: 'utc' }).plus({ days: spanDays }).toISODate()!);
    }
    return out;
  }

  const startUtc = DateTime.fromISO(event.start, { zone: 'utc' });
  const durationMs = Math.max(0, new Date(event.end).getTime() - new Date(event.start).getTime());
  const wallStart = startUtc.setZone(tz);
  const rule = new RRule({ ...opts, dtstart: toFloating(wallStart) });
  const from = toFloating(DateTime.fromJSDate(rangeStart, { zone: tz }).minus({ milliseconds: durationMs, days: 1 }));
  const to = toFloating(DateTime.fromJSDate(rangeEnd, { zone: tz }).plus({ days: 1 }));
  for (const d of rule.between(from, to, true).slice(0, limit)) {
    const s = fromFloating(d, tz).toUTC();
    push(s.toJSDate().toISOString(), new Date(s.toMillis() + durationMs).toISOString());
  }
  return out;
}

export function expandAll(events: CalEvent[], rangeStart: Date, rangeEnd: Date, viewZone?: string): Occurrence[] {
  const all: Occurrence[] = [];
  for (const e of events) all.push(...expandEvent(e, rangeStart, rangeEnd, viewZone));
  return all;
}
