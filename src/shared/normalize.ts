import { DateTime } from 'luxon';
import type { AiEvent, AiResponse } from './schema';
import type { CalEvent, DraftEvent, Flag, ItemKind } from './types';
import { addDays, daysBetween, instantToWall, isValidDate, localDate, parseTime, resolveRelativeDate, wallToInstant } from './dates';
import { aiRecurrenceToRRule } from './recurrence';
import { applyExplicitOverride } from './priority';

export interface FormTimes {
  allDay: boolean;
  /** Start date YYYY-MM-DD */
  date: string;
  /** HH:mm, ignored for all-day */
  startTime: string;
  /** Inclusive end date for all-day; end date for timed (may be the next day) */
  endDate: string;
  /** HH:mm, ignored for all-day */
  endTime: string;
}

/**
 * Turn wall-clock form fields into stored start/end.
 * Timed: if the end is not after the start on the same date, the event is assumed to cross midnight.
 */
export function formTimesToStartEnd(f: FormTimes, tz: string): { start: string; end: string; crossedMidnight: boolean } {
  if (f.allDay) {
    const endInclusive = f.endDate && f.endDate >= f.date ? f.endDate : f.date;
    return { start: f.date, end: addDays(endInclusive, 1), crossedMidnight: false };
  }
  const start = wallToInstant(f.date, f.startTime, tz);
  let endDate = f.endDate && f.endDate >= f.date ? f.endDate : f.date;
  let end = wallToInstant(endDate, f.endTime, tz);
  let crossedMidnight = false;
  if (new Date(end) <= new Date(start) && endDate === f.date) {
    endDate = addDays(f.date, 1);
    end = wallToInstant(endDate, f.endTime, tz);
    crossedMidnight = true;
  }
  if (new Date(end) <= new Date(start)) end = new Date(new Date(start).getTime() + 60 * 60_000).toISOString();
  return { start, end, crossedMidnight };
}

/** Stored event -> wall-clock form fields (inverse of formTimesToStartEnd). */
export function startEndToFormTimes(e: Pick<CalEvent, 'allDay' | 'start' | 'end'>, tz: string): FormTimes {
  if (e.allDay) {
    return { allDay: true, date: e.start, startTime: '09:00', endDate: addDays(e.end, -1), endTime: '10:00' };
  }
  const s = instantToWall(e.start, tz);
  const en = instantToWall(e.end, tz);
  return { allDay: false, date: s.date, startTime: s.time, endDate: en.date, endTime: en.time };
}


function newId(): string {
  return globalThis.crypto.randomUUID();
}

/**
 * Convert one model-extracted item into a draft event:
 *  - re-resolves relative date phrases deterministically and flags disagreements/ambiguity
 *  - converts local wall-clock times to UTC instants (DST-safe)
 *  - handles all-day items, "midnight"/"24:00", and events that cross midnight
 *  - fills in defaults *visibly* (grey "assumed" notes), never silently
 *  - applies explicit priority overrides from the user's wording
 */
export function normalizeAiEvent(ai: AiEvent, now: Date, tz: string, id: string = newId()): DraftEvent {
  const flags: Flag[] = ai.flags.map((f) => ({ field: f.field, message: f.message, level: 'check' as const }));
  const today = localDate(now, tz);

  let date = ai.date;
  let endDate = ai.endDate && isValidDate(ai.endDate) ? ai.endDate : null;

  if (ai.dateText && !ai.recurrence) {
    const resolved = resolveRelativeDate(ai.dateText, now, tz);
    if (resolved) {
      if (isValidDate(date) && resolved.date !== date) {
        flags.push({
          field: 'date',
          level: 'check',
          message: `"${ai.dateText}" resolved to ${DateTime.fromISO(resolved.date).toFormat('ccc LLL d')} (AI suggested ${DateTime.fromISO(date).toFormat('ccc LLL d')})`,
        });
      }
      if (endDate && isValidDate(date)) endDate = addDays(resolved.date, daysBetween(date, endDate));
      date = resolved.date;
      if (resolved.ambiguity) flags.push({ field: 'date', level: 'check', message: resolved.ambiguity });
    }
  }
  if (!isValidDate(date)) {
    flags.push({ field: 'date', level: 'check', message: `Couldn't read a date${ai.dateText ? ` from "${ai.dateText}"` : ''} - set to today` });
    date = today;
    endDate = null;
  }
  if (endDate && endDate < date) endDate = null;

  const kind: ItemKind = ai.kind === 'deadline' ? 'deadline' : 'event';
  let allDay = ai.allDay;
  let startTime = ai.startTime ? ai.startTime.trim() : null;
  if (!allDay && (!startTime || parseTime(startTime) === null)) {
    allDay = true;
    // "Due Friday" with no time is normal for a deadline; for an event it's worth a check.
    if (kind === 'event') flags.push({ field: 'time', level: 'check', message: 'No time given - added as an all-day item' });
  }

  let start: string;
  let end: string;
  if (allDay) {
    const r = formTimesToStartEnd({ allDay: true, date, startTime: '00:00', endDate: endDate ?? date, endTime: '00:00' }, tz);
    start = r.start;
    end = r.end;
  } else {
    const st = startTime!;
    const startMins = parseTime(st)!;
    // "24:00" on a date = midnight at the end of that day.
    start = wallToInstant(date, st, tz);
    if (startMins === 24 * 60) {
      const w = instantToWall(start, tz);
      date = w.date;
      startTime = w.time;
    }
    const endMins = ai.endTime ? parseTime(ai.endTime) : null;
    if (ai.endTime && endMins !== null) {
      const r = formTimesToStartEnd({ allDay: false, date, startTime: startTime!, endDate: endDate ?? date, endTime: ai.endTime }, tz);
      end = r.end;
      if (r.crossedMidnight) flags.push({ field: 'end', level: 'assumed', message: 'Ends after midnight (next day)' });
    } else if (ai.durationMinutes && ai.durationMinutes > 0) {
      end = new Date(new Date(start).getTime() + Math.round(ai.durationMinutes) * 60_000).toISOString();
    } else if (kind === 'deadline') {
      // A deadline is a moment ("due 11:59 PM"), not a block of time.
      end = start;
    } else {
      end = new Date(new Date(start).getTime() + 60 * 60_000).toISOString();
      flags.push({ field: 'end', level: 'assumed', message: 'No end time given - assumed 1 hour' });
    }
  }

  let title = ai.title.trim();
  if (!title) {
    title = ai.sourceText.trim().slice(0, 80) || 'Untitled';
    flags.push({ field: 'title', level: 'check', message: 'No clear title - check the name' });
  }

  const draft: DraftEvent = {
    id,
    title,
    allDay,
    start,
    end,
    timeZone: tz,
    location: ai.location?.trim() ?? '',
    notes: ai.notes?.trim() ?? '',
    rrule: aiRecurrenceToRRule(ai.recurrence),
    exdates: [],
    priority: ai.priority,
    priorityReason: ai.priorityReason.trim() || 'Default priority',
    priorityUserSet: false,
    flags: dedupeFlags(flags),
    kind,
    ...(ai.course?.trim() ? { course: ai.course.trim() } : {}),
    source: 'ai',
    sourceText: ai.sourceText,
  };
  return applyExplicitOverride(draft, ai.sourceText);
}

function dedupeFlags(flags: Flag[]): Flag[] {
  const seen = new Set<string>();
  return flags.filter((f) => {
    const k = `${f.field}|${f.message}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export function normalizeAiResponse(resp: AiResponse, now: Date, tz: string): { drafts: DraftEvent[]; noEventsMessage: string | null } {
  const drafts = resp.events.map((e) => normalizeAiEvent(e, now, tz));
  if (drafts.length === 0) {
    return { drafts, noEventsMessage: resp.noEventsReason?.trim() || "I didn't find any events or deadlines in that text." };
  }
  return { drafts, noEventsMessage: null };
}

export function draftToEvent(d: DraftEvent, nowIso: string = new Date().toISOString()): CalEvent {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { sourceText, ...rest } = d;
  return { ...rest, createdAt: nowIso, updatedAt: nowIso };
}
