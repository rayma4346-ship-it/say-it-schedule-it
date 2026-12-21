import type { CalEvent, DraftEvent, EventsSnapshot, Priority } from '../shared/types';
import { draftToEvent } from '../shared/normalize';
import { applyAiPriority, setUserPriority } from '../shared/priority';
import { normalizeInstant } from '../shared/recurrence';

interface Change {
  id: string;
  before: CalEvent | null;
}
interface UndoEntry {
  label: string;
  changes: Change[];
}

export interface EventsFile {
  version: 1;
  events: CalEvent[];
  /** Synced items you deleted, so the next sync doesn't bring them back. */
  dismissed?: string[];
  /** id -> deletion time, so a deletion syncs to your other devices. */
  tombstones?: Record<string, string>;
}

const MAX_UNDO = 50;

/** Local-first event storage: one JSON file in the user-data folder, plus an in-memory undo stack. */
export class EventStore {
  private events = new Map<string, CalEvent>();
  private undoStack: UndoEntry[] = [];
  private dismissed = new Set<string>();
  private tombstones = new Map<string, string>();
  private listeners = new Set<(s: EventsSnapshot) => void>();

  /**
   * @param initial what was saved last time (or null)
   * @param save called with the JSON to store after every change (the platform decides where)
   */
  constructor(
    initial: Partial<EventsFile> | null,
    private save: (json: string) => void,
  ) {
    for (const e of initial?.events ?? []) this.events.set(e.id, e);
    for (const id of initial?.dismissed ?? []) this.dismissed.add(id);
    for (const [id, at] of Object.entries(initial?.tombstones ?? {})) this.tombstones.set(id, at);
  }

  /** Every write goes through these two, so deletions are remembered for sync. */
  private setEvent(e: CalEvent): void {
    this.events.set(e.id, e);
    this.tombstones.delete(e.id);
  }

  private dropEvent(id: string): void {
    if (this.events.delete(id)) this.tombstones.set(id, new Date().toISOString());
  }

  onChange(fn: (s: EventsSnapshot) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  list(): CalEvent[] {
    return [...this.events.values()];
  }

  get(id: string): CalEvent | undefined {
    return this.events.get(id);
  }

  snapshot(): EventsSnapshot {
    return { events: this.list(), undoLabel: this.undoStack.at(-1)?.label ?? null };
  }

  private commit(label: string, changes: Change[]): EventsSnapshot {
    if (changes.length) {
      this.undoStack.push({ label, changes });
      if (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
    }
    this.persist();
    const snap = this.snapshot();
    for (const fn of this.listeners) fn(snap);
    return snap;
  }

  private persist(): void {
    const data: EventsFile = { version: 1, events: this.list(), dismissed: [...this.dismissed], tombstones: Object.fromEntries(this.tombstones) };
    this.save(JSON.stringify(data));
  }

  private put(e: CalEvent, changes: Change[]): void {
    changes.push({ id: e.id, before: this.events.get(e.id) ?? null });
    this.setEvent(e);
  }

  /** Save approved drafts. Approval counts as review, so ambiguity flags are cleared. */
  addDrafts(drafts: DraftEvent[]): EventsSnapshot {
    const now = new Date().toISOString();
    const changes: Change[] = [];
    for (const d of drafts) {
      const id = this.events.has(d.id) ? globalThis.crypto.randomUUID() : d.id;
      this.put({ ...draftToEvent({ ...d, id }, now), flags: [] }, changes);
    }
    return this.commit(drafts.length === 1 ? `add "${drafts[0].title}"` : `add ${drafts.length} events`, changes);
  }

  /** Insert or replace (by id) — used by .ics import. */
  upsertMany(events: CalEvent[], label: string): { snapshot: EventsSnapshot; added: number; updated: number } {
    const changes: Change[] = [];
    let added = 0;
    let updated = 0;
    for (const e of events) {
      const existing = this.events.get(e.id);
      if (existing) {
        updated++;
        this.put({ ...e, createdAt: existing.createdAt }, changes);
      } else {
        added++;
        this.put(e, changes);
      }
    }
    return { snapshot: this.commit(label, changes), added, updated };
  }

  /** Edit from the UI. A priority change through an edit is always a manual (user-set) change. */
  update(next: CalEvent, label = 'edit'): EventsSnapshot {
    const prev = this.events.get(next.id);
    if (!prev) throw new Error('Event not found');
    let e: CalEvent = { ...next, createdAt: prev.createdAt, updatedAt: new Date().toISOString() };
    // Editing a synced item keeps your version from now on (sync won't overwrite it).
    if (prev.sourceId && (['title', 'start', 'end', 'allDay', 'location', 'notes', 'rrule'] as const).some((k) => prev[k] !== e[k])) e.userEdited = true;
    if (e.priority !== prev.priority && !e.priorityUserSet) e = setUserPriority({ ...e, priority: prev.priority }, e.priority);
    const changes: Change[] = [];
    this.put(e, changes);
    return this.commit(e.priority !== prev.priority ? 'priority change' : label, changes);
  }

  /** Mark a deadline done. For a repeating one, pass the occurrence so only that one is marked. */
  setDone(id: string, done: boolean, occurrenceStart?: string): EventsSnapshot {
    const prev = this.events.get(id);
    if (!prev) throw new Error('Event not found');
    const changes: Change[] = [];
    let next: CalEvent = { ...prev, done };
    if (prev.rrule && occurrenceStart) {
      const key = prev.allDay ? occurrenceStart : normalizeInstant(occurrenceStart);
      const dates = new Set(prev.doneDates ?? []);
      if (done) dates.add(key);
      else dates.delete(key);
      next = { ...prev, done: false, doneDates: [...dates].sort() };
    }
    this.put({ ...next, updatedAt: new Date().toISOString() }, changes);
    return this.commit(done ? `mark "${prev.title}" done` : `mark "${prev.title}" not done`, changes);
  }

  setPriority(id: string, priority: Priority): EventsSnapshot {
    const prev = this.events.get(id);
    if (!prev) throw new Error('Event not found');
    const changes: Change[] = [];
    this.put({ ...setUserPriority(prev, priority), updatedAt: new Date().toISOString() }, changes);
    return this.commit('priority change', changes);
  }

  /** Apply AI suggestions; user-set priorities are never touched. */
  applyAiPriorities(items: { id: string; priority: Priority; priorityReason: string }[]): { snapshot: EventsSnapshot; changed: number; locked: number } {
    const changes: Change[] = [];
    let changed = 0;
    let locked = 0;
    for (const it of items) {
      const prev = this.events.get(it.id);
      if (!prev) continue;
      if (prev.priorityUserSet) {
        locked++;
        continue;
      }
      const next = applyAiPriority(prev, it);
      if (next.priority !== prev.priority || next.priorityReason !== prev.priorityReason) {
        if (next.priority !== prev.priority) changed++;
        this.put({ ...next, updatedAt: new Date().toISOString() }, changes);
      }
    }
    return { snapshot: this.commit('AI re-assessment', changes), changed, locked };
  }

  remove(id: string): EventsSnapshot {
    const prev = this.events.get(id);
    if (!prev) return this.snapshot();
    this.dropEvent(id);
    if (prev.sourceId) this.dismissed.add(id);
    return this.commit(`delete "${prev.title}"`, [{ id, before: prev }]);
  }

  removeOccurrence(id: string, occurrenceStart: string): EventsSnapshot {
    const prev = this.events.get(id);
    if (!prev) throw new Error('Event not found');
    if (!prev.rrule) return this.remove(id);
    const key = prev.allDay ? occurrenceStart : normalizeInstant(occurrenceStart);
    const changes: Change[] = [];
    this.put({ ...prev, exdates: [...prev.exdates, key], updatedAt: new Date().toISOString() }, changes);
    return this.commit(`delete one "${prev.title}"`, changes);
  }

  /** Apply a planner suggestion (adds, edits and deletes) as one undoable step. */
  applyProposal(adds: DraftEvent[], updates: CalEvent[], deleteIds: string[], label: string): EventsSnapshot {
    const now = new Date().toISOString();
    const changes: Change[] = [];
    for (const d of adds) this.put({ ...draftToEvent({ ...d, id: this.events.has(d.id) ? globalThis.crypto.randomUUID() : d.id }, now), flags: [] }, changes);
    for (const u of updates) {
      const prev = this.events.get(u.id);
      if (!prev) continue;
      this.put({ ...u, createdAt: prev.createdAt, updatedAt: now, flags: [] }, changes);
    }
    for (const id of deleteIds) {
      const prev = this.events.get(id);
      if (!prev) continue;
      changes.push({ id, before: prev });
      this.dropEvent(id);
      if (prev.sourceId) this.dismissed.add(id);
    }
    return this.commit(label, changes);
  }

  dismissedIds(): Set<string> {
    return new Set(this.dismissed);
  }

  /**
   * Apply a sync from a connected calendar. Not added to the undo stack, so a background sync
   * never hijacks Ctrl+Z (you can still edit or delete synced items normally).
   */
  applySync(adds: CalEvent[], updates: CalEvent[], removeIds: string[]): void {
    if (!adds.length && !updates.length && !removeIds.length) return;
    for (const e of [...adds, ...updates]) this.setEvent(e);
    for (const id of removeIds) this.dropEvent(id);
    this.persist();
    const snap = this.snapshot();
    for (const fn of this.listeners) fn(snap);
  }

  /** Remove everything that came from a source (when you disconnect it). */
  removeSource(sourceId: string): void {
    let changed = false;
    for (const e of this.list()) {
      if (e.sourceId === sourceId) {
        this.dropEvent(e.id);
        changed = true;
      }
    }
    for (const id of [...this.dismissed]) if (id.startsWith(`src-${sourceId}-`)) this.dismissed.delete(id);
    if (changed) {
      this.persist();
      const snap = this.snapshot();
      for (const fn of this.listeners) fn(snap);
    }
  }

  undo(): EventsSnapshot {
    const entry = this.undoStack.pop();
    if (!entry) return this.snapshot();
    for (const c of [...entry.changes].reverse()) {
      // Restored items count as changed now, so the undo also wins on your other devices.
      if (c.before) this.setEvent({ ...c.before, updatedAt: new Date().toISOString() });
      else this.dropEvent(c.id);
    }
    this.persist();
    const snap = this.snapshot();
    for (const fn of this.listeners) fn(snap);
    return snap;
  }

  // ----- sync -----

  exportSync(): { events: Record<string, CalEvent>; tombstones: Record<string, string>; dismissed: string[] } {
    return { events: Object.fromEntries(this.events), tombstones: Object.fromEntries(this.tombstones), dismissed: [...this.dismissed] };
  }

  /** Replace everything with the merged copy from sync (not undoable; your other device already has it). */
  importSync(events: Record<string, CalEvent>, tombstones: Record<string, string>, dismissed: string[]): void {
    this.events = new Map(Object.entries(events));
    this.tombstones = new Map(Object.entries(tombstones));
    this.dismissed = new Set(dismissed);
    this.undoStack = [];
    this.persist();
    const snap = this.snapshot();
    for (const fn of this.listeners) fn(snap);
  }
}
