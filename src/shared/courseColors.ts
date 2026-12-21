import { findCourse, normalizeCourseKey } from './grades';
import type { CalEvent, Course } from './types';

/** Number of course colours (--c0 … --c7 in styles.css). */
export const COURSE_COLORS = 8;
export const COURSE_COLOR_NAMES = ['Blue', 'Green', 'Orange', 'Purple', 'Teal', 'Pink', 'Gold', 'Brown'];

function hash(s: string): number {
  let h = 5381;
  for (const ch of s) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0;
  return h;
}

/**
 * A colour for every course, the same on all your devices. Colours you picked come first; the rest
 * start from a slot based on the name and move along to a free one, so courses don't share a colour until all are used.
 */
export function courseColorer(courses: Course[], events: Pick<CalEvent, 'course'>[]): (label: string | undefined | null) => number | null {
  const byKey = new Map<string, number>();
  const used = new Set<number>();
  for (const c of courses) {
    if (c.color === undefined) continue;
    byKey.set(c.id, c.color % COURSE_COLORS);
    used.add(c.color % COURSE_COLORS);
  }
  const place = (key: string, name: string) => {
    if (byKey.has(key)) return;
    let slot = hash(normalizeCourseKey(name)) % COURSE_COLORS;
    if (used.size < COURSE_COLORS) while (used.has(slot)) slot = (slot + 1) % COURSE_COLORS;
    byKey.set(key, slot);
    used.add(slot);
  };
  const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  for (const c of [...courses].sort((a, b) => order(normalizeCourseKey(a.code || a.name), normalizeCourseKey(b.code || b.name)))) place(c.id, c.code || c.name);
  const keyOf = (label: string) => findCourse(courses, label)?.id ?? normalizeCourseKey(label);
  for (const label of [...new Set(events.map((e) => e.course).filter((x): x is string => !!x))].sort(order)) place(keyOf(label), label);
  return (label) => (label ? (byKey.get(keyOf(label)) ?? null) : null);
}
