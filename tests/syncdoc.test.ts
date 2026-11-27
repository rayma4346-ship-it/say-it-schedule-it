import { describe, expect, it } from 'vitest';
import { canonical, decryptDoc, emptyDoc, encryptDoc, mergeDocs, WrongPasswordError, type SyncDoc } from '../src/shared/syncDoc';
import type { Course } from '../src/shared/types';
import { ev } from './helpers';

const NOW = new Date('2026-11-27T12:00:00Z');
const doc = (p: Partial<SyncDoc>): SyncDoc => ({ ...emptyDoc(), ...p });
const course = (id: string, updatedAt: string, name = id): Course => ({ id, code: name, name, categories: [], items: [], scale: [], target: null, notes: '', createdAt: '', updatedAt });

describe('mergeDocs', () => {
  it('combines items created on different devices', () => {
    const pc = doc({ events: { a: ev({ id: 'a' }) } });
    const phone = doc({ events: { b: ev({ id: 'b' }) } });
    expect(Object.keys(mergeDocs(pc, phone, NOW).events).sort()).toEqual(['a', 'b']);
  });

  it('the newest edit wins', () => {
    const pc = doc({ events: { a: ev({ id: 'a', title: 'old', updatedAt: '2026-11-27T10:00:00.000Z' }) } });
    const phone = doc({ events: { a: ev({ id: 'a', title: 'new', updatedAt: '2026-11-27T11:00:00.000Z' }) } });
    expect(mergeDocs(pc, phone, NOW).events.a.title).toBe('new');
    expect(mergeDocs(phone, pc, NOW).events.a.title).toBe('new');
  });

  it('a deletion beats an older copy, but not an edit made after it', () => {
    const pc = doc({ eventTombstones: { a: '2026-11-27T11:00:00.000Z' } });
    const olderCopy = doc({ events: { a: ev({ id: 'a', updatedAt: '2026-11-27T10:00:00.000Z' }) } });
    const m = mergeDocs(pc, olderCopy, NOW);
    expect(m.events.a).toBeUndefined();
    expect(m.eventTombstones.a).toBe('2026-11-27T11:00:00.000Z');

    const laterEdit = doc({ events: { a: ev({ id: 'a', updatedAt: '2026-11-27T11:30:00.000Z' }) } });
    const m2 = mergeDocs(pc, laterEdit, NOW);
    expect(m2.events.a).toBeDefined();
    expect(m2.eventTombstones.a).toBeUndefined();
  });

  it('is order-independent and idempotent', () => {
    const a = doc({ events: { x: ev({ id: 'x', updatedAt: '2026-11-27T10:00:00.000Z' }) }, courses: { c: course('c', '2026-11-26T00:00:00.000Z') }, dismissed: ['z'] });
    const b = doc({ events: { x: ev({ id: 'x', title: 'tie', updatedAt: '2026-11-27T10:00:00.000Z' }) }, courseTombstones: { d: '2026-11-20T00:00:00.000Z' }, dismissed: ['y'] });
    const ab = mergeDocs(a, b, NOW);
    expect(canonical(ab)).toBe(canonical(mergeDocs(b, a, NOW)));
    expect(canonical(mergeDocs(ab, ab, NOW))).toBe(canonical(ab));
    expect(ab.dismissed).toEqual(['y', 'z']);
  });

  it('merges courses the same way and forgets very old tombstones', () => {
    const a = doc({ courses: { c1: course('c1', '2026-11-01T00:00:00.000Z', 'BIOL') }, courseTombstones: { old: '2026-01-01T00:00:00.000Z' } });
    const b = doc({ courses: { c1: course('c1', '2026-11-02T00:00:00.000Z', 'BIOL 201') } });
    const m = mergeDocs(a, b, NOW);
    expect(m.courses.c1.name).toBe('BIOL 201');
    expect(m.courseTombstones.old).toBeUndefined();
  });
});

describe('encryption', () => {
  it('round-trips with the right password and refuses the wrong one', async () => {
    const d = doc({ events: { a: ev({ id: 'a', title: 'Secret exam' }) } });
    const box = await encryptDoc(d, 'correct horse');
    expect(box).not.toContain('Secret exam');
    expect((await decryptDoc(box, 'correct horse')).events.a.title).toBe('Secret exam');
    await expect(decryptDoc(box, 'wrong')).rejects.toBeInstanceOf(WrongPasswordError);
  });
});
