import Anthropic from '@anthropic-ai/sdk';
import { DateTime } from 'luxon';
import { platform } from './platform';
import { CHAT_TOOLS, FindFreeTimeInput, ListEventsInput, ProposeChangesInput, ProposeNewEventsInput } from '../shared/chatTools';
import { buildChatSystemPrompt } from '../shared/prompt';
import { normalizeAiEvent } from '../shared/normalize';
import { expandAll, describeRRule } from '../shared/recurrence';
import { formTimesToStartEnd, startEndToFormTimes } from '../shared/normalize';
import { isValidDate, parseTime } from '../shared/dates';
import { kindOf, type Attachment, type CalEvent, type CalendarSource, type ChatEvent, type ChatProposal, type Course } from '../shared/types';
import { computeCourse, courseLabel } from '../shared/grades';
import { worthOf } from '../shared/worth';
import { freeSlots } from '../shared/freeTime';
import { attachmentBlocks, client, describeError } from './ai';
import { CHAT_MODEL } from './config';

type Msg = Anthropic.Beta.BetaMessageParam;
const MAX_STEPS = 8;

interface Deps {
  apiKey: () => string | null;
  rubric: () => string;
  events: () => CalEvent[];
  sources: () => CalendarSource[];
  courses: () => Course[];
}

/**
 * One planning conversation. History is append-only (thinking blocks are passed back unchanged),
 * and it lives only in memory: "New chat" or restarting the app starts fresh.
 */
export class ChatSession {
  private messages: Msg[] = [];
  private system: string | null = null;
  private notes: string[] = [];
  private proposals = new Map<string, ChatProposal>();
  private abort: AbortController | null = null;

  constructor(private deps: Deps) {}

  reset(): void {
    this.stop();
    this.messages = [];
    this.system = null;
    this.notes = [];
    this.proposals.clear();
  }

  stop(): void {
    this.abort?.abort();
  }

  /** The renderer reports what the user did with a card; the model hears about it on the next turn. */
  noteProposal(id: string, outcome: 'applied' | 'dismissed'): void {
    const p = this.proposals.get(id);
    if (p) this.notes.push(`[app note] The user ${outcome} your suggestion "${p.summary}".`);
  }

  async send(text: string, files: Attachment[], emit: (e: ChatEvent) => void): Promise<void> {
    const key = this.deps.apiKey();
    if (!key) return emit({ type: 'error', error: 'Add your Anthropic API key in Settings to use the planner.' });
    if (!platform.isOnline()) return emit({ type: 'error', error: "You're offline. The planner needs an internet connection." });

    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    // Built once per conversation so the cached prefix stays stable between turns.
    this.system ??= buildChatSystemPrompt(this.deps.rubric(), new Date(), tz);

    const startLen = this.messages.length;
    const notes = this.notes.splice(0);
    const content: Anthropic.Beta.BetaContentBlockParam[] = [
      ...(attachmentBlocks(files) as Anthropic.Beta.BetaContentBlockParam[]),
      ...notes.map((n) => ({ type: 'text' as const, text: n })),
      { type: 'text', text: `${text.trim() || '(See the attached files.)'}\n\n(Now: ${DateTime.now().setZone(tz).toFormat("cccc yyyy-LL-dd HH:mm")})` },
    ];
    this.messages.push({ role: 'user', content });

    const api = client(key);
    this.abort = new AbortController();
    let jsonRetries = 0;
    // Separate the text of consecutive steps (e.g. before and after a tool call) with a paragraph break.
    let wroteText = false;
    let needsBreak = false;
    try {
      for (let step = 0; step < MAX_STEPS; step++) {
        const stream = api.beta.messages.stream(
          {
            model: CHAT_MODEL,
            max_tokens: 64000,
            output_config: { effort: 'medium' },
            cache_control: { type: 'ephemeral' },
            system: this.system,
            tools: CHAT_TOOLS.map((t) => ({ ...t, eager_input_streaming: true })) as unknown as Anthropic.Beta.BetaTool[],
            messages: this.messages,
          },
          { signal: this.abort.signal },
        );
        stream.on('text', (delta) => {
          if (needsBreak) {
            emit({ type: 'text', delta: '\n\n' });
            needsBreak = false;
          }
          wroteText = true;
          emit({ type: 'text', delta });
        });

        let message: Anthropic.Beta.BetaMessage;
        try {
          message = await stream.finalMessage();
          jsonRetries = 0;
        } catch (err) {
          if (err instanceof Anthropic.APIError || err instanceof Anthropic.APIUserAbortError || jsonRetries++ >= 2) throw err;
          continue; // a tool input that couldn't be parsed, or a dropped connection: re-issue the turn
        }

        if (wroteText) needsBreak = true;
        if (message.stop_reason === 'refusal') {
          emit({ type: 'text', delta: "\n\nSorry, I can't help with that request." });
          this.messages.push({ role: 'assistant', content: message.content as Anthropic.Beta.BetaContentBlockParam[] });
          break;
        }
        this.messages.push({ role: 'assistant', content: message.content as Anthropic.Beta.BetaContentBlockParam[] });
        if (message.stop_reason === 'pause_turn') continue;

        const toolUses = message.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use');
        if (!toolUses.length) break;
        if (message.stop_reason === 'max_tokens') throw new Error('The reply was too long and got cut off. Try asking for less at once.');

        const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
        for (const tu of toolUses) results.push(this.runTool(tu, tz, emit));
        this.messages.push({ role: 'user', content: results });
      }
      emit({ type: 'done' });
    } catch (err) {
      if (err instanceof Anthropic.APIUserAbortError || this.abort.signal.aborted) {
        // Drop the unanswered turn so the history stays a valid, append-only conversation.
        this.messages.length = this.lastCompleteLength(startLen);
        emit({ type: 'done' });
        return;
      }
      this.messages.length = this.lastCompleteLength(startLen);
      const d = err instanceof Error && !(err instanceof Anthropic.APIError) && !/fetch|network|socket/i.test(err.message) ? err.message : describeError(err).error;
      emit({ type: 'error', error: d });
    } finally {
      this.abort = null;
    }
  }

  /** History must end with an assistant reply; if a turn failed half-way, roll back to before it. */
  private lastCompleteLength(startLen: number): number {
    const last = this.messages[this.messages.length - 1];
    if (last && last.role === 'assistant' && !(Array.isArray(last.content) && last.content.some((b) => b.type === 'tool_use'))) return this.messages.length;
    return startLen;
  }

  private runTool(tu: Anthropic.Beta.BetaToolUseBlock, tz: string, emit: (e: ChatEvent) => void): Anthropic.Beta.BetaToolResultBlockParam {
    const err = (message: string): Anthropic.Beta.BetaToolResultBlockParam => ({ type: 'tool_result', tool_use_id: tu.id, is_error: true, content: message });
    const ok = (data: unknown): Anthropic.Beta.BetaToolResultBlockParam => ({ type: 'tool_result', tool_use_id: tu.id, content: JSON.stringify(data) });
    const name = tu.name.toLowerCase();

    if (name === 'list_events') {
      const p = ListEventsInput.safeParse(tu.input);
      if (!p.success || !isValidDate(p.data.start_date) || !isValidDate(p.data.end_date)) return err('Expected {start_date, end_date} as YYYY-MM-DD.');
      emit({ type: 'tool', label: `Looking at your calendar (${p.data.start_date} to ${p.data.end_date})` });
      const from = DateTime.fromISO(p.data.start_date, { zone: tz }).startOf('day');
      let to = DateTime.fromISO(p.data.end_date, { zone: tz }).plus({ days: 1 }).startOf('day');
      if (to.diff(from, 'days').days > 62) to = from.plus({ days: 62 });
      const sourceNames = new Map(this.deps.sources().map((s) => [s.id, s.name]));
      const occ = expandAll(this.deps.events(), from.toJSDate(), to.toJSDate(), tz)
        .sort((a, b) => (a.allDay ? a.start : DateTime.fromISO(a.start).setZone(tz).toISODate()!).localeCompare(b.allDay ? b.start : DateTime.fromISO(b.start).setZone(tz).toISODate()!) || a.start.localeCompare(b.start))
        .slice(0, 300);
      const courses = this.deps.courses();
      return ok({
        count: occ.length,
        events: occ.map((o) => {
          const f = startEndToFormTimes(o, tz);
          const worth = worthOf(o.event, courses);
          return {
            id: o.eventId,
            kind: kindOf(o.event),
            ...(kindOf(o.event) === 'deadline' ? { done: o.done } : {}),
            title: o.event.title,
            ...(o.event.course ? { course: o.event.course } : {}),
            date: f.date,
            ...(o.allDay ? { all_day: true, last_day: f.endDate } : { start_time: f.startTime, end_time: f.endTime, ...(f.endDate !== f.date ? { end_date: f.endDate } : {}) }),
            priority: o.event.priority,
            priority_user_set: o.event.priorityUserSet,
            ...(worth ? { counts_toward: worth.category.name, ...(worth.percent !== null ? { worth_percent: Math.round(worth.percent * 10) / 10 } : { category_percent: worth.category.weight }) } : {}),
            ...(o.event.location ? { location: o.event.location } : {}),
            ...(o.event.rrule ? { repeats: describeRRule(o.event.rrule) } : {}),
            ...(o.event.sourceId ? { from: sourceNames.get(o.event.sourceId) ?? 'a connected calendar' } : {}),
          };
        }),
      });
    }

    if (name === 'find_free_time') {
      const p = FindFreeTimeInput.safeParse(tu.input);
      const hhmm = (s: string) => parseTime(s) !== null && /^\d{2}:\d{2}$/.test(s);
      if (!p.success || !isValidDate(p.data.start_date) || !isValidDate(p.data.end_date) || !hhmm(p.data.day_start) || !hhmm(p.data.day_end)) return err('Expected {start_date, end_date} as YYYY-MM-DD, {day_start, day_end} as HH:mm and min_minutes.');
      emit({ type: 'tool', label: 'Finding free time' });
      const now = DateTime.now().setZone(tz);
      let from = DateTime.fromISO(p.data.start_date, { zone: tz }).startOf('day');
      // Nothing in the past: today only counts from the next quarter hour.
      if (from < now) from = now.plus({ minutes: 15 - (now.minute % 15) }).startOf('minute');
      let to = DateTime.fromISO(p.data.end_date, { zone: tz }).endOf('day');
      if (to.diff(from, 'days').days > 31) to = from.plus({ days: 31 });
      const slots = freeSlots(this.deps.events(), from, to, { dayStart: p.data.day_start, dayEnd: p.data.day_end, minMinutes: Math.max(15, p.data.min_minutes) });
      return ok({ count: slots.length, free: slots.slice(0, 200) });
    }

    if (name === 'get_grades') {
      emit({ type: 'tool', label: 'Looking at your grades' });
      const courses = this.deps.courses();
      if (!courses.length) return ok({ courses: [], note: 'No courses set up yet. The user can import a syllabus in the Grades tab.' });
      const round = (n: number | null) => (n === null ? null : Math.round(n * 10) / 10);
      return ok({
        courses: courses.map((c) => {
          const r = computeCourse(c);
          return {
            course: courseLabel(c),
            current_percent: round(r.current),
            letter: r.letter,
            percent_of_course_graded: round(r.gradedWeight),
            target_percent: c.target,
            needed_on_remaining_percent: round(r.neededForTarget),
            categories: r.categories.map((k) => ({
              name: k.category.name,
              weight: k.category.weight,
              average_percent: k.average === null ? null : round(k.average * 100),
              graded: k.gradedCount,
              expected: k.category.expectedCount,
              dropped_lowest: k.category.dropLowest,
            })),
          };
        }),
      });
    }

    if (name === 'propose_new_events') {
      const p = ProposeNewEventsInput.safeParse(tu.input);
      if (!p.success) return err(`Invalid input: ${p.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
      const now = new Date();
      const adds = p.data.events.map((e) => normalizeAiEvent(e, now, tz));
      const proposal: ChatProposal = { id: globalThis.crypto.randomUUID(), summary: p.data.summary, adds, updates: [], deletes: [] };
      this.proposals.set(proposal.id, proposal);
      emit({ type: 'proposal', proposal });
      return ok({ status: 'shown to the user for approval; not applied yet', count: adds.length });
    }

    if (name === 'propose_event_changes') {
      const p = ProposeChangesInput.safeParse(tu.input);
      if (!p.success) return err(`Invalid input: ${p.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
      const byId = new Map(this.deps.events().map((e) => [e.id, e]));
      const proposal: ChatProposal = { id: globalThis.crypto.randomUUID(), summary: p.data.summary, adds: [], updates: [], deletes: [] };
      const problems: string[] = [];
      for (const c of p.data.changes) {
        const ev = byId.get(c.event_id);
        if (!ev) {
          problems.push(`No event with id ${c.event_id}`);
          continue;
        }
        if (c.action === 'delete') {
          proposal.deletes.push({ event: ev, reason: c.reason });
          continue;
        }
        try {
          const f = startEndToFormTimes(ev, ev.timeZone || tz);
          const span = DateTime.fromISO(f.endDate).diff(DateTime.fromISO(f.date), 'days').days;
          if (c.new_date) {
            if (!isValidDate(c.new_date)) throw new Error(`bad date ${c.new_date}`);
            f.date = c.new_date;
            f.endDate = DateTime.fromISO(c.new_date).plus({ days: span }).toISODate()!;
          }
          if (c.new_start_time) {
            if (parseTime(c.new_start_time) === null) throw new Error(`bad time ${c.new_start_time}`);
            if (ev.allDay) f.allDay = false;
            f.startTime = c.new_start_time;
            if (!c.new_end_time && !ev.allDay) {
              const dur = (new Date(ev.end).getTime() - new Date(ev.start).getTime()) / 60_000;
              const mins = parseTime(c.new_start_time)! + dur;
              f.endTime = `${String(Math.floor((mins % 1440) / 60)).padStart(2, '0')}:${String(Math.round(mins % 60)).padStart(2, '0')}`;
              f.endDate = mins >= 1440 ? DateTime.fromISO(f.date).plus({ days: 1 }).toISODate()! : f.date;
            } else if (ev.allDay) {
              f.endDate = f.date;
              f.endTime = c.new_end_time ?? `${String(Math.min(23, Math.floor(parseTime(c.new_start_time)! / 60) + 1)).padStart(2, '0')}:${c.new_start_time.slice(3)}`;
            }
          }
          if (c.new_end_time) {
            if (parseTime(c.new_end_time) === null) throw new Error(`bad time ${c.new_end_time}`);
            f.endTime = c.new_end_time;
            f.endDate = f.date;
          }
          const times = formTimesToStartEnd(f, ev.timeZone || tz);
          let after: CalEvent = { ...ev, allDay: f.allDay, start: times.start, end: times.end, title: c.new_title?.trim() || ev.title, flags: [], userEdited: ev.sourceId ? true : ev.userEdited };
          if (c.new_priority && c.new_priority !== ev.priority) {
            // Approving the card is a deliberate choice, so it counts as user-set.
            after = { ...after, priority: c.new_priority, priorityUserSet: true, priorityReason: `${c.reason} (approved from planner)` };
          }
          proposal.updates.push({ before: ev, after, reason: c.reason });
        } catch (e) {
          problems.push(`${c.event_id}: ${(e as Error).message}`);
        }
      }
      if (!proposal.updates.length && !proposal.deletes.length) return err(problems.join('; ') || 'Nothing to change.');
      this.proposals.set(proposal.id, proposal);
      emit({ type: 'proposal', proposal });
      return ok({ status: 'shown to the user for approval; not applied yet', problems });
    }

    return err(`Unknown tool "${tu.name}". Available: list_events, find_free_time, get_grades, propose_new_events, propose_event_changes.`);
  }
}

