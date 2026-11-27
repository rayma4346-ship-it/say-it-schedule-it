import type { CalEvent } from '../src/shared/types';

export function ev(over: Partial<CalEvent> = {}): CalEvent {
  return {
    id: 'e1',
    title: 'Event',
    allDay: false,
    start: '2026-12-03T15:00:00.000Z',
    end: '2026-12-03T16:00:00.000Z',
    timeZone: 'America/New_York',
    location: '',
    notes: '',
    rrule: null,
    exdates: [],
    priority: 'Medium',
    priorityReason: 'Routine',
    priorityUserSet: false,
    flags: [],
    source: 'ai',
    createdAt: '2026-11-26T00:00:00.000Z',
    updatedAt: '2026-11-26T00:00:00.000Z',
    ...over,
  };
}
