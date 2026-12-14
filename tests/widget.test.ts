import { describe, expect, it } from 'vitest';

import { widgetItems } from '../src/shared/widgetItems';
import type { CalEvent } from '../src/shared/types';

const base = (over: Partial<CalEvent>): CalEvent => ({
  id: 'x', title: 'T', allDay: false, start: '', end: '', timeZone: 'America/Toronto', location: '', notes: '',
  rrule: null, exdates: [], priority: 'Medium', priorityReason: '', priorityUserSet: false, flags: [],
  source: 'manual', createdAt: '', updatedAt: '', ...over,
});

describe('widgetItems', () => {
  const now = new Date('2026-12-14T18:00:00Z');
  const tz = 'America/Toronto';

  it('drops past events and done deadlines, keeps overdue deadlines first', () => {
    const items = widgetItems([
      base({ id: 'past', start: '2026-12-14T12:00:00Z', end: '2026-12-14T13:00:00Z' }),
      base({ id: 'soon', start: '2026-12-15T15:00:00Z', end: '2026-12-15T16:00:00Z' }),
      base({ id: 'late', kind: 'deadline', start: '2026-12-12T04:59:00Z', end: '2026-12-12T04:59:00Z' }),
      base({ id: 'done', kind: 'deadline', done: true, start: '2026-12-16T04:59:00Z', end: '2026-12-16T04:59:00Z' }),
    ], now, tz);
    expect(items.map((i) => i.id)).toEqual(['late', 'soon']);
  });

  it('expands repeats and keeps the occurrence start for opening it', () => {
    const items = widgetItems([base({ id: 'r', start: '2026-12-01T15:00:00Z', end: '2026-12-01T16:00:00Z', rrule: 'FREQ=WEEKLY;BYDAY=TU' })], now, tz);
    expect(items[0].start).toBe('2026-12-15T15:00:00.000Z');
    expect(items.length).toBe(2);
  });
});
