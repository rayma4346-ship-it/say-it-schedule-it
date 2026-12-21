import { kindOf, type CalEvent, type DraftEvent, type ItemKind, type Priority } from '../../../shared/types';
import { formTimesToStartEnd, startEndToFormTimes } from '../../../shared/normalize';
import { rruleToSimple, simpleToRRule, type SimpleRecurrence } from '../../../shared/recurrence';
import { addDays } from '../../../shared/dates';

export const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;

export interface FormState {
  kind: ItemKind;
  course: string;
  /** '' = worked out from the title, 'none' = doesn't count, or a category id. */
  gradeCategoryId: string;
  done: boolean;
  title: string;
  allDay: boolean;
  date: string;
  startTime: string;
  endDate: string;
  endTime: string;
  location: string;
  notes: string;
  priority: Priority;
  priorityReason: string;
  priorityUserSet: boolean;
  /** null = does not repeat; 'custom' = keep the original RRULE untouched */
  repeat: SimpleRecurrence | null | 'custom';
  rrule: string | null;
}

export function toForm(e: Pick<CalEvent, 'title' | 'allDay' | 'start' | 'end' | 'timeZone' | 'location' | 'notes' | 'priority' | 'priorityReason' | 'priorityUserSet' | 'rrule' | 'kind' | 'course' | 'done' | 'source' | 'gradeCategoryId'>): FormState {
  const t = startEndToFormTimes(e, e.timeZone || TZ);
  const kind = kindOf(e);
  // A deadline with no length: give the form a sensible end so switching to Event works.
  if (kind === 'deadline' && !e.allDay && t.endTime === t.startTime && t.endDate === t.date) t.endTime = addHour(t.startTime);
  return {
    kind,
    course: e.course ?? '',
    gradeCategoryId: e.gradeCategoryId ?? '',
    done: !!e.done,
    title: e.title,
    ...t,
    location: e.location,
    notes: e.notes,
    priority: e.priority,
    priorityReason: e.priorityReason,
    priorityUserSet: e.priorityUserSet,
    repeat: e.rrule ? (rruleToSimple(e.rrule) ?? 'custom') : null,
    rrule: e.rrule,
  };
}

/** Apply form values onto an event/draft. Throws with a readable message if times are invalid. */
export function applyForm<T extends CalEvent | DraftEvent>(base: T, f: FormState): T {
  const tz = base.timeZone || TZ;
  if (!f.date) throw new Error('Pick a date');
  if (!f.allDay && (!f.startTime || !f.endTime)) throw new Error('Pick a start and end time');
  let { start, end } = formTimesToStartEnd(f, tz);
  // A deadline is a moment: due at the start time.
  if (f.kind === 'deadline' && !f.allDay) end = start;
  const rrule = f.repeat === 'custom' ? f.rrule : f.repeat ? simpleToRRule(f.repeat) : null;
  return {
    ...base,
    title: f.title.trim() || 'Untitled',
    allDay: f.allDay,
    start,
    end,
    timeZone: tz,
    location: f.location.trim(),
    notes: f.notes.trim(),
    priority: f.priority,
    priorityReason: f.priorityReason,
    priorityUserSet: f.priorityUserSet,
    rrule,
    exdates: rrule === base.rrule ? base.exdates : [],
    kind: f.kind,
    done: f.kind === 'deadline' ? f.done && !rrule : undefined,
    course: f.course.trim() || undefined,
    gradeCategoryId: f.gradeCategoryId || undefined,
  };
}

export function blankEvent(over: Partial<CalEvent> = {}): CalEvent {
  const now = new Date();
  const start = new Date(Math.ceil(now.getTime() / 3_600_000) * 3_600_000);
  const iso = new Date().toISOString();
  return {
    id: globalThis.crypto.randomUUID(),
    title: '',
    allDay: false,
    start: start.toISOString(),
    end: new Date(start.getTime() + 3_600_000).toISOString(),
    timeZone: TZ,
    location: '',
    notes: '',
    rrule: null,
    exdates: [],
    priority: 'Medium',
    priorityReason: 'Default priority',
    priorityUserSet: false,
    flags: [],
    source: 'manual',
    createdAt: iso,
    updatedAt: iso,
    ...over,
  };
}

export function blankAllDay(date: string, endExclusive?: string): CalEvent {
  return blankEvent({ allDay: true, start: date, end: endExclusive ?? addDays(date, 1) });
}

export function toDraft(e: CalEvent, sourceText = ''): DraftEvent {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { createdAt, updatedAt, ...rest } = e;
  return { ...rest, sourceText };
}

function addHour(t: string): string {
  const [h, m] = t.split(':').map(Number);
  return `${String(Math.min(23, h + 1)).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
