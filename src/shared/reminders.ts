import { DateTime } from 'luxon';
import { kindOf, type CalEvent, type Priority, type ReminderLeadTimes } from './types';
import { expandEvent } from './recurrence';
import { wallToInstant } from './dates';

export interface Reminder {
  key: string;
  eventId: string;
  title: string;
  kind: 'event' | 'deadline';
  priority: Priority;
  allDay: boolean;
  location: string;
  occurrenceStart: string;
  /** Real instant the occurrence starts (all-day: the anchor time on that day). */
  anchor: string;
  fireAt: string;
  leadMinutes: number;
}

export interface ReminderConfig {
  reminderLeadTimes: ReminderLeadTimes;
  /** HH:mm local; all-day items are anchored to this time on their day. */
  allDayReminderTime: string;
}

/**
 * All reminders whose fire time falls in [from, to].
 * Lead times are per priority (minutes before start). Lead times are measured in real elapsed time,
 * so "1 day before" a 9:00 event the day after a DST change fires at 8:00 or 10:00 wall time.
 */
export function computeReminders(events: CalEvent[], cfg: ReminderConfig, from: Date, to: Date): Reminder[] {
  const out: Reminder[] = [];
  for (const ev of events) {
    if (ev.done) continue;
    const leads = (cfg.reminderLeadTimes[ev.priority] ?? []).filter((m) => Number.isFinite(m) && m >= 0);
    if (!leads.length) continue;
    const maxLead = Math.max(...leads);
    // Occurrences that could have a reminder inside [from, to].
    const occs = expandEvent(ev, from, new Date(to.getTime() + (maxLead + 24 * 60) * 60_000));
    for (const o of occs) {
      if (o.done) continue;
      const anchor = o.allDay ? wallToInstant(o.start, cfg.allDayReminderTime, ev.timeZone) : o.start;
      const anchorMs = new Date(anchor).getTime();
      for (const lead of leads) {
        const fire = anchorMs - lead * 60_000;
        if (fire < from.getTime() || fire > to.getTime()) continue;
        out.push({
          key: `${o.key}::${lead}`,
          eventId: ev.id,
          title: ev.title,
          kind: kindOf(ev),
          priority: ev.priority,
          allDay: o.allDay,
          location: ev.location,
          occurrenceStart: o.start,
          anchor,
          fireAt: new Date(fire).toISOString(),
          leadMinutes: lead,
        });
      }
    }
  }
  return out.sort((a, b) => a.fireAt.localeCompare(b.fireAt));
}

/**
 * Reminders that should fire now: fire time has passed, within the catch-up window
 * (so a laptop waking from sleep still shows a reminder from a few minutes ago, but
 * an app started days later doesn't flood you), and not already shown.
 */
export function dueReminders(events: CalEvent[], cfg: ReminderConfig, now: Date, fired: Set<string>, catchUpMinutes = 30): Reminder[] {
  const from = new Date(now.getTime() - catchUpMinutes * 60_000);
  return computeReminders(events, cfg, from, now).filter((r) => !fired.has(r.key));
}

export function formatLead(minutes: number): string {
  if (minutes === 0) return 'at start';
  if (minutes % 1440 === 0) return `${minutes / 1440} day${minutes === 1440 ? '' : 's'} before`;
  if (minutes % 60 === 0) return `${minutes / 60} hour${minutes === 60 ? '' : 's'} before`;
  return `${minutes} min before`;
}

export function reminderBody(r: Reminder, tz: string, now: Date): string {
  const start = DateTime.fromISO(r.anchor, { zone: 'utc' }).setZone(tz);
  const nowDt = DateTime.fromJSDate(now, { zone: tz });
  const dayDiff = Math.round(start.startOf('day').diff(nowDt.startOf('day'), 'days').days);
  const dayLabel = dayDiff === 0 ? 'Today' : dayDiff === 1 ? 'Tomorrow' : start.toFormat('cccc LLL d');
  const when = r.kind === 'deadline' ? (r.allDay ? `Due ${dayLabel.toLowerCase()}` : `Due ${dayLabel.toLowerCase()} at ${start.toFormat('h:mm a')}`) : r.allDay ? `${dayLabel} (all day)` : `${dayLabel} at ${start.toFormat('h:mm a')}`;
  return [when, r.location].filter(Boolean).join(' · ');
}

/** Drop fired keys for occurrences that are well in the past. */
export function pruneFired(fired: Iterable<string>, now: Date, keepDays = 3): string[] {
  const cutoff = now.getTime() - keepDays * 86_400_000;
  return [...fired].filter((k) => {
    const parts = k.split('::');
    const t = new Date(parts[1] ?? '').getTime();
    return Number.isNaN(t) || t >= cutoff;
  });
}
