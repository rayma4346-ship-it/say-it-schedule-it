import { describe, expect, it } from 'vitest';
import { heuristicPriority, normalizeFeedUrl, planSync, prepareIncoming } from '../src/shared/sync';
import { isDone, notionPageToEvent, pickDateProperty, type NotionPage } from '../src/shared/notion';
import { CHAT_TOOLS, ProposeChangesInput, ProposeNewEventsInput } from '../src/shared/chatTools';
import { AttachmentsSchema } from '../src/shared/schema';
import { importIcs } from '../src/shared/ics';
import type { CalendarSource } from '../src/shared/types';
import { ev } from './helpers';

const NY = 'America/New_York';
const NOW = new Date('2026-11-27T15:00:00Z');
const SRC: CalendarSource = { id: 'bs1', type: 'ics', name: 'Brightspace', url: 'https://x', enabled: true };

describe('feed links', () => {
  it('accepts webcal and https, rejects other schemes', () => {
    expect(normalizeFeedUrl('webcal://school.brightspace.com/d2l/le/calendar/feed/user/feed.ics?token=abc')).toBe('https://school.brightspace.com/d2l/le/calendar/feed/user/feed.ics?token=abc');
    expect(normalizeFeedUrl(' https://a.b/c.ics ')).toBe('https://a.b/c.ics');
    expect(() => normalizeFeedUrl('file:///etc/passwd')).toThrow();
    expect(() => normalizeFeedUrl('not a link')).toThrow();
  });
});

describe('heuristicPriority', () => {
  it('deadlines and exams are High, other things Medium', () => {
    expect(heuristicPriority('Lab Report 3 - Due').priority).toBe('High');
    expect(heuristicPriority('Midterm Exam').priority).toBe('High');
    expect(heuristicPriority('Office hours').priority).toBe('Medium');
  });
});

describe('planSync', () => {
  const feed = [
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT', 'UID:a1@d2l', 'SUMMARY:Essay 2 - Due', 'DTSTART:20261204T045900Z', 'DTEND:20261204T045900Z', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:a2@d2l', 'SUMMARY:Quiz 5', 'DTSTART:20261208T150000Z', 'DTEND:20261208T160000Z', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:old@d2l', 'SUMMARY:Ancient', 'DTSTART:20260901T150000Z', 'DTEND:20260901T160000Z', 'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const incoming = prepareIncoming(importIcs(feed, NY).events, SRC);

  it('adds new items with stable source ids, skipping long-past ones', () => {
    const plan = planSync([], incoming, 'bs1', new Set(), NOW);
    expect(plan.adds.map((e) => e.title)).toEqual(['Essay 2 - Due', 'Quiz 5']);
    expect(plan.adds[0].id).toBe('src-bs1-a1@d2l');
    expect(plan.adds[0]).toMatchObject({ source: 'sync', sourceId: 'bs1', priority: 'High' });
  });

  it('is idempotent: syncing the same feed twice changes nothing', () => {
    const first = planSync([], incoming, 'bs1', new Set(), NOW);
    const second = planSync(first.adds, incoming, 'bs1', new Set(), NOW);
    expect(second).toEqual({ adds: [], updates: [], removeIds: [] });
  });

  it('updates changed items but keeps the user-set priority', () => {
    const [essay] = planSync([], incoming, 'bs1', new Set(), NOW).adds;
    const mine = { ...essay, priority: 'Low' as const, priorityUserSet: true, priorityReason: 'Set by you' };
    const moved = incoming.map((e) => (e.id === essay.id ? { ...e, start: '2026-12-05T04:59:00.000Z', end: '2026-12-05T04:59:00.000Z' } : e));
    const plan = planSync([mine], moved, 'bs1', new Set(), NOW);
    expect(plan.updates).toHaveLength(1);
    expect(plan.updates[0]).toMatchObject({ start: '2026-12-05T04:59:00.000Z', priority: 'Low', priorityUserSet: true });
  });

  it('never overwrites an item the user edited', () => {
    const [essay] = planSync([], incoming, 'bs1', new Set(), NOW).adds;
    const edited = { ...essay, title: 'Essay 2 (start early!)', userEdited: true };
    const plan = planSync([edited], incoming, 'bs1', new Set(), NOW);
    expect(plan.updates).toHaveLength(0);
  });

  it('does not bring back items the user deleted', () => {
    const plan = planSync([], incoming, 'bs1', new Set(['src-bs1-a1@d2l']), NOW);
    expect(plan.adds.map((e) => e.title)).toEqual(['Quiz 5']);
  });

  it('removes future items that disappeared from the source, but not past or edited ones, or other sources', () => {
    const gone = ev({ id: 'src-bs1-gone', sourceId: 'bs1', source: 'sync', start: '2026-12-20T15:00:00.000Z', end: '2026-12-20T16:00:00.000Z' });
    const past = ev({ id: 'src-bs1-past', sourceId: 'bs1', source: 'sync', start: '2026-11-01T15:00:00.000Z', end: '2026-11-01T16:00:00.000Z' });
    const editedGone = { ...gone, id: 'src-bs1-edited', userEdited: true };
    const other = { ...gone, id: 'src-xx-1', sourceId: 'xx' };
    const mine = ev({ id: 'manual' });
    const plan = planSync([gone, past, editedGone, other, mine], incoming, 'bs1', new Set(), NOW);
    expect(plan.removeIds).toEqual(['src-bs1-gone']);
  });
});

describe('Notion pages', () => {
  const NSRC: CalendarSource = { id: 'n1', type: 'notion', name: 'School tasks', notionDatabaseId: 'db', enabled: true };
  const page = (props: NotionPage['properties'], extra: Partial<NotionPage> = {}): NotionPage => ({ id: 'abcd-1234', url: 'https://notion.so/abcd1234', properties: props, ...extra });
  const title = (t: string) => ({ type: 'title', title: [{ plain_text: t }] });

  it('picks the due-date property', () => {
    expect(pickDateProperty({ Created: { type: 'created_time' }, Date: { type: 'date' }, 'Due date': { type: 'date' } })).toBe('Due date');
    expect(pickDateProperty({ Name: { type: 'title' } })).toBeNull();
  });

  it('date-only -> all-day event; date range -> multi-day', () => {
    const e = notionPageToEvent(page({ Name: title('Problem set 4'), Due: { type: 'date', date: { start: '2026-12-02', end: null } } }), 'Due', NSRC, NY, NOW.toISOString());
    expect(e).toMatchObject({ title: 'Problem set 4', allDay: true, start: '2026-12-02', end: '2026-12-03', id: 'abcd1234' });
    expect(e!.notes).toContain('notion.so');
    const r = notionPageToEvent(page({ Name: title('Trip'), Due: { type: 'date', date: { start: '2026-12-20', end: '2026-12-22' } } }), 'Due', NSRC, NY, NOW.toISOString());
    expect(r).toMatchObject({ start: '2026-12-20', end: '2026-12-23' });
  });

  it('date-time with offset -> timed event (30 min when no end)', () => {
    const e = notionPageToEvent(page({ Name: title('Submit essay'), Due: { type: 'date', date: { start: '2026-12-04T23:59:00.000-05:00', end: null } } }), 'Due', NSRC, NY, NOW.toISOString());
    expect(e).toMatchObject({ allDay: false, start: '2026-12-05T04:59:00.000Z', end: '2026-12-05T05:29:00.000Z' });
  });

  it('skips done items and items without a date', () => {
    const done1 = page({ Name: title('A'), Due: { type: 'date', date: { start: '2026-12-02', end: null } }, Done: { type: 'checkbox', checkbox: true } });
    const done2 = page({ Name: title('B'), Due: { type: 'date', date: { start: '2026-12-02', end: null } }, Status: { type: 'status', status: { name: 'Complete' } } });
    const notDone = page({ Name: title('C'), Due: { type: 'date', date: { start: '2026-12-02', end: null } }, Status: { type: 'status', status: { name: 'In progress' } } });
    expect(isDone(done1)).toBe(true);
    expect(isDone(done2)).toBe(true);
    expect(isDone(notDone)).toBe(false);
    expect(notionPageToEvent(done1, 'Due', NSRC, NY, '')).toBeNull();
    expect(notionPageToEvent(page({ Name: title('D'), Due: { type: 'date', date: null } }), 'Due', NSRC, NY, '')).toBeNull();
  });
});

describe('chat tools and attachments', () => {
  it('tool schemas are plain JSON-schema objects', () => {
    for (const t of CHAT_TOOLS) {
      expect(t.input_schema.type).toBe('object');
      expect(JSON.stringify(t.input_schema)).not.toContain('$schema');
    }
  });

  it('validates proposals', () => {
    expect(ProposeChangesInput.safeParse({ summary: 'x', changes: [{ event_id: 'a', action: 'update', new_title: null, new_date: '2026-12-01', new_start_time: '10:00', new_end_time: null, new_priority: null, reason: 'r' }] }).success).toBe(true);
    expect(ProposeChangesInput.safeParse({ summary: 'x', changes: [{ event_id: 'a', action: 'move' }] }).success).toBe(false);
    expect(ProposeNewEventsInput.safeParse({ summary: 'x', events: [] }).success).toBe(false);
  });

  it('accepts images/PDFs within limits only', () => {
    expect(AttachmentsSchema.safeParse([{ name: 'a.png', mediaType: 'image/png', data: 'iVBORw0KGgo=' }]).success).toBe(true);
    expect(AttachmentsSchema.safeParse([{ name: 'a.exe', mediaType: 'application/x-msdownload', data: 'AA==' }]).success).toBe(false);
    expect(AttachmentsSchema.safeParse([{ name: 'big.png', mediaType: 'image/png', data: 'A'.repeat(8 * 1024 * 1024) }]).success).toBe(false);
  });
});

describe('classifying synced items', () => {
  it('due dates are deadlines, timed blocks are events', async () => {
    const { guessKind } = await import('../src/shared/sync');
    const ics = { type: 'ics' as const };
    expect(guessKind({ title: 'Essay 2 - Due', start: 'a', end: 'b', allDay: false }, ics)).toBe('deadline');
    expect(guessKind({ title: 'Midterm Exam', start: 'a', end: 'b', allDay: false }, ics)).toBe('event');
    expect(guessKind({ title: 'Team sync', start: '2026-12-01T15:00:00.000Z', end: '2026-12-01T16:00:00.000Z', allDay: false }, ics)).toBe('event');
    expect(guessKind({ title: 'Reading response', start: '2026-12-01T15:00:00.000Z', end: '2026-12-01T15:00:00.000Z', allDay: false }, ics)).toBe('deadline');
    expect(guessKind({ title: 'Anything', start: 'a', end: 'b', allDay: false }, { type: 'notion' })).toBe('deadline');
  });

  it('a re-sync keeps your classification, done state and course', () => {
    const feed = ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:x1', 'SUMMARY:Essay - Due', 'DTSTART:20261204T045900Z', 'DTEND:20261204T045900Z', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    const inc = prepareIncoming(importIcs(feed, NY).events, SRC);
    const [first] = planSync([], inc, 'bs1', new Set(), NOW).adds;
    expect(first.kind).toBe('deadline');
    const mine = { ...first, kind: 'event' as const, done: true, course: 'ENGL 101' };
    const moved = inc.map((e) => ({ ...e, start: '2026-12-05T04:59:00.000Z', end: '2026-12-05T04:59:00.000Z' }));
    const [u] = planSync([mine], moved, 'bs1', new Set(), NOW).updates;
    expect(u).toMatchObject({ kind: 'event', done: true, course: 'ENGL 101', start: '2026-12-05T04:59:00.000Z' });
  });
});
