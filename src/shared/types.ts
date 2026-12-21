import type { ResearchSource } from './research';

export const ITEM_KINDS = ['event', 'deadline'] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

/** Kind with a sensible default for items saved before kinds existed (synced items were due dates). */
export function kindOf(e: { kind?: ItemKind; source?: string }): ItemKind {
  return e.kind ?? (e.source === 'sync' ? 'deadline' : 'event');
}

export const PRIORITIES = ['High', 'Medium', 'Low'] as const;
export type Priority = (typeof PRIORITIES)[number];
export const DEFAULT_PRIORITY: Priority = 'Medium';

/** "check" = yellow "check this" badge; "assumed" = quiet grey note about a default we filled in. */
export interface Flag {
  field: string;
  message: string;
  level: 'check' | 'assumed';
}

/**
 * A stored calendar event.
 *
 * Time representation:
 *  - Timed events: `start`/`end` are UTC ISO instants ("2026-12-03T00:00:00.000Z"); `end` is exclusive.
 *  - All-day events: `start`/`end` are local dates ("2026-12-03"); `end` is exclusive (the day after the last day).
 *  - `timeZone` is the IANA zone the event was created in. Recurring events are expanded in this zone
 *    using wall-clock time, so "every Tuesday 10am" stays at 10am across daylight-saving changes.
 */
export interface CalEvent {
  id: string;
  title: string;
  allDay: boolean;
  start: string;
  end: string;
  timeZone: string;
  location: string;
  notes: string;
  /** RFC 5545 RRULE body without the "RRULE:" prefix. UNTIL is local wall-clock time without a "Z". */
  rrule: string | null;
  /** Skipped occurrences, as occurrence start keys (timed: UTC ISO instant; all-day: date). */
  exdates: string[];
  priority: Priority;
  priorityReason: string;
  /** True when the user picked the priority. AI never overwrites a user-set priority. */
  priorityUserSet: boolean;
  /** Ambiguity flags left over from AI parsing (shown as "check this" until the user edits the event). */
  flags: Flag[];
  /** 'event' = something you attend at a time; 'deadline' = something due by a time. Missing on old data: see kindOf(). */
  kind?: ItemKind;
  /** Deadlines only: marked as done. */
  done?: boolean;
  /** Repeating deadlines only: the occurrences marked done (same keys as exdates), so finishing one week doesn't finish them all. */
  doneDates?: string[];
  /** Which grade category this counts toward. Missing = worked out from the title; 'none' = doesn't count. */
  gradeCategoryId?: string;
  /** Optional course code/name, e.g. "BIOL 201". */
  course?: string;
  source: 'ai' | 'manual' | 'import' | 'sync';
  /** For events that come from a connected calendar (Brightspace/ICS link or Notion). */
  sourceId?: string;
  /** Set when you edit a synced event, so later syncs don't overwrite your change. */
  userEdited?: boolean;
  createdAt: string;
  updatedAt: string;
}

/** An event awaiting approval in the confirmation panel (not yet saved). */
export type DraftEvent = Omit<CalEvent, 'createdAt' | 'updatedAt'> & {
  /** The phrase from the input this event came from. */
  sourceText: string;
};

export interface Occurrence {
  /** `${eventId}::${startKey}` */
  key: string;
  eventId: string;
  start: string;
  end: string;
  allDay: boolean;
  /** This occurrence is finished (deadlines). */
  done: boolean;
  event: CalEvent;
}

export interface ReminderLeadTimes {
  /** Minutes before start. */
  High: number[];
  Medium: number[];
  Low: number[];
}

/** A connected calendar that is synced automatically. */
export interface CalendarSource {
  id: string;
  type: 'ics' | 'notion';
  name: string;
  /** ics: the calendar feed link (https:// or webcal://) */
  url?: string;
  /** notion: the database id */
  notionDatabaseId?: string;
  enabled: boolean;
  lastSync?: string;
  lastError?: string | null;
  lastCount?: number;
}

export interface Settings {
  hotkey: string;
  launchAtLogin: boolean;
  reminderLeadTimes: ReminderLeadTimes;
  /** Local time (HH:mm) that all-day events are anchored to for reminders. */
  allDayReminderTime: string;
  notificationsEnabled: boolean;
  windowBounds?: { x?: number; y?: number; width: number; height: number; maximized?: boolean };
  shownTrayHint?: boolean;
  sources: CalendarSource[];
  /** Trackers that Duet keeps up to date, read into the Research tab. */
  researchSources: ResearchSource[];
  /** Your own Google Cloud OAuth client ("TVs and Limited Input devices"), if not built into the app. */
  googleClientId?: string;
  googleClientSecret?: string;
}

export const DEFAULT_SETTINGS: Settings = {
  hotkey: 'CommandOrControl+Shift+Space',
  launchAtLogin: false,
  reminderLeadTimes: { High: [1440, 60], Medium: [60], Low: [] },
  allDayReminderTime: '09:00',
  notificationsEnabled: true,
  sources: [],
  researchSources: [],
};

/** What the renderer is allowed to know about settings (never the API key). */
export interface PublicSettings extends Settings {
  hasApiKey: boolean;
  /** Where the key comes from: encrypted store, or the ANTHROPIC_API_KEY environment variable. */
  apiKeySource: 'stored' | 'env' | null;
  encryptionAvailable: boolean;
  encryptionBackend: string;
  timeZone: string;
  rubricPath: string;
  model: string;
  hotkeyRegistered: boolean;
  platform: string;
  chatModel: string;
  hasNotionToken: boolean;
  /** Google sign-in for sync is available (built in, or entered in Settings). */
  googleConfigured: boolean;
  googleBuiltIn: boolean;
}

export type ParseResult =
  | { ok: true; drafts: DraftEvent[]; noEventsMessage: string | null }
  | { ok: false; error: string; kind: 'offline' | 'no-key' | 'auth' | 'rate-limit' | 'invalid-response' | 'api' | 'unknown' };

export interface EventsSnapshot {
  events: CalEvent[];
  undoLabel: string | null;
}

/** A file attached to the text box or a chat message (image or PDF), base64-encoded. */
export interface Attachment {
  name: string;
  mediaType: 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp' | 'application/pdf';
  /** base64, no data: prefix */
  data: string;
}

/** Something shared into the phone app from another app. */
export interface SharedContent {
  text: string;
  files: { name: string; type: string; data: string }[];
  error?: string;
}

/** Changes the planning assistant suggests; applied only when the user clicks Apply. */
export interface ChatProposal {
  id: string;
  summary: string;
  adds: DraftEvent[];
  updates: { before: CalEvent; after: CalEvent; reason: string }[];
  deletes: { event: CalEvent; reason: string }[];
}

export type ChatEvent =
  | { type: 'text'; delta: string }
  | { type: 'tool'; label: string }
  | { type: 'proposal'; proposal: ChatProposal }
  | { type: 'done' }
  | { type: 'error'; error: string };

export interface NotionDatabaseInfo {
  id: string;
  title: string;
  dateProperty: string | null;
}

// ---------- Grades ----------

export interface GradeCategory {
  id: string;
  name: string;
  /** Percent of the final grade, e.g. 20 for 20%. */
  weight: number;
  /** Drop this many lowest scores (by percentage). */
  dropLowest: number;
  /** How many items the syllabus says there will be (used for "what do I need" projections). */
  expectedCount: number | null;
  /** 'equal' = every item counts the same; 'points' = total points earned / total possible. */
  method: 'equal' | 'points';
}

export interface GradeItem {
  id: string;
  categoryId: string;
  name: string;
  /** null = not graded yet */
  score: number | null;
  outOf: number;
}

export interface Course {
  id: string;
  code: string;
  name: string;
  categories: GradeCategory[];
  items: GradeItem[];
  /** Letter scale, highest first, e.g. [{letter:'A+', min:90}, ...]. Empty = show percentages only. */
  scale: { letter: string; min: number }[];
  /** Your target final grade in percent (for "what do I need"). */
  target: number | null;
  /** Index into the course colour palette; missing = picked automatically. */
  color?: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface GradeEntryProposal {
  courseId: string | null;
  categoryId: string | null;
  /** Existing item to update, or null for a new item. */
  itemId: string | null;
  itemName: string;
  score: number;
  outOf: number;
  flags: string[];
  sourceText: string;
}

export interface SyllabusImport {
  course: Course;
  /** Dated assessments found in the syllabus, as deadline drafts. */
  deadlines: DraftEvent[];
  flags: string[];
  /** Existing course with the same code, if any (the import then updates its weights). */
  existingCourseId: string | null;
}

export type { SyncStatus } from '../core/syncEngine';
