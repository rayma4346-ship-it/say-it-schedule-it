import { describe, expect, it } from 'vitest';
import { computeReminders, dueReminders, pruneFired, type ReminderConfig } from '../src/shared/reminders';
import { ev } from './helpers';

const cfg: ReminderConfig = { reminderLeadTimes: { High: [1440, 60], Medium: [60], Low: [] }, allDayReminderTime: '09:00' };

describe('computeReminders', () => {
  it('uses per-priority lead times (High: 1 day + 1 hour, Medium: 1 hour, Low: none)', () => {
    const events = [
      ev({ id: 'h', priority: 'High', start: '2026-12-04T00:00:00.000Z', end: '2026-12-04T01:00:00.000Z' }),
      ev({ id: 'm', priority: 'Medium', start: '2026-12-04T00:00:00.000Z', end: '2026-12-04T01:00:00.000Z' }),
      ev({ id: 'l', priority: 'Low', start: '2026-12-04T00:00:00.000Z', end: '2026-12-04T01:00:00.000Z' }),
    ];
    const rs = computeReminders(events, cfg, new Date('2026-11-30'), new Date('2026-12-10'));
    expect(rs.map((r) => [r.eventId, r.fireAt])).toEqual([
      ['h', '2026-12-03T00:00:00.000Z'],
      ['h', '2026-12-03T23:00:00.000Z'],
      ['m', '2026-12-03T23:00:00.000Z'],
    ]);
  });

  it('anchors all-day items to the configured local time', () => {
    const rs = computeReminders([ev({ allDay: true, start: '2026-12-10', end: '2026-12-11', priority: 'Medium' })], cfg, new Date('2026-12-01'), new Date('2026-12-31'));
    expect(rs).toHaveLength(1);
    expect(rs[0].fireAt).toBe('2026-12-10T13:00:00.000Z'); // 09:00 EST - 1h = 08:00 EST
  });

  it('a 1-day lead across a DST change is 24 real hours', () => {
    // Event Sun 2026-11-01 09:00 EST (14:00Z). 24h earlier = Sat 10:00 EDT (14:00Z).
    const rs = computeReminders([ev({ priority: 'High', start: '2026-11-01T14:00:00.000Z', end: '2026-11-01T15:00:00.000Z' })], cfg, new Date('2026-10-25'), new Date('2026-11-05'));
    expect(rs[0].fireAt).toBe('2026-10-31T14:00:00.000Z');
  });

  it('creates reminders for each recurring occurrence', () => {
    const e = ev({ priority: 'Medium', start: '2026-12-01T15:00:00.000Z', end: '2026-12-01T16:00:00.000Z', rrule: 'FREQ=DAILY;COUNT=3' });
    expect(computeReminders([e], cfg, new Date('2026-11-30'), new Date('2026-12-10'))).toHaveLength(3);
  });
});

describe('dueReminders', () => {
  const e = ev({ id: 'x', priority: 'Medium', start: '2026-12-04T00:00:00.000Z', end: '2026-12-04T01:00:00.000Z' });

  it('fires once at the right time', () => {
    const fired = new Set<string>();
    expect(dueReminders([e], cfg, new Date('2026-12-03T22:59:00.000Z'), fired)).toHaveLength(0);
    const due = dueReminders([e], cfg, new Date('2026-12-03T23:00:30.000Z'), fired);
    expect(due).toHaveLength(1);
    fired.add(due[0].key);
    expect(dueReminders([e], cfg, new Date('2026-12-03T23:01:00.000Z'), fired)).toHaveLength(0);
  });

  it('catches up after sleep within the window, but not hours later', () => {
    expect(dueReminders([e], cfg, new Date('2026-12-03T23:20:00.000Z'), new Set())).toHaveLength(1);
    expect(dueReminders([e], cfg, new Date('2026-12-04T02:00:00.000Z'), new Set())).toHaveLength(0);
  });

  it('prunes old fired keys', () => {
    const kept = pruneFired(['a::2026-12-01T00:00:00.000Z::60', 'b::2026-11-01T00:00:00.000Z::60'], new Date('2026-12-02'));
    expect(kept).toEqual(['a::2026-12-01T00:00:00.000Z::60']);
  });
});
