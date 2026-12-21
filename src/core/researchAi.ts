import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { AiResearchSchema, RESEARCH_INSTRUCTIONS, buildResearchMessage, localDay, type Outreach, type OutreachInfo } from '../shared/research';
import type { Attachment } from '../shared/types';
import { attachmentBlocks, client, describeError } from './ai';
import { MODEL } from './config';
import { platform } from './platform';

/** Read a message from Duet (or a quick note, or a screenshot) into researchers and drafts. */
export async function readResearch(text: string, files: Attachment[], apiKey: string | null, known: Outreach[], now: Date): Promise<{ ok: true; people: OutreachInfo[]; message: string | null } | { ok: false; error: string }> {
  if (!apiKey) return { ok: false, error: 'Add your Anthropic API key in Settings first.' };
  if (!platform.isOnline()) return { ok: false, error: "You're offline. Reading a message needs an internet connection." };
  try {
    const res = await client(apiKey).messages.parse({
      model: MODEL,
      max_tokens: 16000,
      system: RESEARCH_INSTRUCTIONS,
      messages: [{ role: 'user', content: [...attachmentBlocks(files), { type: 'text', text: buildResearchMessage(text, known, localDay(now), files.length) }] }],
      output_config: { effort: 'low', format: zodOutputFormat(AiResearchSchema) },
    });
    if (res.stop_reason === 'max_tokens') return { ok: false, error: 'That message is too long to read at once. Paste it in two parts.' };
    const parsed = AiResearchSchema.safeParse(res.parsed_output);
    if (res.stop_reason === 'refusal' || !parsed.success) return { ok: false, error: "I couldn't read that. Try again, or add the person by hand." };
    const day = (s: string | null) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined);
    const people = parsed.data.people
      .filter((p) => p.name.trim())
      .map((p): OutreachInfo => ({
        name: p.name.trim().slice(0, 200),
        institution: p.institution,
        area: p.area,
        email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email.trim()) ? p.email.trim() : '',
        stage: p.stage ?? (p.draft ? 'drafted' : undefined),
        sentOn: day(p.sentOn),
        followedUpOn: day(p.followedUpOn),
        nextOn: day(p.nextOn),
        nextAction: p.nextAction,
        subject: p.subject,
        draft: p.draft,
        notes: p.notes,
      }));
    return { ok: true, people, message: people.length ? null : parsed.data.nothingReason || "I didn't find a researcher in that." };
  } catch (err) {
    return { ok: false, error: describeError(err).error };
  }
}
