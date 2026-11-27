import { describe, expect, it } from 'vitest';
import { computeCourse, findCourse, letterFor } from '../src/shared/grades';
import type { Course, GradeCategory, GradeItem } from '../src/shared/types';

const cat = (id: string, weight: number, over: Partial<GradeCategory> = {}): GradeCategory => ({ id, name: id, weight, dropLowest: 0, expectedCount: null, method: 'equal', ...over });
const item = (categoryId: string, score: number | null, outOf = 100, name = 'x'): GradeItem => ({ id: `${categoryId}-${name}-${Math.random()}`, categoryId, name, score, outOf });
const course = (categories: GradeCategory[], items: GradeItem[], over: Partial<Course> = {}): Course => ({
  id: 'c1', code: 'BIOL 201', name: 'Cell Biology', categories, items, scale: [], target: null, notes: '', createdAt: '', updatedAt: '', ...over,
});

describe('computeCourse', () => {
  it('weights categories and re-scales to what has been graded', () => {
    // Quizzes 20% (avg 90), Midterm 30% (80), Final 50% (not yet) -> (0.2*90 + 0.3*80) / 0.5 = 84
    const r = computeCourse(course([cat('q', 20), cat('m', 30), cat('f', 50)], [item('q', 45, 50), item('q', 9, 10), item('m', 80)]));
    expect(r.current).toBeCloseTo(84, 5);
    expect(r.gradedWeight).toBeCloseTo(50, 5);
    expect(r.totalWeight).toBe(100);
  });

  it('"equal" averages percentages; "points" uses total points', () => {
    const items = [item('q', 10, 10), item('q', 0, 40)];
    expect(computeCourse(course([cat('q', 100)], items)).current).toBeCloseTo(50);
    expect(computeCourse(course([cat('q', 100, { method: 'points' })], items)).current).toBeCloseTo(20);
  });

  it('drops the lowest N only once there are more than N grades', () => {
    const c = cat('q', 100, { dropLowest: 1 });
    expect(computeCourse(course([c], [item('q', 40)])).current).toBeCloseTo(40);
    const r = computeCourse(course([c], [item('q', 40), item('q', 90), item('q', 80)]));
    expect(r.current).toBeCloseTo(85);
    expect(r.categories[0].dropped).toHaveLength(1);
  });

  it('ungraded items (score null) are ignored', () => {
    expect(computeCourse(course([cat('a', 100)], [item('a', 70), item('a', null)])).current).toBeCloseTo(70);
  });

  it('nothing graded -> null', () => {
    expect(computeCourse(course([cat('a', 100)], [])).current).toBeNull();
  });

  it('bonus marks can push a category above 100%', () => {
    expect(computeCourse(course([cat('a', 100)], [item('a', 105)])).current).toBeCloseTo(105);
  });

  it('no weights yet -> falls back to total points', () => {
    const r = computeCourse(course([], [item('x', 30, 40), item('x', 10, 10)]));
    expect(r.current).toBeCloseTo(80);
  });

  it('reports graded items outside any category', () => {
    expect(computeCourse(course([cat('a', 100)], [item('a', 70), item('zzz', 50)])).uncategorized).toHaveLength(1);
  });
});

describe('what do I need', () => {
  it('needed average on the remaining weight to reach the target', () => {
    // Graded 50% of course at 84 -> earned 42 points of 100. Target 80 -> need 38 from remaining 50 -> 76%
    const r = computeCourse(course([cat('q', 20), cat('m', 30), cat('f', 50)], [item('q', 90), item('m', 80)], { target: 80 }));
    expect(r.neededForTarget).toBeCloseTo(76);
  });

  it('uses expected counts for partly-graded categories', () => {
    // Labs 40% over 4 labs, 2 done at 100. Final 60%. Target 90.
    // earned = 40 * 0.5 * 1.0 = 20; left = 40*0.5 + 60 = 80; need (90 - 20) / 80 = 87.5%
    const r = computeCourse(course([cat('l', 40, { expectedCount: 4 }), cat('f', 60)], [item('l', 100), item('l', 100)], { target: 90 }));
    expect(r.neededForTarget).toBeCloseTo(87.5);
    expect(r.gradedWeight).toBeCloseTo(20);
  });

  it('null when everything is graded or there is no target', () => {
    expect(computeCourse(course([cat('a', 100)], [item('a', 70)], { target: 80 })).neededForTarget).toBeNull();
    expect(computeCourse(course([cat('a', 50), cat('b', 50)], [item('a', 70)])).neededForTarget).toBeNull();
  });
});

describe('letters and course matching', () => {
  const scale = [{ letter: 'A', min: 85 }, { letter: 'B', min: 70 }, { letter: 'C', min: 55 }, { letter: 'F', min: 0 }];
  it('maps a percentage to the syllabus scale', () => {
    expect(letterFor(85, scale)).toBe('A');
    expect(letterFor(84.99, scale)).toBe('B');
    expect(letterFor(10, scale)).toBe('F');
    expect(letterFor(90, [])).toBeNull();
  });

  it('matches course names loosely', () => {
    const cs = [course([], []), course([], [], { id: 'c2', code: 'CHEM 110', name: 'General Chemistry' })];
    expect(findCourse(cs, 'biol201')?.id).toBe('c1');
    expect(findCourse(cs, 'General Chemistry')?.id).toBe('c2');
    expect(findCourse(cs, 'CHEM 110 lab')?.id).toBe('c2');
    expect(findCourse(cs, 'PHYS 101')).toBeUndefined();
  });
});
