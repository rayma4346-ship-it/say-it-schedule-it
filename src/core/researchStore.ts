import { applyInfo, mergeTracker, outreachId, type Outreach, type OutreachInfo } from '../shared/research';

export interface ResearchFile {
  version: 1;
  people: Outreach[];
  tombstones?: Record<string, string>;
}
export interface ResearchSnapshot {
  people: Outreach[];
  undoLabel: string | null;
}

/** The researchers you're contacting. Same shape as the other stores: saves itself, short undo history, syncs between devices. */
export class ResearchStore {
  private people: Outreach[];
  private tombstones: Record<string, string>;
  private undoStack: { label: string; people: Outreach[] }[] = [];
  private listeners = new Set<(s: ResearchSnapshot) => void>();

  constructor(
    initial: Partial<ResearchFile> | null,
    private save: (json: string) => void,
  ) {
    this.people = initial?.people ?? [];
    this.tombstones = initial?.tombstones ?? {};
  }

  onChange(fn: (s: ResearchSnapshot) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  list(): Outreach[] {
    return this.people;
  }

  snapshot(): ResearchSnapshot {
    return { people: this.people, undoLabel: this.undoStack.at(-1)?.label ?? null };
  }

  private emit(): ResearchSnapshot {
    this.save(JSON.stringify({ version: 1, people: this.people, tombstones: this.tombstones } satisfies ResearchFile));
    const s = this.snapshot();
    for (const fn of this.listeners) fn(s);
    return s;
  }

  private write(next: Outreach[]): ResearchSnapshot {
    const now = new Date().toISOString();
    const ids = new Set(next.map((o) => o.id));
    for (const o of this.people) if (!ids.has(o.id)) this.tombstones[o.id] = now;
    for (const o of next) delete this.tombstones[o.id];
    this.people = next;
    return this.emit();
  }

  private commit(label: string, next: Outreach[]): ResearchSnapshot {
    this.undoStack.push({ label, people: this.people });
    if (this.undoStack.length > 30) this.undoStack.shift();
    return this.write(next);
  }

  private upsert(items: Outreach[]): Outreach[] {
    const by = new Map(this.people.map((o) => [o.id, o]));
    for (const o of items) by.set(o.id, o);
    return [...by.values()];
  }

  /** Add someone, or save your changes to them. */
  savePerson(o: Outreach): ResearchSnapshot {
    const prev = this.people.find((x) => x.id === o.id);
    const now = new Date().toISOString();
    if (prev) return this.commit(`edit ${o.name}`, this.upsert([{ ...o, seen: prev.seen, createdAt: prev.createdAt, edited: true, updatedAt: now }]));
    const id = outreachId(o.name);
    const same = this.people.find((x) => x.id === id);
    if (same && !same.hidden) throw new Error(`${same.name} is already on your list.`);
    return this.commit(`add ${o.name}`, this.upsert([{ ...o, id, seen: same?.seen, hidden: undefined, edited: true, updatedAt: now }]));
  }

  deletePerson(id: string): ResearchSnapshot {
    const o = this.people.find((x) => x.id === id);
    if (!o) return this.snapshot();
    // Someone a tracker still lists would come straight back, so hide them instead.
    const next = o.seen ? this.upsert([{ ...o, hidden: true, updatedAt: new Date().toISOString() }]) : this.people.filter((x) => x.id !== id);
    return this.commit(`delete ${o.name}`, next);
  }

  /** Add what a pasted message said, as one undoable step. */
  addInfo(infos: OutreachInfo[]): { added: number; updated: number } {
    const now = new Date().toISOString();
    const by = new Map(this.people.map((o) => [o.id, o]));
    let added = 0;
    let updated = 0;
    for (const info of infos) {
      const id = outreachId(info.name);
      const prev = by.get(id);
      if (prev && !prev.hidden) updated++;
      else added++;
      by.set(id, { ...applyInfo(prev, info, now), hidden: undefined, edited: true });
    }
    if (infos.length) this.commit(infos.length === 1 ? `update ${infos[0].name}` : `update ${infos.length} researchers`, [...by.values()]);
    return { added, updated };
  }

  /** Background read of a linked tracker: not on the undo list, like the connected calendars. */
  applyTracker(rows: OutreachInfo[], sourceId: string): { added: number; updated: number; removed: number } {
    const plan = mergeTracker(this.people, rows, sourceId, new Date().toISOString());
    if (plan.upserts.length || plan.removeIds.length) {
      const gone = new Set(plan.removeIds);
      this.undoStack = []; // undo restores the whole list, which would drop what the tracker just brought in
      this.write(this.upsert(plan.upserts).filter((o) => !gone.has(o.id)));
    }
    return { added: plan.added, updated: plan.updated, removed: plan.removeIds.length };
  }

  /** Unlinking keeps everyone; they just stop updating by themselves. */
  forgetSource(sourceId: string): void {
    if (!this.people.some((o) => o.seen?.[sourceId] !== undefined)) return;
    const now = new Date().toISOString();
    this.write(
      this.people
        .map((o) => {
          if (o.seen?.[sourceId] === undefined) return o;
          const { [sourceId]: _gone, ...rest } = o.seen;
          return { ...o, seen: Object.keys(rest).length ? rest : undefined, updatedAt: now };
        })
        .filter((o) => !(o.hidden && !o.seen)),
    );
  }

  undo(): ResearchSnapshot {
    const last = this.undoStack.pop();
    if (!last) return this.snapshot();
    const now = new Date().toISOString();
    const current = new Map(this.people.map((o) => [o.id, o]));
    return this.write(last.people.map((o) => (current.get(o.id) === o ? o : { ...o, updatedAt: now })));
  }

  exportSync(): { people: Record<string, Outreach>; tombstones: Record<string, string> } {
    return { people: Object.fromEntries(this.people.map((o) => [o.id, o])), tombstones: { ...this.tombstones } };
  }

  importSync(people: Record<string, Outreach>, tombstones: Record<string, string>): void {
    this.people = Object.values(people).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
    this.tombstones = { ...tombstones };
    this.undoStack = [];
    this.emit();
  }
}
