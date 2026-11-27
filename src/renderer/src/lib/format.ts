import { DateTime } from 'luxon';
import { TZ } from './form';

export function fmtTimeRange(o: { start: string; end: string; allDay: boolean }): string {
  if (o.allDay) return 'All day';
  const s = DateTime.fromISO(o.start).setZone(TZ);
  const e = DateTime.fromISO(o.end).setZone(TZ);
  const sameDay = s.hasSame(e, 'day') || (e.hour === 0 && e.minute === 0 && e.diff(s, 'hours').hours <= 24);
  return sameDay ? `${s.toFormat('h:mm a')} – ${e.toFormat('h:mm a')}` : `${s.toFormat('h:mm a')} – ${e.toFormat('ccc h:mm a')}`;
}

/** Deadlines read as "Due Fri Dec 4, 11:59 PM". */
export function fmtDue(o: { start: string; allDay: boolean }): string {
  if (o.allDay) return `Due ${DateTime.fromISO(o.start).toFormat('ccc LLL d')}`;
  return `Due ${DateTime.fromISO(o.start).setZone(TZ).toFormat("ccc LLL d, h:mm a")}`;
}

/** "in 3 days", "in 5 hours", "2 days ago" */
export function fmtCountdown(o: { start: string; allDay: boolean }): string {
  const due = o.allDay ? DateTime.fromISO(o.start, { zone: TZ }).endOf('day') : DateTime.fromISO(o.start).setZone(TZ);
  return due.toRelative({ style: 'short' }) ?? '';
}

export function fmtItemWhen(o: { start: string; end: string; allDay: boolean; event?: { kind?: string; source?: string } ; kind?: string; source?: string }): string {
  const k = o.event ? (o.event.kind ?? (o.event.source === 'sync' ? 'deadline' : 'event')) : (o.kind ?? (o.source === 'sync' ? 'deadline' : 'event'));
  return k === 'deadline' ? fmtDue(o) : fmtWhen(o);
}

export function fmtWhen(o: { start: string; end: string; allDay: boolean }): string {
  if (o.allDay) {
    const s = DateTime.fromISO(o.start);
    const last = DateTime.fromISO(o.end).minus({ days: 1 });
    return last > s ? `${s.toFormat('ccc LLL d')} – ${last.toFormat('ccc LLL d')} · all day` : `${s.toFormat('ccc LLL d')} · all day`;
  }
  const s = DateTime.fromISO(o.start).setZone(TZ);
  return `${s.toFormat('ccc LLL d')} · ${fmtTimeRange(o)}`;
}

export function dayLabel(date: string): string {
  const d = DateTime.fromISO(date, { zone: TZ });
  const today = DateTime.now().setZone(TZ).startOf('day');
  const diff = Math.round(d.diff(today, 'days').days);
  if (diff === 0) return `Today · ${d.toFormat('ccc LLL d')}`;
  if (diff === 1) return `Tomorrow · ${d.toFormat('ccc LLL d')}`;
  return d.toFormat('cccc · LLL d');
}
