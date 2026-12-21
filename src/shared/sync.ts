import type { CalEvent, CalendarSource, Priority } from './types';
import { allDayBounds } from './recurrence';

/** Accept https://, http:// and webcal:// calendar links. */
export function normalizeFeedUrl(raw: string): string {
  const url = raw.trim().replace(/^webcals?:\/\//i, 'https://');
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    throw new Error("That doesn't look like a web link.");
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('Calendar links must start with https:// or webcal://');
  return u.toString();
}

/** Simple fallback when the AI isn't available: deadlines and exams are High, everything else Medium. */
export function heuristicPriority(title: string): { priority: Priority; reason: string } {
  if (/\b(exam|midterm|final|quiz|test)\b/i.test(title)) return { priority: 'High', reason: 'Exam or quiz' };
  if (/\b(due|deadline|submit|submission|assignment|project|essay|paper|report|homework|hw)\b/i.test(title)) return { priority: 'High', reason: 'Deadline' };
  return { priority: 'Medium', reason: 'Default priority' };
}

/** Brightspace/Canvas feeds mix due dates with other entries; Notion databases are task lists. */
export function guessKind(e: Pick<CalEvent, 'title' | 'start' | 'end' | 'allDay'>, source: Pick<CalendarSource, 'type'>): 'event' | 'deadline' {
  if (source.type === 'notion') return 'deadline';
  if (/\b(due|deadline|submission|submit|availability ends|closes|turn in)\b/i.test(e.title)) return 'deadline';
  if (/\b(exam|midterm|final|lecture|class|lab|tutorial|seminar|meeting|availability starts)\b/i.test(e.title)) return 'event';
  // A moment (start = end) is a due date; a block of time is an event.
  return !e.allDay && e.start === e.end ? 'deadline' : e.allDay ? 'deadline' : 'event';
}

/** Turn events parsed from a feed into this source's events (stable ids, synced metadata). */
export function prepareIncoming(events: CalEvent[], source: CalendarSource): CalEvent[] {
  return events.map((e) => {
    const h = heuristicPriority(e.title);
    return {
      ...e,
      kind: e.kind ?? guessKind(e, source),
      id: `src-${source.id}-${e.id}`.slice(0, 100),
      source: 'sync',
      sourceId: source.id,
      priority: h.priority,
      priorityReason: `${h.reason} (from ${source.name})`,
      priorityUserSet: false,
      flags: [],
    };
  });
}

const CONTENT_KEYS: (keyof CalEvent)[] = ['title', 'allDay', 'start', 'end', 'timeZone', 'location', 'notes', 'rrule'];

function endInstant(e: CalEvent): number {
  return e.allDay ? allDayBounds(e.start, e.end, e.timeZone).end.getTime() : new Date(e.end).getTime();
}

export interface SyncPlan {
  adds: CalEvent[];
  updates: CalEvent[];
  removeIds: string[];
}

/**
 * Work out what a sync changes, without touching anything:
 *  - new items are added (unless you deleted them before, or they ended more than 14 days ago)
 *  - changed items are updated, keeping your priority and anything you edited yourself
 *  - future items that disappeared from the source are removed (unless you edited them)
 */
export function planSync(existing: CalEvent[], incoming: CalEvent[], sourceId: string, dismissed: Set<string>, now: Date): SyncPlan {
  const byId = new Map(existing.map((e) => [e.id, e]));
  const incomingIds = new Set(incoming.map((e) => e.id));
  const cutoff = now.getTime() - 14 * 86_400_000;
  const plan: SyncPlan = { adds: [], updates: [], removeIds: [] };

  for (const inc of incoming) {
    const cur = byId.get(inc.id);
    if (cur) {
      if (cur.userEdited) continue;
      const changed = CONTENT_KEYS.some((k) => cur[k] !== inc[k]) || JSON.stringify(cur.exdates) !== JSON.stringify(inc.exdates);
      if (changed) {
        plan.updates.push({
          ...inc,
          priority: cur.priority,
          priorityReason: cur.priorityReason,
          priorityUserSet: cur.priorityUserSet,
          // Your classification, done-state and course stay as you set them.
          kind: cur.kind ?? inc.kind,
          ...(cur.done !== undefined ? { done: cur.done } : {}),
          ...(cur.doneDates ? { doneDates: cur.doneDates } : {}),
          ...(cur.gradeCategoryId ? { gradeCategoryId: cur.gradeCategoryId } : {}),
          ...(cur.course ? { course: cur.course } : {}),
          createdAt: cur.createdAt,
          updatedAt: now.toISOString(),
        });
      }
    } else {
      if (dismissed.has(inc.id)) continue;
      if (!inc.rrule && endInstant(inc) < cutoff) continue;
      plan.adds.push({ ...inc, createdAt: now.toISOString(), updatedAt: now.toISOString() });
    }
  }
  for (const e of existing) {
    if (e.sourceId !== sourceId || incomingIds.has(e.id) || e.userEdited) continue;
    if (e.rrule || endInstant(e) > now.getTime()) plan.removeIds.push(e.id);
  }
  return plan;
}
