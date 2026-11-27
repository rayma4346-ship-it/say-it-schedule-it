import type { CalEvent, DraftEvent, Priority } from './types';

export const PRIORITY_META: Record<Priority, { rank: number; icon: string; short: string; ics: number }> = {
  High: { rank: 0, icon: '▲', short: 'H', ics: 1 },
  Medium: { rank: 1, icon: '◆', short: 'M', ics: 5 },
  Low: { rank: 2, icon: '▽', short: 'L', ics: 9 },
};

export function comparePriority(a: Priority, b: Priority): number {
  return PRIORITY_META[a].rank - PRIORITY_META[b].rank;
}

export function cyclePriority(p: Priority): Priority {
  return p === 'High' ? 'Medium' : p === 'Medium' ? 'Low' : 'High';
}

/** iCalendar PRIORITY (0-9) -> our enum. 1-4 High, 5 Medium, 6-9 Low, 0/missing -> null (undefined). */
export function priorityFromIcs(n: number | null | undefined): Priority | null {
  if (n === null || n === undefined || !Number.isFinite(n) || n <= 0 || n > 9) return null;
  if (n <= 4) return 'High';
  if (n === 5) return 'Medium';
  return 'Low';
}

const LEVEL_WORDS: Record<string, Priority> = {
  high: 'High', top: 'High', highest: 'High', urgent: 'High', critical: 'High', p1: 'High', p0: 'High',
  medium: 'Medium', normal: 'Medium', mid: 'Medium', moderate: 'Medium', p2: 'Medium',
  low: 'Low', lowest: 'Low', p3: 'Low', p4: 'Low',
};

/**
 * Detect an explicit priority instruction in the user's text, e.g.
 * "high priority: call the bank", "low-priority errand", "priority: medium", "(p1)".
 * Mere cue words like "urgent" or "maybe" are NOT explicit overrides; the AI weighs those.
 */
export function detectExplicitPriority(text: string): { priority: Priority; phrase: string } | null {
  const t = text.toLowerCase();
  const neg = /\bnot (?:a |an )?(?:high |top |urgent )?priority\b|\bno rush\b|\blow on the list\b/.exec(t);
  if (neg) return { priority: 'Low', phrase: neg[0] };
  const patterns = [
    /\b(high|top|highest|medium|normal|mid|moderate|low|lowest)[\s-]*(?:priority|prio|pri)\b/,
    /\b(?:priority|prio|pri)\s*(?:is|=|:|-)?\s*(high|top|highest|urgent|critical|medium|normal|mid|moderate|low|lowest|p[0-4])\b/,
    /(?:^|[\s(\[])(p[0-4])(?=$|[\s)\]:,.])/,
  ];
  for (const re of patterns) {
    const m = re.exec(t);
    if (m) {
      const p = LEVEL_WORDS[m[1]];
      if (p) return { priority: p, phrase: m[0].trim().replace(/^[(\[]/, '') };
    }
  }
  return null;
}

/** Explicit wording in the source text beats the AI's judgment. */
export function applyExplicitOverride<T extends DraftEvent>(draft: T, sourceText: string): T {
  const explicit = detectExplicitPriority(sourceText);
  if (!explicit) return draft;
  return {
    ...draft,
    priority: explicit.priority,
    priorityReason: `You said "${explicit.phrase}"`,
    flags: draft.flags.filter((f) => f.field !== 'priority'),
  };
}

/** Apply an AI-suggested priority, unless the user has set the priority themselves. */
export function applyAiPriority<T extends Pick<CalEvent, 'priority' | 'priorityReason' | 'priorityUserSet'>>(
  event: T,
  suggestion: { priority: Priority; priorityReason: string },
): T {
  if (event.priorityUserSet) return event;
  return { ...event, priority: suggestion.priority, priorityReason: suggestion.priorityReason };
}

/** A manual priority change: marks it "user-set" so AI never overwrites it. */
export function setUserPriority<T extends Pick<CalEvent, 'priority' | 'priorityReason' | 'priorityUserSet'>>(
  event: T,
  priority: Priority,
): T {
  return { ...event, priority, priorityUserSet: true, priorityReason: event.priorityUserSet ? event.priorityReason : `Set by you${event.priority !== priority ? ` (AI suggested ${event.priority})` : ''}` };
}
