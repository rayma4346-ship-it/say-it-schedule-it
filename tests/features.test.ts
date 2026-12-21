import { describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { matchCategory, worthLabel, worthOf } from '../src/shared/worth';
import { computeCourse, openCategories, whatIf } from '../src/shared/grades';
import { courseColorer } from '../src/shared/courseColors';
import { freeSlots } from '../src/shared/freeTime';
import { expandEvent } from '../src/shared/recurrence';
import { computeReminders } from '../src/shared/reminders';
import { EventStore } from '../src/core/store';
import { CalEventSchema, CourseSchema } from '../src/shared/schema';
import type { Course } from '../src/shared/types';
import { ev } from './helpers';

function course(cats: [string, number, number?, (number | null)?][], over: Partial<Course> = {}): Course {
  return {
    id: over.code ?? 'c', code: 'BIOL 2290', name: 'Scientific Methods in Biology', items: [], scale: [], target: null, notes: '', createdAt: '2026-01-01', updatedAt: '2026-01-01',
    categories: cats.map(([name, weight, dropLowest = 0, expectedCount = null]) => ({ id: name, name, weight, dropLowest, expectedCount, method: 'equal' as const })),
    ...over,
  };
}

describe('grade weight on due dates', () => {
  const c = course([['Quizzes', 15, 1, 6], ['Lab reports', 25, 0, 5], ['Assignments', 10], ['Midterm', 20], ['Essay', 10], ['Final exam', 20]]);
  const cat = (t: string) => matchCategory(t, c)?.name ?? null;

  it('matches titles to syllabus categories', () => {
    expect(cat('Quiz 3')).toBe('Quizzes');
    expect(cat('Lab report 4')).toBe('Lab reports');
    expect(cat('Problem set 7')).toBe('Assignments');
    expect(cat('Biochem midterm')).toBe('Midterm');
    expect(cat('Final exam')).toBe('Final exam');
    expect(cat('Final essay')).toBe('Essay');
    expect(cat('Research paper')).toBe('Essay');
  });
  it("doesn't count prep work, outlines or unrelated items", () => {
    for (const t of ['Study for midterm', 'Midterm review session', 'Essay outline', 'Read chapters 9-10', 'Renew bus pass']) expect(cat(t)).toBeNull();
  });
  it('respects numbered categories and ties', () => {
    const n = course([['Midterm 1', 20], ['Midterm 2', 25]]);
    expect(matchCategory('Midterm 2', n)?.name).toBe('Midterm 2');
    expect(matchCategory('Midterm', n)).toBeNull();
  });
  it('gives the share for one item, or the category when the count is unknown', () => {
    const w = (title: string, x = {}) => worthOf({ title, course: 'biol2290', rrule: null, kind: 'deadline', source: 'ai', ...x }, [c]);
    expect(w('Quiz 3')!.percent).toBe(3); // 15% over the 5 that count
    expect(worthLabel(w('Lab report 1')!)).toBe('5%');
    expect(worthLabel(w('Midterm')!)).toBe('20%');
    expect(worthLabel(w('Assignment 2')!)).toBe('part of 10%');
    expect(w('Midterm', { gradeCategoryId: 'none' })).toBeNull();
    expect(w('Something odd', { gradeCategoryId: 'Essay' })!.category.name).toBe('Essay');
    expect(w('BIOL lab', { kind: 'event', rrule: 'FREQ=WEEKLY' })).toBeNull();
    expect(worthOf({ title: 'Midterm', course: 'HIST 1', rrule: null, source: 'ai' }, [c])).toBeNull();
  });
});

describe('what-if grades', () => {
  const c = course([['Quizzes', 20, 0, 4], ['Midterm', 30, 0, 1], ['Final exam', 50, 0, 1]], {
    items: [
      { id: '1', categoryId: 'Quizzes', name: 'Q1', score: 8, outOf: 10 },
      { id: '2', categoryId: 'Quizzes', name: 'Q2', score: 6, outOf: 10 },
      { id: '3', categoryId: 'Midterm', name: 'MT', score: 90, outOf: 100 },
    ],
  });
  const r = computeCourse(c);
  it('with no guesses equals the current average', () => expect(whatIf(r, {})).toBeCloseTo(r.current!, 9));
  it('mixes marks so far with guesses', () => {
    expect(whatIf(r, { 'Final exam': 80 })).toBeCloseTo(20 * 0.7 + 30 * 0.9 + 50 * 0.8, 9);
    // Half the quizzes are done at 70%, the other half guessed at 100%.
    expect(whatIf(r, { Quizzes: 100, 'Final exam': 80 })).toBeCloseTo(20 * 0.85 + 27 + 40, 9);
  });
  it('agrees with "what do I need"', () => {
    const t = computeCourse({ ...c, target: 85 });
    expect(whatIf(t, { Quizzes: t.neededForTarget!, 'Final exam': t.neededForTarget! })).toBeCloseTo(85, 9);
  });
  it('lists what is still open', () => expect(openCategories(r).map((o) => [o.category.name, o.weightLeft])).toEqual([['Quizzes', 10], ['Final exam', 50]]));
});

describe('course colours', () => {
  const cs = ['BIOL 2290', 'CHEM 2213', 'STATS 2244', 'PSYCH 2135'].map((code) => course([], { id: code, code, name: '' }));
  it('gives each course its own colour, whatever the order', () => {
    const a = courseColorer(cs, [{ course: 'Volunteering' }]);
    const b = courseColorer([...cs].reverse(), [{ course: 'Volunteering' }]);
    const labels = [...cs.map((c) => c.code), 'Volunteering'];
    expect(new Set(labels.map(a)).size).toBe(5);
    expect(labels.map(a)).toEqual(labels.map(b));
    expect(a('biol 2290')).toBe(a('BIOL 2290'));
    expect(a(undefined)).toBeNull();
  });
  it('keeps a colour you picked', () => {
    const f = courseColorer([{ ...cs[0], color: 3 }, ...cs.slice(1)], []);
    expect(f('BIOL 2290')).toBe(3);
    expect(cs.slice(1).map((c) => f(c.code))).not.toContain(3);
  });
});

describe('free time', () => {
  it('finds gaps around events and ignores deadlines', () => {
    const tz = 'America/Toronto';
    const day = DateTime.fromISO('2026-12-03', { zone: tz });
    const at = (h: number) => day.set({ hour: h }).toUTC().toISO()!;
    const events = [ev({ id: 'a', start: at(10), end: at(12) }), ev({ id: 'b', start: at(11), end: at(13) }), ev({ id: 'd', kind: 'deadline', start: at(15), end: at(15) })];
    expect(freeSlots(events, day, day.endOf('day'), { dayStart: '09:00', dayEnd: '17:00', minMinutes: 60 })).toEqual([
      { date: '2026-12-03', start: '09:00', end: '10:00', minutes: 60 },
      { date: '2026-12-03', start: '13:00', end: '17:00', minutes: 240 },
    ]);
    expect(freeSlots(events, day.set({ hour: 14, minute: 30 }), day.endOf('day'), { dayStart: '09:00', dayEnd: '17:00', minMinutes: 60 })[0].start).toBe('14:30');
  });
});

describe('repeating deadlines are ticked off one at a time', () => {
  const quiz = ev({ id: 'q', kind: 'deadline', rrule: 'FREQ=WEEKLY', start: '2026-12-01T17:00:00.000Z', end: '2026-12-01T17:00:00.000Z', priority: 'High' });
  const range = [new Date('2026-11-30'), new Date('2026-12-20')] as const;
  const done = (s: EventStore) => expandEvent(s.get('q')!, ...range).map((o) => o.done);
  it('marks only that week, and undo restores it', () => {
    const s = new EventStore({ events: [quiz] }, () => undefined);
    s.setDone('q', true, '2026-12-08T17:00:00.000Z');
    expect(done(s)).toEqual([false, true, false]);
    expect(CalEventSchema.parse(s.get('q')).doneDates).toEqual(['2026-12-08T17:00:00.000Z']);
    const cfg = { reminderLeadTimes: { High: [60], Medium: [], Low: [] }, allDayReminderTime: '09:00' };
    expect(computeReminders(s.list(), cfg, ...range).map((r) => r.occurrenceStart.slice(0, 10))).toEqual(['2026-12-01', '2026-12-15']);
    s.undo();
    expect(done(s)).toEqual([false, false, false]);
  });
});

it('a course colour survives validation', () => expect(CourseSchema.parse({ ...course([]), color: 4 }).color).toBe(4));
