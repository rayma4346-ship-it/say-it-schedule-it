import { describe, expect, it } from 'vitest';
import { AiResponseSchema, type AiEvent } from '../src/shared/schema';
import { normalizeAiEvent, normalizeAiResponse, formTimesToStartEnd, startEndToFormTimes } from '../src/shared/normalize';

const NY = 'America/New_York';
const THU = new Date('2026-11-26T19:00:00Z'); // Thu Nov 26, 14:00 NY

function ai(over: Partial<AiEvent> = {}): AiEvent {
  return {
    title: 'Biochem midterm',
    kind: 'event',
    sourceText: 'Biochem midterm next Thursday 7pm in NSC 1',
    dateText: 'next Thursday',
    date: '2026-12-03',
    startTime: '19:00',
    endDate: null,
    endTime: null,
    durationMinutes: null,
    allDay: false,
    location: 'NSC 1',
    notes: null,
    recurrence: null,
    priority: 'High',
    priorityReason: 'Exam - graded and fixed time',
    priorityExplicit: false,
    flags: [],
    course: null,
    ...over,
  };
}

describe('schema validation', () => {
  it('accepts a well-formed response', () => {
    const parsed = AiResponseSchema.safeParse({ events: [ai()], noEventsReason: null });
    expect(parsed.success).toBe(true);
  });

  it('rejects an unknown priority', () => {
    const parsed = AiResponseSchema.safeParse({ events: [{ ...ai(), priority: 'Urgent' }], noEventsReason: null });
    expect(parsed.success).toBe(false);
  });

  it('rejects a missing priority reason', () => {
    const e: Record<string, unknown> = { ...ai() };
    delete e.priorityReason;
    expect(AiResponseSchema.safeParse({ events: [e], noEventsReason: null }).success).toBe(false);
  });

  it('rejects bad recurrence weekday codes', () => {
    const parsed = AiResponseSchema.safeParse({
      events: [{ ...ai(), recurrence: { freq: 'WEEKLY', interval: 1, byDay: ['Tuesday'], until: null, count: null } }],
      noEventsReason: null,
    });
    expect(parsed.success).toBe(false);
  });

  it('accepts an empty events list with a reason', () => {
    expect(AiResponseSchema.safeParse({ events: [], noEventsReason: 'Just a greeting' }).success).toBe(true);
  });
});

describe('normalizeAiEvent', () => {
  it('converts to UTC instants with a visible default duration', () => {
    const d = normalizeAiEvent(ai(), THU, NY, 'id1');
    expect(d.start).toBe('2026-12-04T00:00:00.000Z');
    expect(d.end).toBe('2026-12-04T01:00:00.000Z');
    expect(d.location).toBe('NSC 1');
    expect(d.priority).toBe('High');
    expect(d.flags).toContainEqual({ field: 'end', level: 'assumed', message: 'No end time given - assumed 1 hour' });
    expect(d.flags.filter((f) => f.level === 'check')).toHaveLength(0);
  });

  it('overrides a wrong AI date with the deterministic resolver and flags it', () => {
    const d = normalizeAiEvent(ai({ date: '2026-11-26' }), THU, NY, 'id1');
    expect(d.start).toBe('2026-12-04T00:00:00.000Z');
    expect(d.flags.some((f) => f.level === 'check' && f.field === 'date')).toBe(true);
  });

  it('keeps AI flags as yellow "check this"', () => {
    const d = normalizeAiEvent(ai({ flags: [{ field: 'time', message: 'No time given - guessed 9:00 AM' }] }), THU, NY);
    expect(d.flags).toContainEqual({ field: 'time', level: 'check', message: 'No time given - guessed 9:00 AM' });
  });

  it('missing time becomes an all-day item, flagged', () => {
    const d = normalizeAiEvent(ai({ startTime: null, allDay: false }), THU, NY);
    expect(d.allDay).toBe(true);
    expect(d.start).toBe('2026-12-03');
    expect(d.end).toBe('2026-12-04');
    expect(d.flags.some((f) => f.field === 'time' && f.level === 'check')).toBe(true);
  });

  it('events crossing midnight end the next day', () => {
    const d = normalizeAiEvent(ai({ title: 'Party', dateText: 'Saturday', date: '2026-11-28', startTime: '22:00', endTime: '02:00' }), THU, NY);
    expect(d.start).toBe('2026-11-29T03:00:00.000Z');
    expect(d.end).toBe('2026-11-29T07:00:00.000Z');
    expect(d.flags.some((f) => f.message.includes('after midnight'))).toBe(true);
  });

  it('"midnight" as 24:00 is the end of the day', () => {
    const d = normalizeAiEvent(ai({ title: 'Essay due', dateText: 'Friday', date: '2026-11-27', startTime: '24:00', durationMinutes: 15 }), THU, NY);
    expect(d.start).toBe('2026-11-28T05:00:00.000Z');
  });

  it('"midnight" as 00:00 starts the day', () => {
    const d = normalizeAiEvent(ai({ dateText: 'Friday', date: '2026-11-27', startTime: '00:00', durationMinutes: 30 }), THU, NY);
    expect(d.start).toBe('2026-11-27T05:00:00.000Z');
    expect(d.end).toBe('2026-11-27T05:30:00.000Z');
  });

  it('duration is honoured across a DST change (real elapsed time)', () => {
    // 2027-03-14 01:00 EST + 2h = 04:00 EDT
    const d = normalizeAiEvent(ai({ dateText: null, date: '2027-03-14', startTime: '01:00', durationMinutes: 120 }), THU, NY);
    expect(d.start).toBe('2027-03-14T06:00:00.000Z');
    expect(d.end).toBe('2027-03-14T08:00:00.000Z');
  });

  it('builds an RRULE from the recurrence', () => {
    const d = normalizeAiEvent(
      ai({
        title: 'Physics lecture',
        dateText: null,
        date: '2026-12-01',
        startTime: '10:00',
        endTime: '11:15',
        recurrence: { freq: 'WEEKLY', interval: 1, byDay: ['TU', 'TH'], until: '2026-12-10', count: null },
      }),
      THU,
      NY,
    );
    expect(d.rrule).toBe('FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=20261210T235959');
  });

  it('explicit "high priority" in the source text beats the AI', () => {
    const d = normalizeAiEvent(
      ai({ title: 'Call the bank', sourceText: 'high priority: call the bank Friday 3pm', dateText: 'Friday', date: '2026-11-27', startTime: '15:00', priority: 'Medium' }),
      THU,
      NY,
    );
    expect(d.priority).toBe('High');
    expect(d.priorityReason).toMatch(/high priority/);
  });

  it('invalid date falls back to today, flagged', () => {
    const d = normalizeAiEvent(ai({ dateText: null, date: 'not-a-date' }), THU, NY);
    expect(d.start).toBe('2026-11-27T00:00:00.000Z');
    expect(d.flags.some((f) => f.field === 'date' && f.level === 'check')).toBe(true);
  });
});

describe('normalizeAiResponse', () => {
  it('handles multiple events', () => {
    const res = normalizeAiResponse({ events: [ai(), ai({ title: 'Study group', dateText: 'Sunday', date: '2026-11-29', startTime: '14:00', endTime: '16:00', priority: 'Medium' })], noEventsReason: null }, THU, NY);
    expect(res.drafts).toHaveLength(2);
    expect(res.noEventsMessage).toBeNull();
  });

  it('reports when there are no events instead of fabricating', () => {
    const res = normalizeAiResponse({ events: [], noEventsReason: 'That was a question, not an event.' }, THU, NY);
    expect(res.drafts).toHaveLength(0);
    expect(res.noEventsMessage).toBe('That was a question, not an event.');
  });
});

describe('form times', () => {
  it('round-trips timed events', () => {
    const f = { allDay: false, date: '2026-12-03', startTime: '19:00', endDate: '2026-12-03', endTime: '21:00' };
    const se = formTimesToStartEnd(f, NY);
    expect(startEndToFormTimes({ allDay: false, ...se }, NY)).toEqual(f);
  });

  it('round-trips multi-day all-day events (inclusive end in the form, exclusive in storage)', () => {
    const se = formTimesToStartEnd({ allDay: true, date: '2026-12-24', startTime: '', endDate: '2026-12-26', endTime: '' }, NY);
    expect(se).toMatchObject({ start: '2026-12-24', end: '2026-12-27' });
    expect(startEndToFormTimes({ allDay: true, ...se }, NY)).toMatchObject({ date: '2026-12-24', endDate: '2026-12-26' });
  });
});
