import type { Course } from '../shared/types';

export interface GradeEntry {
  courseId: string;
  categoryId: string;
  itemId: string | null;
  itemName: string;
  score: number;
  outOf: number;
}

export interface GradesFile {
  version: 1;
  courses: Course[];
  /** course id -> deletion time, so deleting a course syncs to your other devices. */
  tombstones?: Record<string, string>;
}

type Snapshot = { courses: Course[]; undoLabel: string | null };

/** Courses, weights and grades, with a short undo history. Where it's saved is up to the platform. */
export class GradeStore {
  private courses: Course[];
  private tombstones: Record<string, string>;
  private undoStack: { label: string; courses: Course[] }[] = [];
  private listeners = new Set<(s: Snapshot) => void>();

  constructor(
    initial: Partial<GradesFile> | null,
    private save: (json: string) => void,
  ) {
    this.courses = initial?.courses ?? [];
    this.tombstones = initial?.tombstones ?? {};
  }

  onChange(fn: (s: Snapshot) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  list(): Course[] {
    return this.courses;
  }

  snapshot(): Snapshot {
    return { courses: this.courses, undoLabel: this.undoStack.at(-1)?.label ?? null };
  }

  private write(next: Course[]): Snapshot {
    const now = new Date().toISOString();
    const ids = new Set(next.map((c) => c.id));
    for (const c of this.courses) if (!ids.has(c.id)) this.tombstones[c.id] = now;
    for (const c of next) delete this.tombstones[c.id];
    this.courses = next;
    this.save(JSON.stringify({ version: 1, courses: this.courses, tombstones: this.tombstones } satisfies GradesFile));
    const s = this.snapshot();
    for (const fn of this.listeners) fn(s);
    return s;
  }

  private commit(label: string, next: Course[]): Snapshot {
    this.undoStack.push({ label, courses: this.courses });
    if (this.undoStack.length > 30) this.undoStack.shift();
    return this.write(next);
  }

  saveCourse(course: Course): Snapshot {
    const now = new Date().toISOString();
    const exists = this.courses.some((c) => c.id === course.id);
    const c = { ...course, updatedAt: now };
    return this.commit(exists ? `edit ${course.code || course.name}` : `add ${course.code || course.name}`, exists ? this.courses.map((x) => (x.id === c.id ? c : x)) : [...this.courses, c]);
  }

  deleteCourse(id: string): Snapshot {
    const c = this.courses.find((x) => x.id === id);
    return this.commit(`delete ${c?.code || c?.name || 'course'}`, this.courses.filter((x) => x.id !== id));
  }

  /** Add or update graded items (from the review panel). */
  applyEntries(entries: GradeEntry[]): Snapshot {
    const now = new Date().toISOString();
    const next = this.courses.map((c) => {
      const mine = entries.filter((e) => e.courseId === c.id);
      if (!mine.length) return c;
      const items = [...c.items];
      for (const e of mine) {
        const idx = e.itemId ? items.findIndex((i) => i.id === e.itemId) : items.findIndex((i) => i.name.trim().toLowerCase() === e.itemName.trim().toLowerCase() && i.categoryId === e.categoryId);
        const item = { id: idx >= 0 ? items[idx].id : globalThis.crypto.randomUUID(), categoryId: e.categoryId, name: e.itemName.trim() || 'Grade', score: e.score, outOf: e.outOf };
        if (idx >= 0) items[idx] = item;
        else items.push(item);
      }
      return { ...c, items, updatedAt: now };
    });
    return this.commit(entries.length === 1 ? `add grade "${entries[0].itemName}"` : `add ${entries.length} grades`, next);
  }

  undo(): Snapshot {
    const last = this.undoStack.pop();
    if (!last) return this.snapshot();
    // Restored courses count as changed now, so the undo also wins on your other devices.
    const now = new Date().toISOString();
    const current = new Map(this.courses.map((c) => [c.id, c]));
    return this.write(last.courses.map((c) => (current.get(c.id) === c ? c : { ...c, updatedAt: now })));
  }

  // ----- sync -----

  exportSync(): { courses: Record<string, Course>; tombstones: Record<string, string> } {
    return { courses: Object.fromEntries(this.courses.map((c) => [c.id, c])), tombstones: { ...this.tombstones } };
  }

  importSync(courses: Record<string, Course>, tombstones: Record<string, string>): void {
    this.courses = Object.values(courses).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    this.tombstones = { ...tombstones };
    this.undoStack = [];
    this.save(JSON.stringify({ version: 1, courses: this.courses, tombstones: this.tombstones } satisfies GradesFile));
    const s = this.snapshot();
    for (const fn of this.listeners) fn(s);
  }
}
