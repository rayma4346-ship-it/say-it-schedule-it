import { describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { ResearchStore } from '../src/core/researchStore';
import { mapColumns, mergeTracker, outreachDue, parseCsv, parseLooseDate, personKey, readNotionTracker, readTracker, sheetCsvUrl, stageOf, type Outreach } from '../src/shared/research';
import { emptyDoc, mergeDocs } from '../src/shared/syncDoc';

const today = DateTime.fromISO('2026-12-21');
const store = () => new ResearchStore(null, () => undefined);
const by = (s: ResearchStore, name: string) => s.list().find((o) => o.name.includes(name))!;

// Same columns as the two trackers already in use.
const FIRST = `Researcher,Institution,Research Area,Date First Emailed,Date Followed Up,Status,Next Action,Next Action Date,Notes
Dr. Ada Example,Test Health / Lab,Microbiome,,,Responded positively - awaiting next step,"Wait ~3 weeks, then decide",,"Said ""maybe"" in spring"
Dr. B. Sample,Test Institute,ML in care,2026-12-01,,Emailed,Follow up if no response in 2 weeks,,Warm intro`;
const SECOND = `Researcher,Institution,Research Area,Date Emailed,Status,Next Action,Notes,Email
Dr. Cy Tester,Imaging Lab,Ultrasound,,Drafted - not yet sent,Send email,,cy@example.org
Dr. Di Placeholder,Imaging Lab,Surgery,,Not yet emailed,Find email,,(find via example.org/anesthesia directory)`;

describe('reading trackers', () => {
  it('reads both existing column layouts', () => {
    const a = readTracker(parseCsv(FIRST), today);
    expect(a).toHaveLength(2);
    expect(a[0]).toMatchObject({ name: 'Dr. Ada Example', stage: 'replied', nextAction: 'Wait ~3 weeks, then decide', notes: 'Said "maybe" in spring' });
    expect(a[1]).toMatchObject({ stage: 'sent', sentOn: '2026-12-01', area: 'ML in care' });
    const b = readTracker(parseCsv(SECOND), today);
    expect(b[0]).toMatchObject({ stage: 'drafted', email: 'cy@example.org' });
    expect(b[1].stage).toBe('todo');
    expect(b[1].email).toBeUndefined();
  });

  it('understands the columns the Duet instructions ask for', () => {
    expect(mapColumns('Researcher | Institution | Research Area | Email | Status | Date First Emailed | Date Followed Up | Next Action | Next Action Date | Subject | Draft | Notes'.split(' | '))).toEqual([
      'name', 'institution', 'area', 'email', 'status', 'sentOn', 'followedUpOn', 'nextAction', 'nextOn', 'subject', 'draft', 'notes',
    ]);
  });

  it('finds headings under a title row, and says so when there are none', () => {
    expect(readTracker(parseCsv(`My list,,\n${SECOND}`), today)).toHaveLength(2);
    expect(() => readTracker(parseCsv('a,b\n1,2'))).toThrow(/heading row/);
  });

  it('reads statuses and dates written by people', () => {
    expect(stageOf('Sent, awaiting reply')).toBe('sent');
    expect(stageOf('No response')).toBe('sent');
    expect(stageOf('Followed up')).toBe('sent');
    expect(stageOf('Declined')).toBe('closed');
    expect(stageOf('')).toBeUndefined();
    expect(parseLooseDate('Dec 3', today)).toBe('2026-12-03');
    expect(parseLooseDate('12/3/2026', today)).toBe('2026-12-03');
    expect(parseLooseDate('Dec. 3rd-ish', today)).toBeNull();
    expect(parseLooseDate('Jan 5', today)).toBe('2027-01-05');
  });

  it('reads a Notion database', () => {
    const [p] = readNotionTracker([
      { id: 'x', properties: { Name: { type: 'title', title: [{ plain_text: 'Dr. N' }] }, Status: { type: 'status', status: { name: 'Sent' } }, 'Date sent': { type: 'date', date: { start: '2026-12-02', end: null } } } },
    ], today);
    expect(p).toMatchObject({ name: 'Dr. N', stage: 'sent', sentOn: '2026-12-02' });
  });

  it('turns sheet links into CSV links and refuses other sites', () => {
    expect(sheetCsvUrl('https://docs.google.com/spreadsheets/d/abc_1-2/edit?usp=drivesdk#gid=42')).toBe('https://docs.google.com/spreadsheets/d/abc_1-2/export?format=csv&gid=42');
    expect(() => sheetCsvUrl('https://evil.example/spreadsheets/d/abc')).toThrow();
    expect(() => sheetCsvUrl('http://docs.google.com/spreadsheets/d/abc')).toThrow();
  });
});

describe('keeping the list in step', () => {
  it('keeps your edits until the tracker row changes, and never steps back a stage', () => {
    const s = store();
    s.applyTracker(readTracker(parseCsv(SECOND), today), 'src');
    s.savePerson({ ...by(s, 'Cy'), stage: 'sent', sentOn: '2026-12-20', notes: 'mine' });
    expect(s.applyTracker(readTracker(parseCsv(SECOND), today), 'src')).toEqual({ added: 0, updated: 0, removed: 0 });
    expect(by(s, 'Cy').notes).toBe('mine');
    s.applyTracker(readTracker(parseCsv(SECOND.replace('Ultrasound', '3D ultrasound')), today), 'src');
    expect(by(s, 'Cy')).toMatchObject({ area: '3D ultrasound', stage: 'sent', sentOn: '2026-12-20', notes: 'mine' });
  });

  it('matches the same person across trackers and messages', () => {
    expect(personKey('Dr. Cy Tester, PhD')).toBe(personKey('cy tester'));
    const s = store();
    s.applyTracker(readTracker(parseCsv(SECOND), today), 'src');
    expect(s.addInfo([{ name: 'Cy Tester', stage: 'sent' }])).toEqual({ added: 0, updated: 1 });
    expect(s.list()).toHaveLength(2);
    s.undo();
    expect(by(s, 'Cy').stage).toBe('drafted');
  });

  it('removes rows deleted from the tracker, but not after an empty read or your edit', () => {
    const s = store();
    const rows = readTracker(parseCsv(SECOND), today);
    s.applyTracker(rows, 'src');
    s.applyTracker([], 'src');
    expect(s.list()).toHaveLength(2);
    s.applyTracker(rows.slice(0, 1), 'src');
    expect(s.list()).toHaveLength(1);
    s.savePerson({ ...by(s, 'Cy'), notes: 'x' });
    s.applyTracker(rows.slice(1), 'src');
    expect(s.list().map((o) => o.name)).toContain('Dr. Cy Tester');
  });

  it('a deleted person stays deleted while the tracker still lists them', () => {
    const s = store();
    const rows = readTracker(parseCsv(SECOND), today);
    s.applyTracker(rows, 'src');
    s.deletePerson(by(s, 'Cy').id);
    s.applyTracker([{ ...rows[0], notes: 'changed' }, rows[1]], 'src');
    expect(by(s, 'Cy').hidden).toBe(true);
  });

  it('unlinking a tracker keeps the people', () => {
    const s = store();
    s.applyTracker(readTracker(parseCsv(SECOND), today), 'src');
    s.forgetSource('src');
    expect(s.list()).toHaveLength(2);
    expect(s.list()[0].seen).toBeUndefined();
  });

  it('suggests one follow-up after two weeks', () => {
    const base = { ...readTracker(parseCsv(FIRST), today)[1] } as Outreach;
    const o = (x: Partial<Outreach>): Outreach => ({ ...base, nextOn: null, nextAction: '', followedUpOn: null, ...x });
    expect(outreachDue(o({ stage: 'sent', sentOn: '2026-12-01' }), '2026-12-21')).toEqual({ label: 'Follow up', on: '2026-12-15' });
    expect(outreachDue(o({ stage: 'sent', sentOn: '2026-12-10' }), '2026-12-21')).toBeNull();
    expect(outreachDue(o({ stage: 'sent', sentOn: '2026-12-01', followedUpOn: '2026-12-16' }), '2026-12-21')).toBeNull();
    expect(outreachDue(o({ stage: 'replied', nextOn: '2026-12-21', nextAction: 'Call' }), '2026-12-21')?.label).toBe('Call');
    expect(outreachDue(o({ stage: 'closed', nextOn: '2026-12-01' }), '2026-12-21')).toBeNull();
  });

  it('syncs between devices, including with a copy from an older version', () => {
    const plan = mergeTracker([], readTracker(parseCsv(SECOND), today), 'src', '2026-12-21T00:00:00.000Z');
    const a = { ...emptyDoc(), outreach: Object.fromEntries(plan.upserts.map((o) => [o.id, o])) };
    expect(Object.keys(mergeDocs(a, emptyDoc()).outreach)).toHaveLength(2);
    const gone = { ...emptyDoc(), outreachTombstones: { [plan.upserts[0].id]: '2026-12-22T00:00:00.000Z' } };
    expect(Object.keys(mergeDocs(a, gone, new Date('2026-12-23')).outreach)).toHaveLength(1);
  });
});
