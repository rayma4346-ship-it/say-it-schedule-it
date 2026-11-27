import { DateTime } from 'luxon';
import type { CalEvent, CalendarSource } from './types';
import { addDays } from './dates';

/** Minimal shapes of the Notion API objects we read (API version 2022-06-28). */
export interface NotionProperty {
  id?: string;
  type: string;
  title?: { plain_text: string }[];
  rich_text?: { plain_text: string }[];
  date?: { start: string; end: string | null; time_zone?: string | null } | null;
  checkbox?: boolean;
  status?: { name: string } | null;
  select?: { name: string } | null;
  multi_select?: { name: string }[];
}
export interface NotionPage {
  id: string;
  url?: string;
  archived?: boolean;
  in_trash?: boolean;
  properties: Record<string, NotionProperty>;
}
export interface NotionDatabase {
  id: string;
  title?: { plain_text: string }[];
  properties: Record<string, { type: string }>;
}

/** Pick the date property to use: prefer names like "Due", "Deadline", "Date". */
export function pickDateProperty(props: Record<string, { type: string }>): string | null {
  const dates = Object.entries(props).filter(([, p]) => p.type === 'date').map(([name]) => name);
  if (!dates.length) return null;
  return dates.find((n) => /due|deadline/i.test(n)) ?? dates.find((n) => /date|when/i.test(n)) ?? dates[0];
}

export function databaseTitle(db: NotionDatabase): string {
  return (db.title ?? []).map((t) => t.plain_text).join('').trim() || 'Untitled database';
}

const DONE_WORDS = /^(done|complete|completed|finished|submitted|closed|graded)$/i;

/** True if the page is marked done/complete (checkbox "Done", status "Complete", ...). */
export function isDone(page: NotionPage): boolean {
  for (const [name, p] of Object.entries(page.properties)) {
    if (p.type === 'checkbox' && p.checkbox && /done|complete|finished|submitted/i.test(name)) return true;
    if (p.type === 'status' && p.status && DONE_WORDS.test(p.status.name.trim())) return true;
    if (p.type === 'select' && p.select && /status|state|progress/i.test(name) && DONE_WORDS.test(p.select.name.trim())) return true;
  }
  return false;
}

/** A "Course"/"Class"/"Subject" property, if the database has one. */
export function courseOf(page: NotionPage): string | null {
  for (const [name, p] of Object.entries(page.properties)) {
    if (!/^(course|class|subject|module|unit)s?$/i.test(name.trim())) continue;
    if (p.type === 'select' && p.select?.name) return p.select.name;
    if (p.type === 'multi_select' && p.multi_select?.[0]?.name) return p.multi_select[0].name;
    if (p.type === 'rich_text' && p.rich_text?.length) return p.rich_text.map((t) => t.plain_text).join('').trim() || null;
  }
  return null;
}

/** Convert one Notion page into an event, or null if it has no date or is done. */
export function notionPageToEvent(page: NotionPage, dateProperty: string, source: CalendarSource, tz: string, nowIso: string): CalEvent | null {
  if (page.archived || page.in_trash || isDone(page)) return null;
  const dp = page.properties[dateProperty];
  if (!dp || dp.type !== 'date' || !dp.date?.start) return null;
  const titleProp = Object.values(page.properties).find((p) => p.type === 'title');
  const title = (titleProp?.title ?? []).map((t) => t.plain_text).join('').trim() || 'Untitled';
  const zone = dp.date.time_zone || tz;
  const { start, end } = dp.date;
  let ev: Pick<CalEvent, 'allDay' | 'start' | 'end'>;
  if (!start.includes('T')) {
    const last = end && !end.includes('T') && end >= start ? end : start;
    ev = { allDay: true, start, end: addDays(last, 1) };
  } else {
    const s = DateTime.fromISO(start, { zone });
    if (!s.isValid) return null;
    const e = end ? DateTime.fromISO(end, { zone }) : null;
    const startIso = s.toUTC().toJSDate().toISOString();
    const endIso = e && e.isValid && e > s ? e.toUTC().toJSDate().toISOString() : new Date(s.toMillis() + 30 * 60_000).toISOString();
    ev = { allDay: false, start: startIso, end: endIso };
  }
  return {
    id: page.id.replace(/-/g, ''),
    title,
    ...ev,
    timeZone: tz,
    location: '',
    notes: page.url ? `Open in Notion: ${page.url}` : '',
    rrule: null,
    exdates: [],
    priority: 'Medium',
    priorityReason: '',
    priorityUserSet: false,
    flags: [],
    kind: 'deadline',
    ...(courseOf(page) ? { course: courseOf(page)! } : {}),
    source: 'sync',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}
