import { describe, expect, it } from 'vitest';
import { exportIcs, foldLine, importIcs } from '../src/shared/ics';
import { conflictsForDrafts, findConflicts } from '../src/shared/conflicts';
import { expandAll } from '../src/shared/recurrence';
import { ev } from './helpers';

const NY = 'America/New_York';

describe('ics export', () => {
  it('maps priority to PRIORITY and includes it in the description', () => {
    const ics = exportIcs([ev({ title: 'Midterm, Biochem', priority: 'High', priorityReason: 'Exam' })], new Date('2026-11-26T00:00:00Z'));
    expect(ics).toContain('PRIORITY:1');
    expect(ics).toContain('DESCRIPTION:Priority: High - Exam');
    expect(ics).toContain('SUMMARY:Midterm\\, Biochem');
    expect(ics).toContain('DTSTART:20261203T150000Z');
    expect(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
  });

  it('Medium=5, Low=9', () => {
    expect(exportIcs([ev({ priority: 'Medium' })])).toContain('PRIORITY:5');
    expect(exportIcs([ev({ priority: 'Low' })])).toContain('PRIORITY:9');
  });

  it('recurring timed events use TZID and a UTC UNTIL', () => {
    const ics = exportIcs([ev({ start: '2026-12-01T15:00:00.000Z', end: '2026-12-01T16:00:00.000Z', rrule: 'FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=20261210T235959' })]);
    expect(ics).toContain('DTSTART;TZID=America/New_York:20261201T100000');
    expect(ics).toContain('RRULE:FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=20261211T045959Z');
  });

  it('folds long lines without breaking multibyte characters', () => {
    const line = 'DESCRIPTION:' + 'é'.repeat(80);
    const folded = foldLine(line);
    expect(folded.split('\r\n ').join('')).toBe(line);
  });
});

describe('ics import', () => {
  it('round-trips our own export', () => {
    const original = [
      ev({ id: 'a', title: 'Exam; room 2', priority: 'High', priorityReason: 'Exam', notes: 'Bring calculator\nand ID', location: 'NSC 1' }),
      ev({ id: 'b', allDay: true, start: '2026-12-24', end: '2026-12-26', priority: 'Low', priorityUserSet: true, priorityReason: 'Set by you' }),
      ev({ id: 'c', start: '2026-12-01T15:00:00.000Z', end: '2026-12-01T16:00:00.000Z', rrule: 'FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=20261210T235959', exdates: ['2026-12-03T15:00:00.000Z'] }),
    ];
    const { events, skipped } = importIcs(exportIcs(original), NY);
    expect(skipped).toBe(0);
    expect(events).toHaveLength(3);
    const [a, b, c] = events;
    expect(a).toMatchObject({ id: 'a', title: 'Exam; room 2', priority: 'High', notes: 'Bring calculator\nand ID', location: 'NSC 1', start: original[0].start, end: original[0].end });
    expect(b).toMatchObject({ allDay: true, start: '2026-12-24', end: '2026-12-26', priority: 'Low', priorityUserSet: true });
    expect(c.rrule).toBe('FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=20261210T235959');
    expect(c.exdates).toEqual(['2026-12-03T15:00:00.000Z']);
    const occ = expandAll([c], new Date('2026-11-01'), new Date('2027-01-01'));
    expect(occ).toHaveLength(3);
  });

  it('reads foreign files: TZID, Windows zone names, folded lines, DURATION, PRIORITY', () => {
    const text = [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'UID:abc123@example.com',
      'SUMMARY:Dentist appoint',
      ' ment',
      'DTSTART;TZID="Eastern Standard Time":20261210T143000',
      'DURATION:PT45M',
      'PRIORITY:2',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'SUMMARY:Floating lunch',
      'DTSTART:20261211T120000',
      'DTEND:20261211T130000',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'SUMMARY:Moved instance',
      'RECURRENCE-ID:20261212T100000Z',
      'DTSTART:20261212T110000Z',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    const { events, skipped } = importIcs(text, 'Europe/London');
    expect(skipped).toBe(1);
    expect(events[0]).toMatchObject({ title: 'Dentist appointment', start: '2026-12-10T19:30:00.000Z', end: '2026-12-10T20:15:00.000Z', priority: 'High', priorityUserSet: true, timeZone: 'America/New_York' });
    expect(events[1]).toMatchObject({ start: '2026-12-11T12:00:00.000Z', timeZone: 'Europe/London', priority: 'Medium', priorityUserSet: false });
  });
});

describe('conflicts', () => {
  it('suggests moving the lower-priority event', () => {
    const exam = ev({ id: 'exam', title: 'Midterm', priority: 'High', start: '2026-12-04T00:00:00.000Z', end: '2026-12-04T02:00:00.000Z' });
    const gym = ev({ id: 'gym', title: 'Gym', priority: 'Low', start: '2026-12-04T01:00:00.000Z', end: '2026-12-04T02:00:00.000Z' });
    const cs = findConflicts(expandAll([exam, gym], new Date('2026-12-01'), new Date('2026-12-10')), NY);
    expect(cs).toHaveLength(1);
    expect(cs[0].suggestMoveEventId).toBe('gym');
    expect(cs[0].message).toMatch(/High "Midterm" overlaps Low "Gym".*suggest moving "Gym"/);
  });

  it('touching events do not conflict; all-day items do not conflict with timed ones', () => {
    const a = ev({ id: 'a', start: '2026-12-04T00:00:00.000Z', end: '2026-12-04T01:00:00.000Z' });
    const b = ev({ id: 'b', start: '2026-12-04T01:00:00.000Z', end: '2026-12-04T02:00:00.000Z' });
    const c = ev({ id: 'c', allDay: true, start: '2026-12-03', end: '2026-12-04' });
    expect(findConflicts(expandAll([a, b, c], new Date('2026-12-01'), new Date('2026-12-10'), NY), NY)).toHaveLength(0);
  });

  it('checks drafts against saved events, including recurring ones', () => {
    const lecture = ev({ id: 'lec', title: 'Lecture', start: '2026-12-01T15:00:00.000Z', end: '2026-12-01T16:15:00.000Z', rrule: 'FREQ=WEEKLY;BYDAY=TU,TH' });
    const draft = ev({ id: 'd', title: 'Dentist', priority: 'High', start: '2026-12-10T15:30:00.000Z', end: '2026-12-10T16:30:00.000Z' });
    const cs = conflictsForDrafts([draft], [lecture], NY);
    expect(cs).toHaveLength(1);
    expect(cs[0].suggestMoveEventId).toBe('lec');
  });

  it('equal priorities: no specific suggestion', () => {
    const a = ev({ id: 'a', title: 'A', start: '2026-12-04T00:00:00.000Z', end: '2026-12-04T01:00:00.000Z' });
    const b = ev({ id: 'b', title: 'B', start: '2026-12-04T00:30:00.000Z', end: '2026-12-04T01:30:00.000Z' });
    const [c] = findConflicts(expandAll([a, b], new Date('2026-12-01'), new Date('2026-12-10')), NY);
    expect(c.suggestMoveEventId).toBeNull();
  });
});

describe('duplicates', () => {
  it('identical title and time is reported as a duplicate, not a conflict', () => {
    const a = ev({ id: 'a', title: 'Gym' });
    const b = ev({ id: 'b', title: 'gym' });
    const [c] = findConflicts(expandAll([a, b], new Date('2026-12-01'), new Date('2026-12-10')), NY);
    expect(c.message).toMatch(/looks like a duplicate/);
  });
});
