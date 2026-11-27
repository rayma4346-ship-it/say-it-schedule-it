import { DateTime } from 'luxon';

/** Local calendar date "YYYY-MM-DD" of `now` in `tz`. */
export function localDate(now: Date, tz: string): string {
  return DateTime.fromJSDate(now, { zone: tz }).toISODate()!;
}

export function isValidZone(tz: string): boolean {
  return DateTime.local().setZone(tz).isValid;
}

export function isValidDate(date: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && DateTime.fromISO(date).isValid;
}

/** Parse "HH:mm" (also accepts "24:00"). Returns minutes since midnight, or null. */
export function parseTime(time: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (min > 59 || h > 24 || (h === 24 && min !== 0)) return null;
  return h * 60 + min;
}

export function addDays(date: string, days: number): string {
  return DateTime.fromISO(date, { zone: 'utc' }).plus({ days }).toISODate()!;
}

/** Whole days from date a to date b. */
export function daysBetween(a: string, b: string): number {
  return Math.round(DateTime.fromISO(b, { zone: 'utc' }).diff(DateTime.fromISO(a, { zone: 'utc' }), 'days').days);
}

/**
 * Convert a local wall-clock date + time in `tz` into a UTC ISO instant.
 * "24:00" means midnight at the end of `date`.
 * Times inside a spring-forward DST gap are moved forward (02:30 -> 03:30), the usual calendar behaviour.
 * Ambiguous fall-back times resolve to the first (daylight) occurrence.
 */
export function wallToInstant(date: string, time: string, tz: string): string {
  const mins = parseTime(time);
  if (mins === null) throw new Error(`Invalid time "${time}"`);
  const day = DateTime.fromISO(date, { zone: tz }).startOf('day');
  if (!day.isValid) throw new Error(`Invalid date "${date}"`);
  const dt =
    mins === 24 * 60
      ? day.plus({ days: 1 })
      : DateTime.fromObject(
          { year: day.year, month: day.month, day: day.day, hour: Math.floor(mins / 60), minute: mins % 60 },
          { zone: tz },
        );
  return dt.toUTC().toISO()!;
}

/** Inverse of wallToInstant: UTC instant -> { date, time } in tz. */
export function instantToWall(iso: string, tz: string): { date: string; time: string } {
  const dt = DateTime.fromISO(iso, { zone: 'utc' }).setZone(tz);
  return { date: dt.toISODate()!, time: dt.toFormat('HH:mm') };
}

const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const WEEKDAY_ALIASES: Record<string, number> = {};
WEEKDAYS.forEach((d, i) => {
  WEEKDAY_ALIASES[d] = i + 1;
  WEEKDAY_ALIASES[d.slice(0, 3)] = i + 1;
});
Object.assign(WEEKDAY_ALIASES, { tues: 2, weds: 3, thur: 4, thurs: 4 });

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MONTH_ALIASES: Record<string, number> = {};
MONTHS.forEach((m, i) => {
  MONTH_ALIASES[m] = i + 1;
  MONTH_ALIASES[m.slice(0, 3)] = i + 1;
});
MONTH_ALIASES['sept'] = 9;

const NUMBER_WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, couple: 2,
};

export interface ResolvedDate {
  date: string;
  /** Set when a reasonable reader could pick a different date. */
  ambiguity?: string;
}

/**
 * Deterministically resolve a relative date phrase against `now` in `tz`.
 * Weeks start on Monday. Conventions:
 *  - "today", "tonight", "this morning/afternoon/evening" -> today
 *  - "tomorrow", "day after tomorrow"
 *  - "in N days/weeks/months", "N days from now"
 *  - "Friday" / "on Friday" -> the next Friday after today (if today is Friday: a week from today, flagged)
 *  - "this Friday" -> the next Friday, today included
 *  - "next Friday" -> the Friday of next week. Flagged when it differs from the coming Friday
 *    (e.g. said on a Wednesday, "next Friday" could mean in 2 days or 9 days).
 *    "next Monday" said on a Monday -> 7 days later (unambiguous).
 *  - "Dec 10", "December 10th", "10 December" -> this year, or next year if already past
 * Returns null for phrases it does not understand (the AI's date is then used as-is).
 */
export function resolveRelativeDate(phrase: string, now: Date, tz: string): ResolvedDate | null {
  const p = phrase
    .toLowerCase()
    .replace(/[.,!?]/g, ' ')
    .replace(/\b(on|at|by|the|of|due|before)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const today = DateTime.fromJSDate(now, { zone: tz }).startOf('day');
  const iso = (d: DateTime) => d.toISODate()!;

  if (/^(today|tonight|this (morning|afternoon|evening)|later today|end of (the )?day|eod)$/.test(p)) {
    return { date: iso(today) };
  }
  if (/^(tomorrow|tmrw|tmr|tomorrow (morning|afternoon|evening|night))$/.test(p)) return { date: iso(today.plus({ days: 1 })) };
  if (/^(the )?day after tomorrow$/.test(p)) return { date: iso(today.plus({ days: 2 })) };

  let m = /^in (\d+|[a-z]+) (day|days|week|weeks|month|months)$/.exec(p) ?? /^(\d+|[a-z]+) (day|days|week|weeks|month|months) from (now|today)$/.exec(p);
  if (m) {
    const n = /^\d+$/.test(m[1]) ? Number(m[1]) : NUMBER_WORDS[m[1]];
    if (n === undefined) return null;
    const unit = m[2].startsWith('day') ? 'days' : m[2].startsWith('week') ? 'weeks' : 'months';
    return { date: iso(today.plus({ [unit]: n })) };
  }

  m = /^(this|next|coming|this coming)? ?([a-z]+)$/.exec(p);
  if (m && WEEKDAY_ALIASES[m[2]] !== undefined) {
    const target = WEEKDAY_ALIASES[m[2]];
    const mod = m[1] ?? '';
    const todayWd = today.weekday;
    const daysUntilNext = ((target - todayWd + 7) % 7) || 7; // strictly after today
    const coming = today.plus({ days: daysUntilNext });
    if (mod === 'this') {
      return { date: iso(target === todayWd ? today : coming) };
    }
    if (mod === 'next') {
      const nextWeekStart = today.startOf('week').plus({ weeks: 1 });
      const nextWeekDay = nextWeekStart.plus({ days: target - 1 });
      if (!nextWeekDay.equals(coming)) {
        return {
          date: iso(nextWeekDay),
          ambiguity: `"${phrase}" read as ${nextWeekDay.toFormat('ccc LLL d')} (next week); could mean ${coming.toFormat('ccc LLL d')}`,
        };
      }
      return { date: iso(nextWeekDay) };
    }
    // bare weekday or "coming"
    if (target === todayWd && mod === '') {
      return { date: iso(coming), ambiguity: `"${phrase}" read as a week from today; could mean today` };
    }
    return { date: iso(coming) };
  }

  m = /^([a-z]+) (\d{1,2})(st|nd|rd|th)?( \d{4})?$/.exec(p) ?? null;
  let month: number | undefined;
  let day: number | undefined;
  let year: number | undefined;
  if (m && MONTH_ALIASES[m[1]] !== undefined) {
    month = MONTH_ALIASES[m[1]];
    day = Number(m[2]);
    year = m[4] ? Number(m[4]) : undefined;
  } else {
    m = /^(\d{1,2})(st|nd|rd|th)? ([a-z]+)( \d{4})?$/.exec(p);
    if (m && MONTH_ALIASES[m[3]] !== undefined) {
      month = MONTH_ALIASES[m[3]];
      day = Number(m[1]);
      year = m[4] ? Number(m[4]) : undefined;
    }
  }
  if (month !== undefined && day !== undefined) {
    let d = DateTime.fromObject({ year: year ?? today.year, month, day }, { zone: tz });
    if (!d.isValid) return null;
    if (year === undefined && d < today) d = d.plus({ years: 1 });
    return { date: iso(d) };
  }
  return null;
}

/** Context block passed to the model with every request so it can resolve relative dates. */
export function buildDateContext(now: Date, tz: string): string {
  const dt = DateTime.fromJSDate(now, { zone: tz });
  const today = dt.startOf('day');
  const lines: string[] = [];
  lines.push(`Current local date/time: ${dt.toFormat("cccc yyyy-LL-dd HH:mm")} (time zone ${tz}, UTC${dt.toFormat('ZZ')})`);
  lines.push('Weeks start on Monday. Calendar for the next 21 days:');
  for (let i = 0; i < 21; i++) {
    const d = today.plus({ days: i });
    const label = i === 0 ? ' (today)' : i === 1 ? ' (tomorrow)' : '';
    const weekTag = d.startOf('week').equals(today.startOf('week')) ? 'this week' : d.startOf('week').equals(today.startOf('week').plus({ weeks: 1 })) ? 'next week' : 'week after next';
    lines.push(`  ${d.toFormat('ccc yyyy-LL-dd')}${label} [${weekTag}]`);
  }
  return lines.join('\n');
}
