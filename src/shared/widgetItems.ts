import { expandAll } from './recurrence';
import { kindOf, PRIORITIES, type CalEvent } from './types';

/** Items for the Android Home screen widget (pure; drawn by UpcomingWidget.java). */
export interface WidgetItem {
  id: string;
  /** Occurrence start key, as the app's focus handler expects it. */
  start: string;
  startMs: number;
  endMs: number;
  allDay: boolean;
  title: string;
  priority: string;
  kind: 'event' | 'deadline';
}

const DAY = 86_400_000;

/** Wall-clock start of an all-day date ("2026-12-17") in the phone's zone. */
const localDateMs = (d: string) => {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(y, m - 1, day).getTime();
};

/**
 * The next items for the Home screen widget: open deadlines from the last week (overdue),
 * and everything else in the next 14 days. Overdue first, then by time; High wins ties.
 */
export function widgetItems(events: CalEvent[], now = new Date(), tz = Intl.DateTimeFormat().resolvedOptions().timeZone): WidgetItem[] {
  const occ = expandAll(events, new Date(now.getTime() - 7 * DAY), new Date(now.getTime() + 14 * DAY), tz);
  const rank = (p: string) => PRIORITIES.indexOf(p as (typeof PRIORITIES)[number]);
  const items: WidgetItem[] = [];
  for (const o of occ) {
    const kind = kindOf(o.event);
    if (kind === 'deadline' && o.event.done) continue;
    let startMs = o.allDay ? localDateMs(o.start) : new Date(o.start).getTime();
    const endMs = o.allDay ? localDateMs(o.end) : new Date(o.end).getTime();
    // An all-day deadline is due at the end of its day.
    if (kind === 'deadline' && o.allDay) startMs = endMs - 60_000;
    if (kind === 'event' && endMs <= now.getTime()) continue;
    items.push({ id: o.eventId, start: o.start, startMs, endMs, allDay: o.allDay, title: o.event.title, priority: o.event.priority, kind });
  }
  const overdue = (i: WidgetItem) => i.kind === 'deadline' && i.startMs < now.getTime();
  items.sort((a, b) => Number(overdue(b)) - Number(overdue(a)) || a.startMs - b.startMs || rank(a.priority) - rank(b.priority));
  return items.slice(0, 20);
}
