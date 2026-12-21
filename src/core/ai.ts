import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { platform } from './platform';
import { AiReassessSchema, AiResponseSchema, type AiReassess } from '../shared/schema';
import { buildReassessMessage, buildSystemPrompt, buildUserMessage } from '../shared/prompt';
import { normalizeAiResponse } from '../shared/normalize';
import type { Attachment, CalEvent, Course, ParseResult } from '../shared/types';
import { MODEL } from './config';

type Failure = Extract<ParseResult, { ok: false }>;

/** Image and PDF content blocks for a user message (files first, then the text). */
export function attachmentBlocks(files: Attachment[]): Anthropic.ContentBlockParam[] {
  return files.map((f) =>
    f.mediaType === 'application/pdf'
      ? ({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: f.data }, title: f.name } as Anthropic.DocumentBlockParam)
      : ({ type: 'image', source: { type: 'base64', media_type: f.mediaType, data: f.data } } as Anthropic.ImageBlockParam),
  );
}

export function client(apiKey: string): Anthropic {
  return new Anthropic({ apiKey, maxRetries: 2, timeout: 120_000, dangerouslyAllowBrowser: platform.browserClient, ...(platform.anthropicBaseURL ? { baseURL: platform.anthropicBaseURL } : {}) });
}

/** Map SDK errors to clear, user-facing messages. Most specific first. */
export function describeError(err: unknown): Failure {
  if (!(err instanceof Anthropic.APIError)) console.error('[ai]', err);
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    return { ok: false, kind: 'auth', error: 'Your Anthropic API key was rejected. Check it in Settings.' };
  }
  if (err instanceof Anthropic.RateLimitError) {
    return { ok: false, kind: 'rate-limit', error: 'Rate limit reached on your Anthropic account. Wait a moment and try again.' };
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return { ok: false, kind: 'offline', error: "Couldn't reach the Claude API. Check your internet connection." };
  }
  if (err instanceof Anthropic.APIError) {
    if (err.status === 529 || err.status === 503) return { ok: false, kind: 'api', error: 'Claude is busy right now. Try again in a moment.' };
    const body = err.error as { error?: { message?: string } } | undefined;
    const detail = body?.error?.message ?? err.message;
    const status = err.status ? ` (${err.status})` : '';
    return { ok: false, kind: 'api', error: `The Claude API returned an error${status}: ${detail}.` };
  }
  if (err instanceof SyntaxError || (err instanceof Error && /parse|json|schema/i.test(err.message))) {
    return { ok: false, kind: 'invalid-response', error: "The AI's answer wasn't in the expected format. Try rephrasing, or add the event manually." };
  }
  return { ok: false, kind: 'unknown', error: err instanceof Error ? err.message : String(err) };
}

export async function parseText(text: string, attachments: Attachment[], apiKey: string | null, rubric: string, now: Date, tz: string): Promise<ParseResult> {
  if (!apiKey) return { ok: false, kind: 'no-key', error: 'Add your Anthropic API key in Settings to use AI parsing.' };
  if (!platform.isOnline()) return { ok: false, kind: 'offline', error: "You're offline. AI parsing needs an internet connection." };
  try {
    const res = await client(apiKey).messages.parse({
      model: MODEL,
      max_tokens: 16000,
      system: buildSystemPrompt(rubric),
      messages: [{ role: 'user', content: [...attachmentBlocks(attachments), { type: 'text', text: buildUserMessage(text, now, tz, attachments.length) }] }],
      output_config: { effort: 'low', format: zodOutputFormat(AiResponseSchema) },
    });
    if (res.stop_reason === 'refusal') {
      return { ok: false, kind: 'api', error: 'The AI declined to process this text. Try rephrasing, or add the event manually.' };
    }
    if (res.stop_reason === 'max_tokens') {
      return { ok: false, kind: 'invalid-response', error: 'That text produced too many items to process at once. Try splitting it up.' };
    }
    // Re-validate even though the API enforced the schema (defense in depth).
    const checked = AiResponseSchema.safeParse(res.parsed_output);
    if (!checked.success) {
      return { ok: false, kind: 'invalid-response', error: "The AI's answer didn't match the expected format. Try rephrasing, or add the event manually." };
    }
    const { drafts, noEventsMessage } = normalizeAiResponse(checked.data, now, tz);
    return { ok: true, drafts, noEventsMessage };
  } catch (err) {
    return describeError(err);
  }
}

export async function reassessPriorities(events: CalEvent[], apiKey: string | null, rubric: string, now: Date, tz: string, courses: Course[] = []): Promise<{ ok: true; data: AiReassess } | Failure> {
  if (!apiKey) return { ok: false, kind: 'no-key', error: 'Add your Anthropic API key in Settings first.' };
  if (!platform.isOnline()) return { ok: false, kind: 'offline', error: "You're offline." };
  try {
    const res = await client(apiKey).messages.parse({
      model: MODEL,
      max_tokens: 16000,
      system: buildSystemPrompt(rubric),
      messages: [{ role: 'user', content: buildReassessMessage(events, now, tz, courses) }],
      output_config: { effort: 'low', format: zodOutputFormat(AiReassessSchema) },
    });
    const checked = AiReassessSchema.safeParse(res.parsed_output);
    if (res.stop_reason !== 'end_turn' || !checked.success) {
      return { ok: false, kind: 'invalid-response', error: "Couldn't re-assess priorities this time. Try again later." };
    }
    return { ok: true, data: checked.data };
  } catch (err) {
    return describeError(err);
  }
}

/** Cheap key check: look up the configured model. */
export async function testKey(apiKey: string): Promise<{ ok: true } | Failure> {
  try {
    await client(apiKey).models.retrieve(MODEL);
    return { ok: true };
  } catch (err) {
    return describeError(err);
  }
}
