import type { Course, GradeCategory, GradeItem } from './types';

export interface CategoryResult {
  category: GradeCategory;
  /** Graded items that count (after dropping the lowest). */
  counted: GradeItem[];
  dropped: GradeItem[];
  /** Average as a fraction (0.85 = 85%), or null if nothing graded yet. Can exceed 1 with bonus marks. */
  average: number | null;
  gradedCount: number;
  /** Share of this category still to come (0..1), used for projections. */
  remaining: number;
}

export interface CourseResult {
  /** Current weighted average in percent, or null if nothing is graded. */
  current: number | null;
  letter: string | null;
  /** Sum of all category weights (should be 100). */
  totalWeight: number;
  /** Percent of the course (by weight) that has been graded so far. */
  gradedWeight: number;
  categories: CategoryResult[];
  /** Graded items that don't belong to any category (not counted in the weighted average). */
  uncategorized: GradeItem[];
  /** Average needed on everything still to come to reach the target, in percent. null if no target or nothing left. */
  neededForTarget: number | null;
}

const pct = (i: GradeItem) => (i.score ?? 0) / i.outOf;

export function categoryResult(cat: GradeCategory, items: GradeItem[]): CategoryResult {
  const graded = items.filter((i) => i.categoryId === cat.id && i.score !== null && i.outOf > 0);
  let counted = graded;
  let dropped: GradeItem[] = [];
  if (cat.dropLowest > 0 && graded.length > cat.dropLowest) {
    const sorted = [...graded].sort((a, b) => pct(a) - pct(b));
    dropped = sorted.slice(0, cat.dropLowest);
    counted = graded.filter((g) => !dropped.includes(g));
  }
  let average: number | null = null;
  if (counted.length) {
    average =
      cat.method === 'points'
        ? counted.reduce((s, i) => s + (i.score ?? 0), 0) / counted.reduce((s, i) => s + i.outOf, 0)
        : counted.reduce((s, i) => s + pct(i), 0) / counted.length;
  }
  const remaining = cat.expectedCount && cat.expectedCount > 0 ? Math.max(0, cat.expectedCount - graded.length) / cat.expectedCount : graded.length ? 0 : 1;
  return { category: cat, counted, dropped, average, gradedCount: graded.length, remaining };
}

export function letterFor(percent: number | null, scale: Course['scale']): string | null {
  if (percent === null || !scale.length) return null;
  const sorted = [...scale].sort((a, b) => b.min - a.min);
  return sorted.find((s) => percent >= s.min - 1e-9)?.letter ?? sorted[sorted.length - 1].letter;
}

/**
 * Current grade = weighted average over the categories that have at least one grade,
 * re-scaled to the weight graded so far (the way Brightspace/Canvas show a "current grade").
 */
export function computeCourse(course: Course): CourseResult {
  const ids = new Set(course.categories.map((c) => c.id));
  const categories = course.categories.map((c) => categoryResult(c, course.items));
  const uncategorized = course.items.filter((i) => !ids.has(i.categoryId) && i.score !== null);
  const totalWeight = course.categories.reduce((s, c) => s + Math.max(0, c.weight), 0);

  let current: number | null = null;
  let gradedWeight = 0;
  if (totalWeight > 0) {
    const graded = categories.filter((r) => r.average !== null && r.category.weight > 0);
    const w = graded.reduce((s, r) => s + r.category.weight, 0);
    if (w > 0) current = (graded.reduce((s, r) => s + r.category.weight * r.average!, 0) / w) * 100;
    gradedWeight = (categories.reduce((s, r) => s + r.category.weight * (1 - r.remaining), 0) / totalWeight) * 100;
  } else {
    // No weights yet: fall back to total points over everything graded.
    const graded = course.items.filter((i) => i.score !== null && i.outOf > 0);
    if (graded.length) current = (graded.reduce((s, i) => s + (i.score ?? 0), 0) / graded.reduce((s, i) => s + i.outOf, 0)) * 100;
  }

  let neededForTarget: number | null = null;
  if (course.target !== null && totalWeight > 0) {
    const earned = categories.reduce((s, r) => s + r.category.weight * (1 - r.remaining) * (r.average ?? 0), 0);
    const left = categories.reduce((s, r) => s + r.category.weight * r.remaining, 0);
    if (left > 1e-9) neededForTarget = (((course.target / 100) * totalWeight - earned) / left) * 100;
  }

  return { current, letter: letterFor(current, course.scale), totalWeight, gradedWeight, categories, uncategorized, neededForTarget };
}

/** Loose match for course names typed by people ("bio 201" vs "BIOL 201 - Cell Biology"). */
export function normalizeCourseKey(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function findCourse(courses: Course[], label: string | undefined | null): Course | undefined {
  if (!label) return undefined;
  const k = normalizeCourseKey(label);
  if (!k) return undefined;
  return courses.find((c) => normalizeCourseKey(c.code) === k || normalizeCourseKey(c.name) === k) ?? courses.find((c) => (c.code && k.includes(normalizeCourseKey(c.code))) || (normalizeCourseKey(c.code) && normalizeCourseKey(c.code).includes(k)));
}

export function courseLabel(c: Pick<Course, 'code' | 'name'>): string {
  return c.code && c.name ? `${c.code} – ${c.name}` : c.code || c.name || 'Untitled course';
}

export function fmtPct(n: number | null, digits = 1): string {
  return n === null ? '–' : `${n.toFixed(digits)}%`;
}

/** A category you could still earn marks in, and how much of the course that is. */
export interface OpenCategory {
  category: GradeCategory;
  /** Percent of the final grade still to come from this category. */
  weightLeft: number;
}

export function openCategories(r: CourseResult): OpenCategory[] {
  return r.categories.filter((k) => k.category.weight > 0 && k.remaining > 1e-9).map((k) => ({ category: k.category, weightLeft: k.category.weight * k.remaining }));
}

/**
 * "What if": the course average if the work still to come averages the given percent in each category.
 * Categories without a guess are left out, like ungraded work is in the current average.
 * (Dropped-lowest rules apply to grades you already have; guesses are averages, so nothing is dropped from them.)
 */
export function whatIf(r: CourseResult, guesses: Record<string, number | undefined>): number | null {
  let earned = 0;
  let weight = 0;
  for (const k of r.categories) {
    const w = k.category.weight;
    if (!(w > 0)) continue;
    const guess = guesses[k.category.id];
    const doneShare = k.average === null ? 0 : guess === undefined ? 1 : 1 - k.remaining;
    earned += w * doneShare * (k.average ?? 0) * 100;
    weight += w * doneShare;
    if (guess !== undefined && k.remaining > 0) {
      earned += w * k.remaining * guess;
      weight += w * k.remaining;
    }
  }
  return weight > 0 ? earned / weight : null;
}
