import { findCourse, normalizeCourseKey } from './grades';
import type { CalEvent, Course, GradeCategory } from './types';

/** What a deadline or exam counts for in its course. */
export interface Worth {
  course: Course;
  category: GradeCategory;
  /** Percent of the final course grade for this one item, or null when the syllabus doesn't say how many there are. */
  percent: number | null;
  /** True when you picked the category yourself. */
  chosen: boolean;
}

/** Different words for the same kind of work. The first word stands for the group. */
const SYNONYMS: string[][] = [
  ['assignment', 'homework', 'hw', 'pset', 'problem'],
  ['midterm', 'test'],
  ['essay', 'paper'],
  ['lab', 'laboratory'],
  ['presentation', 'talk', 'seminar'],
  ['participation', 'attendance'],
  ['discussion', 'forum', 'post'],
  ['exam', 'examination'],
];
const CANON = new Map(SYNONYMS.flatMap((g) => g.map((w) => [w, g[0]] as const)));
const STOP = new Set(['the', 'a', 'an', 'of', 'for', 'and', 'in', 'on', 'to', 'due', 'set', 'submit', 'hand', 'finish', 'part', 'course', 'grade', 'mark', 'component', 'total']);
/** Preparing for an exam isn't the exam. */
const NOT_GRADED = /\b(study|studying|review|revise|prep|prepare|practice|practise|office hours?|start|outline|draft|plan)\b|^(read|watch)\b/i;
/** Things there is normally one of. */
const ONE_OFF = new Set(['final', 'midterm', 'exam', 'essay', 'project', 'presentation', 'thesis', 'portfolio']);

function words(text: string, course: Course): string[] {
  const skip = new Set(`${course.code} ${course.name}`.toLowerCase().split(/[^a-z0-9]+/));
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !STOP.has(w))
    .map((w) => (w.length > 3 && w.endsWith('zes') ? w.slice(0, -3) : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w))
    .map((w) => CANON.get(w) ?? w)
    // Course words ("Lab" in "Lab Methods") only count when they are also a kind of work.
    .filter((w) => !skip.has(w) || CANON.has(w) || ONE_OFF.has(w) || /^\d+$/.test(w));
}

/** Best category for a title, or null when nothing fits or two fit equally well. */
export function matchCategory(title: string, course: Course): GradeCategory | null {
  if (NOT_GRADED.test(title)) return null;
  const have = new Set(words(title, course));
  let best: GradeCategory | null = null;
  let bestScore = 0;
  let tie = false;
  for (const cat of course.categories) {
    const want = [...new Set(words(cat.name, course))];
    if (!want.length) continue;
    // "Midterm 2" must not match the "Midterm 1" category.
    if (want.some((w) => /^\d+$/.test(w) && !have.has(w))) continue;
    const kinds = want.filter((w) => !/^\d+$/.test(w));
    const hits = kinds.filter((w) => have.has(w)).length;
    if (!hits) continue;
    const score = hits / kinds.length + want.length * 0.01 * (hits === kinds.length ? 1 : 0);
    if (score > bestScore) [best, bestScore, tie] = [cat, score, false];
    else if (score === bestScore) tie = true;
  }
  return tie || bestScore < 0.5 ? null : best;
}

/** Share of the final grade for one item of a category. */
export function percentEach(cat: GradeCategory, course: Course): number | null {
  if (cat.expectedCount && cat.expectedCount > 0) return cat.weight / Math.max(1, cat.expectedCount - cat.dropLowest);
  const kinds = words(cat.name, course);
  // "Midterm" is one thing; "Midterms" or "Quizzes" are several and we don't know how many.
  const plural = /s\b/i.test(cat.name.trim()) && !/ss\b/i.test(cat.name.trim());
  return !plural && kinds.some((w) => ONE_OFF.has(w)) ? cat.weight : null;
}

export function worthOf(e: Pick<CalEvent, 'title' | 'course' | 'rrule' | 'kind' | 'source' | 'gradeCategoryId'>, courses: Course[]): Worth | null {
  if (!e.course || e.gradeCategoryId === 'none' || !normalizeCourseKey(e.course)) return null;
  const course = findCourse(courses, e.course);
  if (!course) return null;
  const picked = e.gradeCategoryId ? course.categories.find((c) => c.id === e.gradeCategoryId) : undefined;
  // A weekly class isn't graded work, even if it's called "Lab".
  if (!picked && e.rrule && e.kind !== 'deadline') return null;
  const category = picked ?? matchCategory(e.title, course);
  if (!category || !(category.weight > 0)) return null;
  return { course, category, percent: percentEach(category, course), chosen: !!picked };
}

const round = (n: number) => (n >= 10 ? Math.round(n) : Math.round(n * 10) / 10);

/** "25%" or "part of 20%" */
export function worthLabel(w: Worth): string {
  return w.percent === null ? `part of ${round(w.category.weight)}%` : `${round(w.percent)}%`;
}
