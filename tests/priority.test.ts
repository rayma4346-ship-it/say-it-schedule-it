import { describe, expect, it } from 'vitest';
import { applyAiPriority, cyclePriority, detectExplicitPriority, priorityFromIcs, setUserPriority } from '../src/shared/priority';

describe('detectExplicitPriority', () => {
  it.each([
    ['high priority: call the bank Friday 3pm', 'High'],
    ['High-priority call the bank', 'High'],
    ['call mom (low priority)', 'Low'],
    ['priority: medium - team sync', 'Medium'],
    ['priority high - renew passport', 'High'],
    ['fix the sink p1', 'High'],
    ['[p3] reorganize bookshelf', 'Low'],
    ['top priority finish the report', 'High'],
    ["water plants, not a priority", 'Low'],
  ])('%s -> %s', (text, expected) => {
    expect(detectExplicitPriority(text)?.priority).toBe(expected);
  });

  it.each(['urgent: email the landlord', 'maybe go to the gym', 'prioritize sleep', "don't forget mom's birthday"])(
    'cue words alone are not explicit overrides (the AI weighs them): %s',
    (text) => {
      expect(detectExplicitPriority(text)).toBeNull();
    },
  );
});

describe('user-set lock', () => {
  const base = { priority: 'Medium' as const, priorityReason: 'Routine meeting', priorityUserSet: false };

  it('AI can update a priority that the user has not touched', () => {
    expect(applyAiPriority(base, { priority: 'High', priorityReason: 'Due tomorrow' })).toMatchObject({ priority: 'High', priorityReason: 'Due tomorrow' });
  });

  it('a manual change marks the event user-set', () => {
    const e = setUserPriority(base, 'Low');
    expect(e).toMatchObject({ priority: 'Low', priorityUserSet: true });
    expect(e.priorityReason).toMatch(/Set by you/);
  });

  it('AI never overwrites a user-set priority', () => {
    const e = setUserPriority(base, 'Low');
    const after = applyAiPriority(e, { priority: 'High', priorityReason: 'Exam!' });
    expect(after).toBe(e);
    expect(after.priority).toBe('Low');
  });

  it('cycling stays user-set', () => {
    let e = setUserPriority(base, cyclePriority(base.priority));
    e = setUserPriority(e, cyclePriority(e.priority));
    expect(e.priority).toBe('High');
    expect(e.priorityUserSet).toBe(true);
  });
});

describe('iCalendar PRIORITY mapping', () => {
  it('maps 1-4 High, 5 Medium, 6-9 Low, 0/undefined none', () => {
    expect(priorityFromIcs(1)).toBe('High');
    expect(priorityFromIcs(4)).toBe('High');
    expect(priorityFromIcs(5)).toBe('Medium');
    expect(priorityFromIcs(9)).toBe('Low');
    expect(priorityFromIcs(0)).toBeNull();
    expect(priorityFromIcs(undefined)).toBeNull();
  });
});
