import { describe, expect, it } from 'vitest';
import { buildDateContext, instantToWall, resolveRelativeDate, wallToInstant } from '../src/shared/dates';

const NY = 'America/New_York';
// Thursday 2026-11-26 14:00 in New York
const THU = new Date('2026-11-26T19:00:00Z');
// Monday 2026-11-30 10:00 in New York
const MON = new Date('2026-11-30T15:00:00Z');
// Wednesday 2026-11-25 10:00 in New York
const WED = new Date('2026-11-25T15:00:00Z');

const r = (phrase: string, now = THU, tz = NY) => resolveRelativeDate(phrase, now, tz);

describe('resolveRelativeDate', () => {
  it('today / tomorrow / day after tomorrow', () => {
    expect(r('today')?.date).toBe('2026-11-26');
    expect(r('tonight')?.date).toBe('2026-11-26');
    expect(r('tomorrow')?.date).toBe('2026-11-27');
    expect(r('tomorrow morning')?.date).toBe('2026-11-27');
    expect(r('the day after tomorrow')?.date).toBe('2026-11-28');
  });

  it('in N days / weeks / months', () => {
    expect(r('in 2 weeks')?.date).toBe('2026-12-10');
    expect(r('in two weeks')?.date).toBe('2026-12-10');
    expect(r('in 3 days')?.date).toBe('2026-11-29');
    expect(r('in a month')?.date).toBe('2026-12-26');
    expect(r('10 days from now')?.date).toBe('2026-12-06');
  });

  it('"next Monday" said on a Monday is 7 days later, unambiguous', () => {
    const res = r('next Monday', MON);
    expect(res?.date).toBe('2026-12-07');
    expect(res?.ambiguity).toBeUndefined();
  });

  it('"this Monday" said on a Monday is today', () => {
    expect(r('this Monday', MON)?.date).toBe('2026-11-30');
  });

  it('bare weekday equal to today means a week from today and is flagged', () => {
    const res = r('Monday', MON);
    expect(res?.date).toBe('2026-12-07');
    expect(res?.ambiguity).toMatch(/could mean today/);
  });

  it('"next Thursday" said on Thursday -> next week (example from the spec)', () => {
    const res = r('next Thursday');
    expect(res?.date).toBe('2026-12-03');
    expect(res?.ambiguity).toBeUndefined();
  });

  it('"next Friday" said on Wednesday resolves to next week and is flagged as ambiguous', () => {
    const res = r('next Friday', WED);
    expect(res?.date).toBe('2026-12-04');
    expect(res?.ambiguity).toMatch(/could mean Fri Nov 27/);
  });

  it('bare weekday and "on Sunday"', () => {
    expect(r('Sunday')?.date).toBe('2026-11-29');
    expect(r('on Sunday')?.date).toBe('2026-11-29');
    expect(r('sat')?.date).toBe('2026-11-28');
  });

  it('month + day, rolling over to next year when past', () => {
    expect(r('Dec 10')?.date).toBe('2026-12-10');
    expect(r('December 10th')?.date).toBe('2026-12-10');
    expect(r('10 December')?.date).toBe('2026-12-10');
    expect(r('Jan 5')?.date).toBe('2027-01-05');
    expect(r('Feb 30')).toBeNull();
  });

  it('uses the local date, not the UTC date', () => {
    // 2026-11-27 03:00 UTC is still Thursday evening in New York
    expect(resolveRelativeDate('tomorrow', new Date('2026-11-27T03:00:00Z'), NY)?.date).toBe('2026-11-27');
    // ...but already Friday in Tokyo
    expect(resolveRelativeDate('tomorrow', new Date('2026-11-27T03:00:00Z'), 'Asia/Tokyo')?.date).toBe('2026-11-28');
  });

  it('returns null for phrases it does not know', () => {
    expect(r('sometime soon')).toBeNull();
    expect(r('every Tuesday')).toBeNull();
  });
});

describe('wallToInstant', () => {
  it('converts local time to UTC', () => {
    expect(wallToInstant('2026-12-03', '19:00', NY)).toBe('2026-12-04T00:00:00.000Z');
  });

  it('"midnight" 00:00 is the start of the day; 24:00 is the end of the day', () => {
    expect(wallToInstant('2026-12-04', '00:00', NY)).toBe('2026-12-04T05:00:00.000Z');
    expect(wallToInstant('2026-12-04', '24:00', NY)).toBe('2026-12-05T05:00:00.000Z');
  });

  it('handles the spring-forward gap (02:30 does not exist -> 03:30 EDT)', () => {
    expect(wallToInstant('2027-03-14', '02:30', NY)).toBe('2027-03-14T07:30:00.000Z');
  });

  it('handles fall-back: same wall time, different offsets either side', () => {
    expect(wallToInstant('2026-10-31', '09:00', NY)).toBe('2026-10-31T13:00:00.000Z'); // EDT
    expect(wallToInstant('2026-11-02', '09:00', NY)).toBe('2026-11-02T14:00:00.000Z'); // EST
  });

  it('24:00 on the DST change day is still midnight local', () => {
    expect(instantToWall(wallToInstant('2026-11-01', '24:00', NY), NY)).toEqual({ date: '2026-11-02', time: '00:00' });
  });

  it('round-trips through instantToWall', () => {
    expect(instantToWall(wallToInstant('2026-07-04', '21:15', NY), NY)).toEqual({ date: '2026-07-04', time: '21:15' });
  });
});

describe('buildDateContext', () => {
  it('includes today, tz and a weekday table', () => {
    const ctx = buildDateContext(THU, NY);
    expect(ctx).toContain('Thursday 2026-11-26 14:00');
    expect(ctx).toContain('America/New_York');
    expect(ctx).toContain('Thu 2026-12-03 [next week]');
    expect(ctx).toContain('Fri 2026-11-27 (tomorrow) [this week]');
  });
});
