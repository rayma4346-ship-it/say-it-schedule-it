import { z } from 'zod';
import { PRIORITIES } from './types';

/**
 * The exact JSON shape the model must return (enforced by structured outputs and re-validated here).
 * Dates/times are local wall-clock values in the user's time zone; code converts them to instants.
 */
export const AiFlagSchema = z.object({
  field: z.string().describe('Which field is uncertain: date, time, end, location, recurrence, priority, title'),
  message: z.string().describe('Short, specific note for the user, e.g. "No time given - guessed 9:00 AM"'),
});

export const AiRecurrenceSchema = z.object({
  freq: z.enum(['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY']),
  interval: z.number().describe('Repeat every N periods; 1 if not stated'),
  byDay: z.array(z.enum(['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'])).describe('Weekdays for WEEKLY rules; empty otherwise'),
  until: z.string().nullable().describe('Last date (inclusive) as YYYY-MM-DD, or null'),
  count: z.number().nullable().describe('Number of occurrences, or null'),
});

export const AiEventSchema = z.object({
  title: z.string().describe('Short title, e.g. "Biochem midterm" or "Email Dr. Smith"'),
  kind: z
    .enum(['event', 'deadline'])
    .describe('deadline = something due or to be done by a time (assignments, submissions, applications, payments, to-dos, "remind me to..."); event = something you attend or that happens at a time (classes, exams, meetings, appointments, social plans)'),
  course: z.string().nullable().describe('Course code or name if the item clearly belongs to a course (e.g. "BIOL 201"), else null'),
  sourceText: z.string().describe('The exact fragment of the input this item came from'),
  dateText: z.string().nullable().describe('The date phrase exactly as written in the input (e.g. "next Thursday", "tomorrow"), or null if none'),
  date: z.string().describe('Start date, YYYY-MM-DD, local'),
  startTime: z.string().nullable().describe('Start time HH:mm (24h), local; null only for all-day items'),
  endDate: z.string().nullable().describe('End date YYYY-MM-DD if different from start date (multi-day all-day items, or timed items ending after midnight); otherwise null'),
  endTime: z.string().nullable().describe('End time HH:mm (24h) if stated or clearly implied; otherwise null'),
  durationMinutes: z.number().nullable().describe('Duration in minutes if stated (e.g. "for 2 hours"); otherwise null'),
  allDay: z.boolean(),
  location: z.string().nullable(),
  notes: z.string().nullable().describe('Extra details from the input only; never invented'),
  recurrence: AiRecurrenceSchema.nullable(),
  priority: z.enum(PRIORITIES),
  priorityReason: z.string().describe('One line explaining the priority'),
  priorityExplicit: z.boolean().describe('True only if the user explicitly stated the priority level'),
  flags: z.array(AiFlagSchema).describe('Anything guessed or ambiguous; empty if everything was stated clearly'),
});

export const AiResponseSchema = z.object({
  events: z.array(AiEventSchema),
  noEventsReason: z
    .string()
    .nullable()
    .describe('If the input contains no events or tasks, a short explanation; otherwise null'),
});

export type AiEvent = z.infer<typeof AiEventSchema>;
export type AiResponse = z.infer<typeof AiResponseSchema>;

/** Response shape for re-assessing priorities of existing events. */
export const AiReassessSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      priority: z.enum(PRIORITIES),
      priorityReason: z.string(),
    }),
  ),
});
export type AiReassess = z.infer<typeof AiReassessSchema>;

/** Validation for events coming from the renderer over IPC (defense in depth). */
const isoInstantOrDate = z.string().refine((s) => /^\d{4}-\d{2}-\d{2}(T.+)?$/.test(s), 'Expected an ISO date or date-time');
export const FlagSchema = z.object({ field: z.string(), message: z.string(), level: z.enum(['check', 'assumed']) });
export const CalEventSchema = z.object({
  id: z.string().min(1).max(100),
  title: z.string().max(500),
  allDay: z.boolean(),
  start: isoInstantOrDate,
  end: isoInstantOrDate,
  timeZone: z.string().max(100),
  location: z.string().max(1000),
  notes: z.string().max(20000),
  rrule: z.string().max(1000).nullable(),
  exdates: z.array(z.string()).max(5000),
  priority: z.enum(PRIORITIES),
  priorityReason: z.string().max(1000),
  priorityUserSet: z.boolean(),
  flags: z.array(FlagSchema),
  kind: z.enum(['event', 'deadline']).optional(),
  done: z.boolean().optional(),
  doneDates: z.array(z.string().max(60)).max(5000).optional(),
  gradeCategoryId: z.string().max(100).optional(),
  course: z.string().max(100).optional(),
  source: z.enum(['ai', 'manual', 'import', 'sync']),
  sourceId: z.string().max(100).optional(),
  userEdited: z.boolean().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export const DraftEventSchema = CalEventSchema.omit({ createdAt: true, updatedAt: true }).extend({
  sourceText: z.string().max(5000),
});

/** Attachments sent from the renderer. Limits follow the Claude API (5 MB per image, 32 MB per request). */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_PDF_BYTES = 20 * 1024 * 1024;
export const AttachmentSchema = z
  .object({
    name: z.string().max(300),
    mediaType: z.enum(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf']),
    data: z.string().regex(/^[A-Za-z0-9+/=]+$/, 'base64 expected'),
  })
  .refine((a) => (a.data.length * 3) / 4 <= (a.mediaType === 'application/pdf' ? MAX_PDF_BYTES : MAX_IMAGE_BYTES), 'File is too large');
export const AttachmentsSchema = z.array(AttachmentSchema).max(5);

// ---------- Grades ----------

/** What the model returns when reading a syllabus. */
export const AiSyllabusSchema = z.object({
  courseCode: z.string().describe('Course code, e.g. "BIOL 201". Empty string if not shown'),
  courseName: z.string().describe('Course title, e.g. "Cell Biology". Empty string if not shown'),
  categories: z
    .array(
      z.object({
        name: z.string().describe('Grade component, e.g. "Quizzes", "Midterm", "Final exam", "Labs"'),
        weight: z.number().describe('Percent of the final grade (e.g. 20 for 20%)'),
        dropLowest: z.number().describe('Number of lowest scores dropped, 0 if none'),
        expectedCount: z.number().nullable().describe('How many items of this kind there will be, if stated (e.g. 10 quizzes), else null'),
        method: z.enum(['equal', 'points']).describe('"equal" if each item counts equally (the usual case); "points" if the syllabus says grades are by total points'),
      }),
    )
    .describe('Every weighted component of the final grade'),
  scale: z.array(z.object({ letter: z.string(), min: z.number() })).describe('Letter-grade cut-offs if the syllabus lists them (highest first), else empty'),
  assessments: z.array(AiEventSchema).describe('Every assessment or due date with a specific date in the syllabus (as deadlines; exams as events). Empty if none have dates'),
  flags: z.array(z.string()).describe('Anything unclear: weights that do not add up to 100, alternatives ("the higher of..."), missing dates, etc.'),
});
export type AiSyllabus = z.infer<typeof AiSyllabusSchema>;

/** What the model returns when reading grades you typed or pasted. */
export const AiGradeEntriesSchema = z.object({
  entries: z.array(
    z.object({
      courseId: z.string().nullable().describe('id of the matching course from the list provided, or null if none matches'),
      categoryId: z.string().nullable().describe('id of the matching grade category in that course, or null if unclear'),
      itemId: z.string().nullable().describe('id of an existing item this score is for (e.g. "Quiz 3" already listed), else null for a new item'),
      itemName: z.string().describe('Name of the graded item, e.g. "Quiz 3", "Midterm"'),
      score: z.number().describe('Points earned. For a percentage like 88%, use score 88 and outOf 100'),
      outOf: z.number().describe('Points possible'),
      flags: z.array(z.string()).describe('Anything guessed (which course, which category, out-of value)'),
      sourceText: z.string().describe('The words this came from'),
    }),
  ),
  noGradesReason: z.string().nullable().describe('If no grades were found, a short explanation; otherwise null'),
});
export type AiGradeEntries = z.infer<typeof AiGradeEntriesSchema>;

export const GradeCategorySchema = z.object({
  id: z.string().min(1).max(100),
  name: z.string().max(200),
  weight: z.number().min(0).max(1000),
  dropLowest: z.number().int().min(0).max(100),
  expectedCount: z.number().int().min(0).max(1000).nullable(),
  method: z.enum(['equal', 'points']),
});
export const GradeItemSchema = z.object({
  id: z.string().min(1).max(100),
  categoryId: z.string().max(100),
  name: z.string().max(300),
  score: z.number().min(0).max(100000).nullable(),
  outOf: z.number().positive().max(100000),
});
export const CourseSchema = z.object({
  id: z.string().min(1).max(100),
  code: z.string().max(100),
  name: z.string().max(300),
  categories: z.array(GradeCategorySchema).max(100),
  items: z.array(GradeItemSchema).max(2000),
  scale: z.array(z.object({ letter: z.string().max(10), min: z.number() })).max(30),
  target: z.number().min(0).max(200).nullable(),
  color: z.number().int().min(0).max(50).optional(),
  notes: z.string().max(5000),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export const GradeEntrySchema = z.object({
  courseId: z.string().max(100),
  categoryId: z.string().max(100),
  itemId: z.string().max(100).nullable(),
  itemName: z.string().max(300),
  score: z.number().min(0).max(100000),
  outOf: z.number().positive().max(100000),
});
