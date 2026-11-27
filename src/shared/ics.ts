import { DateTime, Duration } from 'luxon';
import type { CalEvent, Priority } from './types';
import { PRIORITIES, kindOf } from './types';
import { PRIORITY_META, priorityFromIcs } from './priority';
import { parseRRuleParts } from './recurrence';
import { addDays, isValidZone } from './dates';

const UID_SUFFIX = '@say-it-schedule-it';

// ---------- export ----------

export function escapeText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Fold a content line at 75 octets (RFC 5545 §3.1), never splitting a UTF-8 character. */
export function foldLine(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out: string[] = [];
  let cur = '';
  let curBytes = 0;
  let limit = 75;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (curBytes + b > limit) {
      out.push(cur);
      cur = '';
      curBytes = 0;
      limit = 74; // continuation lines start with a space
    }
    cur += ch;
    curBytes += b;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const fmtUtc = (iso: string) => DateTime.fromISO(iso, { zone: 'utc' }).toFormat("yyyyLLdd'T'HHmmss'Z'");
const fmtDate = (d: string) => d.replace(/-/g, '');
const fmtLocal = (iso: string, tz: string) => DateTime.fromISO(iso, { zone: 'utc' }).setZone(tz).toFormat("yyyyLLdd'T'HHmmss");

export function priorityDescription(e: Pick<CalEvent, 'priority' | 'priorityReason' | 'priorityUserSet' | 'notes'>): string {
  const header = `Priority: ${e.priority}${e.priorityReason ? ` - ${e.priorityReason}` : ''}${e.priorityUserSet ? ' (user-set)' : ''}`;
  return e.notes ? `${header}\n\n${e.notes}` : header;
}

export function exportIcs(events: CalEvent[], now: Date = new Date()): string {
  const lines: string[] = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Say It Schedule It//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  const stamp = fmtUtc(now.toISOString());
  for (const e of events) {
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${e.id.includes('@') ? e.id : e.id + UID_SUFFIX}`);
    lines.push(`DTSTAMP:${stamp}`);
    if (e.allDay) {
      lines.push(`DTSTART;VALUE=DATE:${fmtDate(e.start)}`);
      lines.push(`DTEND;VALUE=DATE:${fmtDate(e.end)}`);
    } else if (e.rrule) {
      // Recurring timed events keep their zone so other calendars repeat them at the same wall-clock time.
      lines.push(`DTSTART;TZID=${e.timeZone}:${fmtLocal(e.start, e.timeZone)}`);
      lines.push(`DTEND;TZID=${e.timeZone}:${fmtLocal(e.end, e.timeZone)}`);
    } else {
      lines.push(`DTSTART:${fmtUtc(e.start)}`);
      lines.push(`DTEND:${fmtUtc(e.end)}`);
    }
    lines.push(`SUMMARY:${escapeText(e.title)}`);
    if (e.location) lines.push(`LOCATION:${escapeText(e.location)}`);
    lines.push(`DESCRIPTION:${escapeText(priorityDescription(e))}`);
    lines.push(`PRIORITY:${PRIORITY_META[e.priority].ics}`);
    if (e.rrule) {
      lines.push(`RRULE:${rruleForExport(e)}`);
      for (const x of e.exdates) {
        lines.push(e.allDay ? `EXDATE;VALUE=DATE:${fmtDate(x)}` : `EXDATE;TZID=${e.timeZone}:${fmtLocal(x, e.timeZone)}`);
      }
    }
    if (e.course) lines.push(`CATEGORIES:${escapeText(e.course)}`);
    lines.push(`X-SAYIT-KIND:${kindOf(e).toUpperCase()}`);
    if (e.done) lines.push('X-SAYIT-DONE:TRUE');
    if (e.course) lines.push(`X-SAYIT-COURSE:${escapeText(e.course)}`);
    lines.push(`X-SAYIT-PRIORITY:${e.priority}`);
    lines.push(`X-SAYIT-PRIORITY-USERSET:${e.priorityUserSet ? 'TRUE' : 'FALSE'}`);
    if (e.priorityReason) lines.push(`X-SAYIT-PRIORITY-REASON:${escapeText(e.priorityReason)}`);
    lines.push(`CREATED:${fmtUtc(e.createdAt)}`);
    lines.push(`LAST-MODIFIED:${fmtUtc(e.updatedAt)}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

/** Our stored UNTIL is local wall-clock; RFC 5545 wants UTC when DTSTART has a TZID. */
function rruleForExport(e: CalEvent): string {
  const p = parseRRuleParts(e.rrule!);
  if (p.UNTIL) {
    if (e.allDay) p.UNTIL = p.UNTIL.slice(0, 8);
    else if (!p.UNTIL.endsWith('Z')) {
      const local = DateTime.fromFormat(p.UNTIL.length === 8 ? p.UNTIL + 'T235959' : p.UNTIL, "yyyyLLdd'T'HHmmss", { zone: e.timeZone });
      p.UNTIL = local.toUTC().toFormat("yyyyLLdd'T'HHmmss'Z'");
    }
  }
  return Object.entries(p)
    .map(([k, v]) => `${k}=${v}`)
    .join(';');
}

// ---------- import ----------

export function unescapeText(s: string): string {
  return s.replace(/\\([\\;,nN])/g, (_, c: string) => (c === 'n' || c === 'N' ? '\n' : c));
}

interface Prop {
  name: string;
  params: Record<string, string>;
  value: string;
}

function parseLine(line: string): Prop | null {
  // name *(";" param) ":" value ; params may contain quoted strings with ':' or ';'
  let i = 0;
  let inQuote = false;
  let colon = -1;
  for (; i < line.length; i++) {
    const c = line[i];
    if (c === '"') inQuote = !inQuote;
    else if (c === ':' && !inQuote) {
      colon = i;
      break;
    }
  }
  if (colon < 0) return null;
  const head = line.slice(0, colon);
  const value = line.slice(colon + 1);
  const segs: string[] = [];
  let cur = '';
  inQuote = false;
  for (const c of head) {
    if (c === '"') inQuote = !inQuote;
    if (c === ';' && !inQuote) {
      segs.push(cur);
      cur = '';
    } else cur += c;
  }
  segs.push(cur);
  const params: Record<string, string> = {};
  for (const s of segs.slice(1)) {
    const eq = s.indexOf('=');
    if (eq > 0) params[s.slice(0, eq).toUpperCase()] = s.slice(eq + 1).replace(/^"|"$/g, '');
  }
  return { name: segs[0].toUpperCase(), params, value };
}

const WINDOWS_ZONES: Record<string, string> = {
  'Eastern Standard Time': 'America/New_York',
  'Central Standard Time': 'America/Chicago',
  'Mountain Standard Time': 'America/Denver',
  'US Mountain Standard Time': 'America/Phoenix',
  'Pacific Standard Time': 'America/Los_Angeles',
  'Alaskan Standard Time': 'America/Anchorage',
  'Hawaiian Standard Time': 'Pacific/Honolulu',
  'Atlantic Standard Time': 'America/Halifax',
  'GMT Standard Time': 'Europe/London',
  'Greenwich Standard Time': 'Atlantic/Reykjavik',
  'W. Europe Standard Time': 'Europe/Berlin',
  'Romance Standard Time': 'Europe/Paris',
  'Central Europe Standard Time': 'Europe/Budapest',
  'Central European Standard Time': 'Europe/Warsaw',
  'E. Europe Standard Time': 'Europe/Chisinau',
  'FLE Standard Time': 'Europe/Kiev',
  'India Standard Time': 'Asia/Kolkata',
  'China Standard Time': 'Asia/Shanghai',
  'Tokyo Standard Time': 'Asia/Tokyo',
  'Korea Standard Time': 'Asia/Seoul',
  'Singapore Standard Time': 'Asia/Singapore',
  'AUS Eastern Standard Time': 'Australia/Sydney',
  'New Zealand Standard Time': 'Pacific/Auckland',
  'E. South America Standard Time': 'America/Sao_Paulo',
  UTC: 'UTC',
};

export function resolveTzid(tzid: string | undefined, fallback: string): string {
  if (!tzid) return fallback;
  if (isValidZone(tzid)) return tzid;
  if (WINDOWS_ZONES[tzid]) return WINDOWS_ZONES[tzid];
  // e.g. "/mozilla.org/20050126_1/America/New_York"
  const m = /([A-Za-z_]+\/[A-Za-z_\-+]+(?:\/[A-Za-z_\-+]+)?)$/.exec(tzid);
  if (m && isValidZone(m[1])) return m[1];
  return fallback;
}

interface ParsedTime {
  allDay: boolean;
  /** all-day: date; timed: UTC ISO instant */
  value: string;
  /** wall-clock zone used to interpret it */
  zone: string;
}

function parseIcsTime(p: Prop, fallbackTz: string): ParsedTime | null {
  const v = p.value.trim();
  if (p.params.VALUE === 'DATE' || /^\d{8}$/.test(v)) {
    const d = DateTime.fromFormat(v.slice(0, 8), 'yyyyLLdd', { zone: 'utc' });
    return d.isValid ? { allDay: true, value: d.toISODate()!, zone: resolveTzid(p.params.TZID, fallbackTz) } : null;
  }
  const m = /^(\d{8}T\d{4}(\d{2})?)(Z)?$/.exec(v);
  if (!m) return null;
  const fmt = m[2] ? "yyyyLLdd'T'HHmmss" : "yyyyLLdd'T'HHmm";
  if (m[3]) {
    const d = DateTime.fromFormat(m[1], fmt, { zone: 'utc' });
    return d.isValid ? { allDay: false, value: d.toJSDate().toISOString(), zone: resolveTzid(p.params.TZID, fallbackTz) } : null;
  }
  const zone = resolveTzid(p.params.TZID, fallbackTz);
  const d = DateTime.fromFormat(m[1], fmt, { zone });
  return d.isValid ? { allDay: false, value: d.toUTC().toJSDate().toISOString(), zone } : null;
}

export interface ImportResult {
  events: CalEvent[];
  skipped: number;
  warnings: string[];
}

function sanitizeId(uid: string): string {
  const base = uid.endsWith(UID_SUFFIX) ? uid.slice(0, -UID_SUFFIX.length) : uid;
  const cleaned = base.replace(/[^A-Za-z0-9@._\-]/g, '_').slice(0, 100);
  return cleaned || globalThis.crypto.randomUUID();
}

/** Parse an .ics file into events. `tz` is used for floating times and unknown TZIDs. */
export function importIcs(text: string, tz: string, now: Date = new Date()): ImportResult {
  const raw = text.replace(/\r\n|\r/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  const events: CalEvent[] = [];
  const warnings: string[] = [];
  let skipped = 0;
  let depth: string[] = [];
  let props: Prop[] = [];
  const nowIso = now.toISOString();

  for (const line of raw) {
    if (!line.trim()) continue;
    const p = parseLine(line);
    if (!p) continue;
    if (p.name === 'BEGIN') {
      depth.push(p.value.toUpperCase());
      if (p.value.toUpperCase() === 'VEVENT') props = [];
      continue;
    }
    if (p.name === 'END') {
      const what = depth.pop();
      if (what === 'VEVENT') {
        const r = vevent(props, tz, nowIso);
        if (r.event) events.push(r.event);
        else skipped++;
        if (r.warning) warnings.push(r.warning);
      }
      continue;
    }
    if (depth[depth.length - 1] === 'VEVENT') props.push(p);
  }
  if (depth.length) depth = [];
  return { events, skipped, warnings };
}

function vevent(props: Prop[], tz: string, nowIso: string): { event: CalEvent | null; warning?: string } {
  const get = (n: string) => props.find((p) => p.name === n);
  const all = (n: string) => props.filter((p) => p.name === n);
  const summary = unescapeText(get('SUMMARY')?.value ?? '').trim() || 'Untitled';
  if (get('RECURRENCE-ID')) return { event: null, warning: `Skipped a modified single occurrence of "${summary}"` };
  if ((get('STATUS')?.value ?? '').toUpperCase() === 'CANCELLED') return { event: null };
  const dtstartP = get('DTSTART');
  const start = dtstartP ? parseIcsTime(dtstartP, tz) : null;
  if (!start) return { event: null, warning: `Skipped "${summary}" (no readable start date)` };

  let end: string;
  const dtendP = get('DTEND');
  const durP = get('DURATION');
  const parsedEnd = dtendP ? parseIcsTime(dtendP, start.zone) : null;
  if (parsedEnd && parsedEnd.allDay === start.allDay && parsedEnd.value > start.value) {
    end = parsedEnd.value;
  } else if (durP) {
    const dur = Duration.fromISO(durP.value.trim().replace(/^\+/, ''));
    if (start.allDay) end = addDays(start.value, Math.max(1, Math.round(dur.as('days'))));
    else end = new Date(new Date(start.value).getTime() + Math.max(0, dur.as('milliseconds'))).toISOString();
  } else {
    end = start.allDay ? addDays(start.value, 1) : start.value;
  }

  let rrule: string | null = null;
  const rr = get('RRULE');
  if (rr) {
    const parts = parseRRuleParts(rr.value);
    if (parts.UNTIL) {
      if (start.allDay) parts.UNTIL = parts.UNTIL.slice(0, 8);
      else if (parts.UNTIL.endsWith('Z')) {
        const u = DateTime.fromFormat(parts.UNTIL.slice(0, 15), "yyyyLLdd'T'HHmmss", { zone: 'utc' }).setZone(start.zone);
        parts.UNTIL = u.isValid ? u.toFormat("yyyyLLdd'T'HHmmss") : parts.UNTIL.slice(0, 15);
      } else if (parts.UNTIL.length === 8) parts.UNTIL += 'T235959';
    }
    rrule = Object.entries(parts)
      .map(([k, v]) => `${k}=${v}`)
      .join(';');
  }

  const exdates: string[] = [];
  for (const ex of all('EXDATE')) {
    for (const v of ex.value.split(',')) {
      const t = parseIcsTime({ ...ex, value: v }, start.zone);
      if (t) exdates.push(t.value);
    }
  }

  const xPriority = get('X-SAYIT-PRIORITY')?.value.trim();
  const xUserSet = get('X-SAYIT-PRIORITY-USERSET')?.value.trim().toUpperCase() === 'TRUE';
  const xReason = get('X-SAYIT-PRIORITY-REASON');
  const icsPriority = priorityFromIcs(get('PRIORITY') ? Number(get('PRIORITY')!.value) : null);
  let priority: Priority = 'Medium';
  let priorityReason = 'Imported (no priority in file)';
  let priorityUserSet = false;
  if (xPriority && (PRIORITIES as readonly string[]).includes(xPriority)) {
    priority = xPriority as Priority;
    priorityUserSet = xUserSet;
    priorityReason = xReason ? unescapeText(xReason.value) : 'Imported';
  } else if (icsPriority) {
    priority = icsPriority;
    priorityUserSet = true; // an explicit priority in the source file counts as a human choice
    priorityReason = `Imported (iCalendar PRIORITY ${get('PRIORITY')!.value.trim()})`;
  }

  let notes = unescapeText(get('DESCRIPTION')?.value ?? '');
  if (xPriority) notes = notes.replace(/^Priority: [^\n]*(\n\n)?/, '');

  const uid = get('UID')?.value.trim();
  const xKind = get('X-SAYIT-KIND')?.value.trim().toLowerCase();
  const xCourse = get('X-SAYIT-COURSE');
  const event: CalEvent = {
    id: uid ? sanitizeId(uid) : globalThis.crypto.randomUUID(),
    title: summary,
    allDay: start.allDay,
    start: start.value,
    end,
    timeZone: start.zone,
    location: unescapeText(get('LOCATION')?.value ?? '').trim(),
    notes: notes.trim(),
    rrule,
    exdates,
    priority,
    priorityReason,
    priorityUserSet,
    flags: [],
    ...(xKind === 'deadline' || xKind === 'event' ? { kind: xKind } : {}),
    ...(get('X-SAYIT-DONE')?.value.trim().toUpperCase() === 'TRUE' ? { done: true } : {}),
    ...(xCourse ? { course: unescapeText(xCourse.value).trim() } : {}),
    source: 'import',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  return { event };
}
