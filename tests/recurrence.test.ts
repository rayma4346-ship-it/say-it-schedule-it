import { describe, expect, it } from 'vitest';
import { describeRRule, expandEvent, rruleToSimple, simpleToRRule } from '../src/shared/recurrence';
import { ev } from './helpers';

const NY = 'America/New_York';

describe('expandEvent', () => {
  it('weekly Tue/Thu 10am until Dec 10 (inclusive)', () => {
    const e = ev({ start: '2026-12-01T15:00:00.000Z', end: '2026-12-01T16:15:00.000Z', rrule: 'FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=20261210T235959' });
    const occ = expandEvent(e, new Date('2026-11-01'), new Date('2027-01-01'));
    expect(occ.map((o) => o.start)).toEqual([
      '2026-12-01T15:00:00.000Z',
      '2026-12-03T15:00:00.000Z',
      '2026-12-08T15:00:00.000Z',
      '2026-12-10T15:00:00.000Z',
    ]);
    expect(occ[0].end).toBe('2026-12-01T16:15:00.000Z');
  });

  it('keeps the same wall-clock time across a DST change', () => {
    // Weekly Saturday 10:00 starting Oct 24 2026 (EDT); DST ends Nov 1.
    const e = ev({ start: '2026-10-24T14:00:00.000Z', end: '2026-10-24T15:00:00.000Z', rrule: 'FREQ=WEEKLY;COUNT=3' });
    const occ = expandEvent(e, new Date('2026-10-01'), new Date('2026-12-01'));
    expect(occ.map((o) => o.start)).toEqual(['2026-10-24T14:00:00.000Z', '2026-10-31T14:00:00.000Z', '2026-11-07T15:00:00.000Z']);
  });

  it('honours exdates', () => {
    const e = ev({ start: '2026-12-01T15:00:00.000Z', end: '2026-12-01T16:00:00.000Z', rrule: 'FREQ=DAILY;COUNT=3', exdates: ['2026-12-02T15:00:00.000Z'] });
    expect(expandEvent(e, new Date('2026-11-01'), new Date('2027-01-01')).map((o) => o.start)).toEqual(['2026-12-01T15:00:00.000Z', '2026-12-03T15:00:00.000Z']);
  });

  it('expands all-day recurring events as dates', () => {
    const e = ev({ allDay: true, start: '2026-12-25', end: '2026-12-26', rrule: 'FREQ=YEARLY' });
    const occ = expandEvent(e, new Date('2026-01-01'), new Date('2028-01-01'), NY);
    expect(occ.map((o) => o.start)).toEqual(['2026-12-25', '2027-12-25']);
    expect(occ[0].end).toBe('2026-12-26');
  });

  it('only returns occurrences overlapping the range (event crossing midnight)', () => {
    const e = ev({ start: '2026-12-05T03:00:00.000Z', end: '2026-12-05T07:00:00.000Z' }); // Fri 10pm - Sat 2am NY
    expect(expandEvent(e, new Date('2026-12-05T05:00:00.000Z'), new Date('2026-12-06T05:00:00.000Z'))).toHaveLength(1);
    expect(expandEvent(e, new Date('2026-12-05T07:00:00.000Z'), new Date('2026-12-06T05:00:00.000Z'))).toHaveLength(0);
  });
});

describe('rrule helpers', () => {
  it('round-trips simple rules', () => {
    const s = { freq: 'WEEKLY' as const, interval: 2, byDay: ['MO' as const, 'WE' as const], until: '2027-01-31', count: null };
    expect(rruleToSimple(simpleToRRule(s))).toEqual(s);
  });
  it('describes rules', () => {
    expect(describeRRule('FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=20261210T235959')).toBe('Every Tue, Thu until Dec 10, 2026');
    expect(describeRRule('FREQ=DAILY;COUNT=5')).toBe('Every day, 5 times');
  });
});
