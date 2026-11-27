import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { platform } from './platform';
import { AiGradeEntriesSchema, AiSyllabusSchema } from '../shared/schema';
import { GRADES_INSTRUCTIONS, SYLLABUS_INSTRUCTIONS, buildGradesUserMessage, buildSyllabusUserMessage } from '../shared/prompt';
import { normalizeAiEvent } from '../shared/normalize';
import { findCourse } from '../shared/grades';
import type { Attachment, Course, GradeEntryProposal, SyllabusImport } from '../shared/types';
import { attachmentBlocks, client, describeError } from './ai';
import { CHAT_MODEL, MODEL } from './config';
import type Anthropic from '@anthropic-ai/sdk';

type Fail = { ok: false; error: string };
const uid = () => globalThis.crypto.randomUUID();

function preflight(apiKey: string | null): Fail | null {
  if (!apiKey) return { ok: false, error: 'Add your Anthropic API key in Settings first.' };
  if (!platform.isOnline()) return { ok: false, error: "You're offline. Reading syllabi and grades needs an internet connection." };
  return null;
}

/**
 * Read a syllabus with the stronger model (weights matter, and it's one call per course).
 * Uses server-side fallback so a rare safety decline is retried on another model.
 */
export async function importSyllabus(files: Attachment[], text: string, apiKey: string | null, courses: Course[], now: Date, tz: string): Promise<({ ok: true } & SyllabusImport) | Fail> {
  const bad = preflight(apiKey);
  if (bad) return bad;
  try {
    const res = await client(apiKey!).beta.messages.parse({
      model: CHAT_MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYLLABUS_INSTRUCTIONS,
      messages: [{ role: 'user', content: [...(attachmentBlocks(files) as Anthropic.Beta.BetaContentBlockParam[]), { type: 'text', text: buildSyllabusUserMessage(text, now, tz, files.length) }] }],
      output_config: { effort: 'medium', format: betaZodOutputFormat(AiSyllabusSchema) },
    });
    if (res.stop_reason === 'refusal') return { ok: false, error: "The AI couldn't read that syllabus. Try a different file or set the weights by hand." };
    const parsed = AiSyllabusSchema.safeParse(res.parsed_output);
    if (!parsed.success) return { ok: false, error: "The syllabus couldn't be read in the expected format. Try again, or set the weights by hand." };
    const s = parsed.data;
    const existing = findCourse(courses, s.courseCode) ?? findCourse(courses, s.courseName);
    const iso = now.toISOString();
    const course: Course = {
      id: existing?.id ?? uid(),
      code: s.courseCode.trim(),
      name: s.courseName.trim(),
      categories: s.categories.map((c) => ({
        id: existing?.categories.find((x) => x.name.toLowerCase() === c.name.toLowerCase())?.id ?? uid(),
        name: c.name.trim(),
        weight: Math.max(0, c.weight),
        dropLowest: Math.max(0, Math.round(c.dropLowest)),
        expectedCount: c.expectedCount && c.expectedCount > 0 ? Math.round(c.expectedCount) : null,
        method: c.method,
      })),
      items: existing?.items ?? [],
      scale: s.scale.filter((x) => x.letter.trim()).map((x) => ({ letter: x.letter.trim(), min: x.min })),
      target: existing?.target ?? null,
      notes: existing?.notes ?? '',
      createdAt: existing?.createdAt ?? iso,
      updatedAt: iso,
    };
    const total = course.categories.reduce((a, c) => a + c.weight, 0);
    const flags = [...s.flags];
    if (course.categories.length && Math.abs(total - 100) > 0.5 && !flags.some((f) => /100/.test(f))) flags.push(`Weights add up to ${total}%, not 100%.`);
    if (!course.categories.length) flags.push('No grade weights were found. Add the categories by hand.');
    const deadlines = s.assessments.map((a) => ({ ...normalizeAiEvent({ ...a, course: a.course ?? (course.code || course.name || null) }, now, tz), source: 'ai' as const }));
    return { ok: true, course, deadlines, flags, existingCourseId: existing?.id ?? null };
  } catch (err) {
    return { ok: false, error: describeError(err).error };
  }
}

/** Read grades from typed text or a gradebook screenshot and match them to courses (fast model). */
export async function parseGrades(text: string, files: Attachment[], apiKey: string | null, courses: Course[]): Promise<{ ok: true; entries: GradeEntryProposal[]; message: string | null } | Fail> {
  const bad = preflight(apiKey);
  if (bad) return bad;
  if (!courses.length) return { ok: false, error: 'Add a course first (import a syllabus or click "+ Course"), then tell me your grades.' };
  const summary = courses.map((c) => ({
    id: c.id,
    code: c.code,
    name: c.name,
    categories: c.categories.map((k) => ({ id: k.id, name: k.name, weight: k.weight })),
    items: c.items.map((i) => ({ id: i.id, name: i.name, categoryId: i.categoryId, outOf: i.outOf, graded: i.score !== null })),
  }));
  try {
    const res = await client(apiKey!).messages.parse({
      model: MODEL,
      max_tokens: 16000,
      system: GRADES_INSTRUCTIONS,
      messages: [{ role: 'user', content: [...attachmentBlocks(files), { type: 'text', text: buildGradesUserMessage(text, JSON.stringify(summary), files.length) }] }],
      output_config: { effort: 'low', format: zodOutputFormat(AiGradeEntriesSchema) },
    });
    if (res.stop_reason === 'refusal') return { ok: false, error: "The AI couldn't read that. Try typing the grades instead." };
    const parsed = AiGradeEntriesSchema.safeParse(res.parsed_output);
    if (!parsed.success) return { ok: false, error: "The grades couldn't be read in the expected format. Try rephrasing." };
    const entries: GradeEntryProposal[] = parsed.data.entries
      .filter((e) => e.outOf > 0 && e.score >= 0)
      .map((e) => {
        const course = courses.find((c) => c.id === e.courseId) ?? null;
        const cat = course?.categories.find((k) => k.id === e.categoryId) ?? null;
        const item = course?.items.find((i) => i.id === e.itemId) ?? null;
        const flags = [...e.flags];
        if (!course) flags.push('Pick a course');
        else if (!cat) flags.push('Pick a category');
        return { courseId: course?.id ?? null, categoryId: cat?.id ?? null, itemId: item?.id ?? null, itemName: e.itemName.trim() || item?.name || 'Grade', score: e.score, outOf: e.outOf, flags, sourceText: e.sourceText };
      });
    return { ok: true, entries, message: entries.length ? null : parsed.data.noGradesReason || "I didn't find any grades in that." };
  } catch (err) {
    return { ok: false, error: describeError(err).error };
  }
}
