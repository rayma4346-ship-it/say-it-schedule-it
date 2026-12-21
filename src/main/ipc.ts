import fs from 'node:fs';
import { app, BrowserWindow, dialog, ipcMain, shell, type IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import { AttachmentsSchema, CalEventSchema, CourseSchema, DraftEventSchema, GradeEntrySchema } from '../shared/schema';
import { PRIORITIES, type PublicSettings, type Settings } from '../shared/types';
import { exportIcs, importIcs } from '../shared/ics';
import { expandAll } from '../shared/recurrence';
import { parseText, reassessPriorities, testKey } from '../core/ai';
import { CHAT_MODEL, MAX_INPUT_CHARS, MODEL } from '../core/config';
import type { ChatSession } from '../core/chat';
import type { GradeStore } from '../core/gradeStore';
import type { SyncEngine } from '../core/syncEngine';
import { BUILT_IN_GOOGLE, googleConfig } from '../core/buildConfig';
import { importSyllabus, parseGrades } from '../core/gradesAi';
import type { SyncService } from './syncService';
import type { ResearchSync } from './researchSync';
import type { ResearchStore } from '../core/researchStore';
import { readResearch } from '../core/researchAi';
import { OutreachSchema } from '../shared/research';
import { normalizeFeedUrl } from '../shared/sync';
import { readRubric, resetRubric, rubricPath } from './paths';
import type { EventStore } from '../core/store';
import type { SettingsStore } from './settings';
import type { SecretStore } from './secrets';
import { isAppUrl } from './windows';

export interface IpcContext {
  store: EventStore;
  settings: SettingsStore;
  secrets: SecretStore;
  notionToken: SecretStore;
  chat: ChatSession;
  grades: GradeStore;
  research: ResearchStore;
  researchSync: ResearchSync;
  syncEngine: SyncEngine;
  restartSync: () => void;
  sync: SyncService;
  mainWindow: () => BrowserWindow | null;
  quickWindow: () => BrowserWindow | null;
  showMain: () => void;
  hideQuick: () => void;
  holdQuick: () => void;
  resizeQuick: (h: number) => void;
  applyHotkey: (accelerator: string) => boolean;
  hotkeyRegistered: () => boolean;
  applyLoginItem: (enabled: boolean) => void;
}

const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

const SettingsPatchSchema = z
  .object({
    hotkey: z.string().min(1).max(100),
    launchAtLogin: z.boolean(),
    reminderLeadTimes: z.object({
      High: z.array(z.number().int().min(0).max(60 * 24 * 30)).max(10),
      Medium: z.array(z.number().int().min(0).max(60 * 24 * 30)).max(10),
      Low: z.array(z.number().int().min(0).max(60 * 24 * 30)).max(10),
    }),
    allDayReminderTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    notificationsEnabled: z.boolean(),
    googleClientId: z.string().max(300),
    googleClientSecret: z.string().max(300),
  })
  .partial()
  .strict();

export function publicSettings(ctx: IpcContext): PublicSettings {
  const s = ctx.settings.get();
  return {
    ...s,
    hasApiKey: ctx.secrets.has(),
    apiKeySource: ctx.secrets.source(),
    encryptionAvailable: ctx.secrets.encryptionAvailable(),
    encryptionBackend: ctx.secrets.backend(),
    timeZone: tz(),
    rubricPath: rubricPath(),
    model: MODEL,
    hotkeyRegistered: ctx.hotkeyRegistered(),
    platform: process.platform,
    chatModel: CHAT_MODEL,
    hasNotionToken: ctx.notionToken.has(),
    googleConfigured: !!googleConfig(s),
    googleBuiltIn: !!(BUILT_IN_GOOGLE.clientId && BUILT_IN_GOOGLE.clientSecret),
  };
}

export function broadcast(channel: string, payload: unknown): void {
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send(channel, payload);
}

/** Register a handler that only answers our own pages and validates its arguments. */
function handle<A extends unknown[]>(channel: string, schema: z.ZodType<A>, fn: (e: IpcMainInvokeEvent, ...args: A) => unknown): void {
  ipcMain.handle(channel, async (e, ...raw) => {
    const url = e.senderFrame?.url ?? '';
    if (!isAppUrl(url)) throw new Error('Blocked IPC from unexpected origin');
    const parsed = schema.safeParse(raw);
    if (!parsed.success) throw new Error(`Invalid arguments for ${channel}`);
    return fn(e, ...parsed.data);
  });
}

const none = z.tuple([]);

export function registerIpc(ctx: IpcContext): void {
  const { store, settings, secrets } = ctx;

  handle('ai:parse', z.tuple([z.string().max(MAX_INPUT_CHARS), AttachmentsSchema]), (_e, text, files) => {
    if (!text.trim() && !files.length) return { ok: false, kind: 'unknown', error: 'Type something or attach a file.' };
    return parseText(text, files, secrets.get(), readRubric(), new Date(), tz());
  });

  // ----- planning chat -----
  handle('chat:send', z.tuple([z.string().max(MAX_INPUT_CHARS), AttachmentsSchema]), async (e, text, files) => {
    await ctx.chat.send(text, files, (ev) => {
      if (!e.sender.isDestroyed()) e.sender.send('chat:event', ev);
    });
  });
  handle('chat:stop', none, () => ctx.chat.stop());
  handle('chat:reset', none, () => ctx.chat.reset());
  handle('chat:note', z.tuple([z.string().max(100), z.enum(['applied', 'dismissed'])]), (_e, id, outcome) => ctx.chat.noteProposal(id, outcome));
  handle(
    'events:applyProposal',
    z.tuple([z.array(DraftEventSchema).max(100), z.array(CalEventSchema).max(100), z.array(z.string()).max(100), z.string().max(200)]),
    (_e, adds, updates, deleteIds, label) => store.applyProposal(adds, updates, deleteIds, label),
  );

  // ----- connected calendars -----
  const sourceChanged = () => broadcast('settings:changed', publicSettings(ctx));
  handle('sources:addIcs', z.tuple([z.string().min(1).max(80), z.string().min(1).max(4000)]), async (_e, name, rawUrl) => {
    let url: string;
    try {
      url = normalizeFeedUrl(rawUrl);
    } catch (err) {
      return { ok: false, error: (err as Error).message };
    }
    if (settings.get().sources.some((s) => s.url === url)) return { ok: false, error: 'That calendar is already connected.' };
    const id = globalThis.crypto.randomUUID().slice(0, 8);
    settings.update({ sources: [...settings.get().sources, { id, type: 'ics', name: name.trim(), url, enabled: true }] });
    const r = await ctx.sync.syncOne(id, true);
    if (!r.ok) {
      settings.update({ sources: settings.get().sources.filter((s) => s.id !== id) });
      sourceChanged();
      return { ok: false, error: r.message.replace(/^[^:]*: /, '') };
    }
    sourceChanged();
    return { ok: true, message: r.message };
  });
  handle('sources:addNotion', z.tuple([z.string().min(1).max(100), z.string().min(1).max(120)]), async (_e, dbId, name) => {
    if (settings.get().sources.some((s) => s.notionDatabaseId === dbId)) return { ok: false, error: 'That database is already connected.' };
    const id = globalThis.crypto.randomUUID().slice(0, 8);
    settings.update({ sources: [...settings.get().sources, { id, type: 'notion', name: name.trim(), notionDatabaseId: dbId, enabled: true }] });
    const r = await ctx.sync.syncOne(id, true);
    sourceChanged();
    return r.ok ? { ok: true, message: r.message } : { ok: false, error: r.message };
  });
  handle('sources:remove', z.tuple([z.string().max(100)]), (_e, id) => {
    settings.update({ sources: settings.get().sources.filter((s) => s.id !== id) });
    store.removeSource(id);
    sourceChanged();
    return { ok: true };
  });
  handle('sources:sync', z.tuple([z.string().max(100).nullable()]), async (_e, id) => {
    if (id) return ctx.sync.syncOne(id, true);
    await ctx.sync.syncAll();
    return { ok: true, message: 'Synced.' };
  });
  handle('notion:setToken', z.tuple([z.string().min(10).max(500)]), async (_e, token) => {
    const t = token.trim();
    if (!/^(secret_|ntn_)[A-Za-z0-9]+$/.test(t)) return { ok: false, error: 'Notion keys start with "ntn_" (or "secret_" for older ones).' };
    try {
      ctx.notionToken.set(t);
      await ctx.sync.testNotion();
    } catch (err) {
      ctx.notionToken.clear();
      return { ok: false, error: (err as Error).message };
    }
    sourceChanged();
    return { ok: true };
  });
  handle('notion:clearToken', none, () => {
    ctx.notionToken.clear();
    for (const s of settings.get().sources.filter((x) => x.type === 'notion')) store.removeSource(s.id);
    settings.update({ sources: settings.get().sources.filter((s) => s.type !== 'notion') });
    sourceChanged();
    return { ok: true };
  });
  handle('notion:listDatabases', none, async () => {
    try {
      return { ok: true, databases: await ctx.sync.listNotionDatabases() };
    } catch (err) {
      return { ok: false, error: (err as Error).message };
    }
  });

  handle('ai:reassess', none, async () => {
    const now = new Date();
    const horizon = new Date(now.getTime() + 30 * 86_400_000);
    const upcomingIds = new Set(expandAll(store.list(), now, horizon, tz()).map((o) => o.eventId));
    const candidates = store.list().filter((e) => upcomingIds.has(e.id) && !e.priorityUserSet);
    const locked = store.list().filter((e) => upcomingIds.has(e.id) && e.priorityUserSet).length;
    if (!candidates.length) return { ok: true, changed: 0, locked };
    const res = await reassessPriorities(candidates, secrets.get(), readRubric(), now, tz(), ctx.grades.list());
    if (!res.ok) return res;
    const r = store.applyAiPriorities(res.data.items);
    return { ok: true, changed: r.changed, locked: locked + r.locked };
  });

  handle('events:list', none, () => store.snapshot());
  handle('events:add', z.tuple([z.array(DraftEventSchema).min(1).max(200)]), (_e, drafts) => store.addDrafts(drafts));
  handle('events:update', z.tuple([CalEventSchema]), (_e, ev) => store.update(ev));
  handle('events:delete', z.tuple([z.string()]), (_e, id) => store.remove(id));
  handle('events:deleteOccurrence', z.tuple([z.string(), z.string()]), (_e, id, start) => store.removeOccurrence(id, start));
  handle('events:setPriority', z.tuple([z.string(), z.enum(PRIORITIES)]), (_e, id, p) => store.setPriority(id, p));
  handle('events:undo', none, () => store.undo());
  handle('events:setDone', z.tuple([z.string(), z.boolean(), z.string().max(60).nullable()]), (_e, id, done, occ) => store.setDone(id, done, occ ?? undefined));

  // ----- sync with your phone (Google Drive) -----
  handle('sync:status', none, () => ctx.syncEngine.getStatus());
  handle('sync:connect', none, () => {
    void ctx.syncEngine.connect();
    return { ok: true };
  });
  handle('sync:cancel', none, () => ctx.syncEngine.cancelConnect());
  handle('sync:disconnect', none, () => ctx.syncEngine.disconnect());
  handle('sync:setPassword', z.tuple([z.string().min(8).max(200)]), (_e, pw) => ctx.syncEngine.setPassword(pw));
  handle('sync:now', none, () => ctx.syncEngine.syncNow());
  handle('sync:startOver', z.tuple([z.string().min(8).max(200)]), (_e, pw) => ctx.syncEngine.startOver(pw));
  handle('app:openUrl', z.tuple([z.string().url().max(12000)]), async (_e, url) => {
    if (!/^https:\/\/(www\.)?(google\.com|mail\.google\.com|docs\.google\.com|github\.com|console\.cloud\.google\.com|console\.anthropic\.com|notion\.so)\//.test(url)) return { ok: false };
    await shell.openExternal(url);
    return { ok: true };
  });

  // ----- grades -----
  handle('grades:list', none, () => ctx.grades.snapshot());
  handle('grades:saveCourse', z.tuple([CourseSchema]), (_e, c) => ctx.grades.saveCourse(c));
  handle('grades:deleteCourse', z.tuple([z.string().max(100)]), (_e, id) => ctx.grades.deleteCourse(id));
  handle('grades:applyEntries', z.tuple([z.array(GradeEntrySchema).min(1).max(500)]), (_e, entries) => ctx.grades.applyEntries(entries));
  handle('grades:undo', none, () => ctx.grades.undo());
  handle('grades:importSyllabus', z.tuple([AttachmentsSchema, z.string().max(MAX_INPUT_CHARS * 4)]), (_e, files, text) => {
    if (!files.length && !text.trim()) return { ok: false, error: 'Attach the syllabus PDF (or paste its grading section).' };
    return importSyllabus(files, text, secrets.get(), ctx.grades.list(), new Date(), tz());
  });
  handle('grades:parse', z.tuple([z.string().max(MAX_INPUT_CHARS), AttachmentsSchema]), (_e, text, files) => {
    if (!files.length && !text.trim()) return { ok: false, error: 'Type your grades or paste a screenshot.' };
    return parseGrades(text, files, secrets.get(), ctx.grades.list());
  });

  // ----- research -----
  handle('research:list', none, () => ctx.research.snapshot());
  handle('research:save', z.tuple([OutreachSchema]), (_e, o) => {
    try {
      ctx.research.savePerson(o);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: (err as Error).message };
    }
  });
  handle('research:delete', z.tuple([z.string().max(200)]), (_e, id) => ctx.research.deletePerson(id));
  handle('research:undo', none, () => ctx.research.undo());
  handle('research:read', z.tuple([z.string().max(MAX_INPUT_CHARS * 4), AttachmentsSchema]), async (_e, text, files) => {
    const r = await readResearch(text, files, secrets.get(), ctx.research.list(), new Date());
    if (!r.ok) return r;
    if (!r.people.length) return { ok: false, error: r.message ?? "I didn't find a researcher in that." };
    return { ok: true, ...ctx.research.addInfo(r.people) };
  });
  handle('research:addSource', z.tuple([z.object({ type: z.enum(['sheet', 'notion']), name: z.string().min(1).max(120), target: z.string().min(1).max(2000) })]), (_e, s) =>
    ctx.researchSync.add({ type: s.type, name: s.name.trim(), ...(s.type === 'sheet' ? { url: s.target.trim() } : { notionDatabaseId: s.target }) }),
  );
  handle('research:removeSource', z.tuple([z.string().max(100)]), (_e, id) => ctx.researchSync.remove(id));
  handle('research:sync', none, () => ctx.researchSync.syncAll());

  handle('ics:export', none, async () => {
    const win = ctx.mainWindow();
    const opts = {
      title: 'Export calendar',
      defaultPath: `say-it-schedule-it-${new Date().toISOString().slice(0, 10)}.ics`,
      filters: [{ name: 'iCalendar', extensions: ['ics'] }],
    };
    const r = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts);
    if (r.canceled || !r.filePath) return { ok: false, canceled: true };
    fs.writeFileSync(r.filePath, exportIcs(store.list()), 'utf8');
    return { ok: true, path: r.filePath, count: store.list().length };
  });

  handle('ics:import', none, async () => {
    const win = ctx.mainWindow();
    const opts = { title: 'Import calendar', properties: ['openFile' as const], filters: [{ name: 'iCalendar', extensions: ['ics', 'ical', 'ifb', 'icalendar'] }] };
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    if (r.canceled || !r.filePaths[0]) return { ok: false, canceled: true };
    const stat = fs.statSync(r.filePaths[0]);
    if (stat.size > 20 * 1024 * 1024) return { ok: false, error: 'That file is larger than 20 MB.' };
    const res = importIcs(fs.readFileSync(r.filePaths[0], 'utf8'), tz());
    if (!res.events.length) return { ok: false, error: 'No events found in that file.', warnings: res.warnings };
    const u = store.upsertMany(res.events, `import ${res.events.length} events`);
    return { ok: true, added: u.added, updated: u.updated, skipped: res.skipped, warnings: res.warnings.slice(0, 5) };
  });

  handle('settings:get', none, () => publicSettings(ctx));
  handle('settings:update', z.tuple([SettingsPatchSchema]), (_e, patch) => {
    const prev = settings.get();
    if (patch.hotkey && patch.hotkey !== prev.hotkey) {
      if (!ctx.applyHotkey(patch.hotkey)) {
        ctx.applyHotkey(prev.hotkey);
        return { ok: false, error: `Couldn't register "${patch.hotkey}". It may be in use by another app or not a valid shortcut.`, settings: publicSettings(ctx) };
      }
    }
    if (patch.launchAtLogin !== undefined && patch.launchAtLogin !== prev.launchAtLogin) ctx.applyLoginItem(patch.launchAtLogin);
    settings.update(patch as Partial<Settings>);
    if (patch.googleClientId !== undefined || patch.googleClientSecret !== undefined) ctx.restartSync();
    const pub = publicSettings(ctx);
    broadcast('settings:changed', pub);
    return { ok: true, settings: pub };
  });

  handle('apikey:set', z.tuple([z.string().min(10).max(500)]), (_e, key) => {
    const trimmed = key.trim();
    if (!/^sk-ant-[A-Za-z0-9_\-]+$/.test(trimmed)) return { ok: false, error: 'That does not look like an Anthropic API key (they start with "sk-ant-").' };
    try {
      secrets.set(trimmed);
    } catch (err) {
      return { ok: false, error: (err as Error).message };
    }
    broadcast('settings:changed', publicSettings(ctx));
    return { ok: true };
  });
  handle('apikey:clear', none, () => {
    secrets.clear();
    broadcast('settings:changed', publicSettings(ctx));
    return { ok: true };
  });
  handle('apikey:test', none, async () => {
    const key = secrets.get();
    if (!key) return { ok: false, error: 'No key saved.' };
    return testKey(key);
  });

  handle('rubric:open', none, async () => {
    const err = await shell.openPath(rubricPath());
    return err ? { ok: false, error: err } : { ok: true };
  });
  handle('rubric:reset', none, () => {
    resetRubric();
    return { ok: true };
  });
  handle('data:open', none, async () => {
    await shell.openPath(app.getPath('userData'));
    return { ok: true };
  });

  handle('quick:hide', none, () => ctx.hideQuick());
  handle('quick:hold', none, () => ctx.holdQuick());
  handle('quick:resize', z.tuple([z.number().min(40).max(4000)]), (_e, h) => ctx.resizeQuick(h));
  handle('app:openMain', none, () => ctx.showMain());
}
