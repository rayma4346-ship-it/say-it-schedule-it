import { z } from 'zod';
import { PRIORITIES } from './types';
import { AiEventSchema } from './schema';

/** Tools the planning assistant can call. Reading is free; every change is only a *proposal*. */
export const ListEventsInput = z.object({
  start_date: z.string().describe('First day to include, YYYY-MM-DD (local)'),
  end_date: z.string().describe('Last day to include, YYYY-MM-DD (local), at most 62 days after start_date'),
});

export const FindFreeTimeInput = z.object({
  start_date: z.string().describe('First day to search, YYYY-MM-DD (local)'),
  end_date: z.string().describe('Last day to search, YYYY-MM-DD (local), at most 31 days after start_date'),
  min_minutes: z.number().describe('Shortest useful gap in minutes, e.g. 60'),
  day_start: z.string().describe('Earliest time to use each day, HH:mm, usually 09:00'),
  day_end: z.string().describe('Latest time to use each day, HH:mm, usually 21:30'),
});

export const ProposeNewEventsInput = z.object({
  summary: z.string().describe('One short line describing what you are proposing, shown on the approval card'),
  events: z.array(AiEventSchema).min(1).max(40),
});

export const ProposeChangesInput = z.object({
  summary: z.string().describe('One short line describing the changes, shown on the approval card'),
  changes: z
    .array(
      z.object({
        event_id: z.string().describe('id from list_events'),
        action: z.enum(['update', 'delete']),
        new_title: z.string().nullable(),
        new_date: z.string().nullable().describe('YYYY-MM-DD, or null to keep'),
        new_start_time: z.string().nullable().describe('HH:mm, or null to keep'),
        new_end_time: z.string().nullable().describe('HH:mm, or null to keep'),
        new_priority: z.enum(PRIORITIES).nullable(),
        reason: z.string().describe('Why, in a few words'),
      }),
    )
    .min(1)
    .max(40),
});

function jsonSchema(s: z.ZodType): { type: 'object'; [k: string]: unknown } {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { $schema, ...rest } = z.toJSONSchema(s) as Record<string, unknown>;
  return rest as { type: 'object' };
}

export const GetGradesInput = z.object({});

export const CHAT_TOOLS = [
  {
    name: 'list_events',
    description:
      "Look up the user's calendar between two dates (inclusive). Returns each occurrence with its id, kind (event = something to attend; deadline = something due, with done true/false), title, course, local date and times (for a deadline, start_time is the due time), priority, whether the priority is user-set, location, whether it repeats, how much it is worth (worth_percent of the final course grade, when known), and where it came from (e.g. Brightspace). Check the calendar before giving advice about specific days.",
    input_schema: jsonSchema(ListEventsInput),
  },
  {
    name: 'get_grades',
    description:
      "Get the student's courses with grade weights, graded items, current weighted average, letter grade (if the syllabus has a scale), percent of the course graded so far, and the average needed on the remaining work to reach their target. Use it for questions about grades or for deciding which course needs the most study time.",
    input_schema: jsonSchema(GetGradesInput),
  },
  {
    name: 'find_free_time',
    description:
      'List the open gaps in the calendar between two dates, within the hours you give. Always use this before proposing study sessions, and only place sessions inside the gaps it returns.',
    input_schema: jsonSchema(FindFreeTimeInput),
  },
  {
    name: 'propose_new_events',
    description:
      'Propose new items: events (e.g. study blocks) or deadlines (e.g. a personal due date for a draft). They are NOT added yet: the user sees an approval card and decides. Use the same fields as event extraction: kind, course, local dates/times, a priority with a one-line reason, and flags for anything you guessed.',
    input_schema: jsonSchema(ProposeNewEventsInput),
  },
  {
    name: 'propose_event_changes',
    description:
      'Propose moving, renaming, re-prioritizing or deleting existing events (ids from list_events). NOT applied until the user approves. Changing a repeating event changes the whole series. Never change the priority of an event whose priority is user-set unless the user asks.',
    input_schema: jsonSchema(ProposeChangesInput),
  },
] as const;
