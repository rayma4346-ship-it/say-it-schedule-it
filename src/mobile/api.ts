import { App as CapApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { Api } from '../preload/index';
import { EventStore, type EventsFile } from '../core/store';
import { GradeStore, type GradesFile } from '../core/gradeStore';
import { parseText, reassessPriorities, testKey } from '../core/ai';
import { ChatSession } from '../core/chat';
import { ResearchStore, type ResearchFile } from '../core/researchStore';
import { readResearch } from '../core/researchAi';
import { importSyllabus, parseGrades } from '../core/gradesAi';
import { SyncEngine, type SyncStatus } from '../core/syncEngine';
import { googleConfig, BUILT_IN_GOOGLE } from '../core/buildConfig';
import { CHAT_MODEL, MODEL } from '../core/config';
import { expandAll } from '../shared/recurrence';
import { DEFAULT_SETTINGS, type ChatEvent, type PublicSettings, type Settings, type SharedContent } from '../shared/types';
import { goBack } from '../renderer/src/lib/back';
import defaultRubric from '../../prompts/priority-rubric.md?raw';
import { readJsonFile, scheduleReminders, secureStore, writeFile } from './host';

/** Our own Android plugin (ShareTargetPlugin.java): what another app shared into this one. */
const ShareTarget = registerPlugin<{ take(): Promise<{ shared?: SharedContent }>; addListener(event: 'shared', cb: () => void): Promise<PluginListenerHandle> }>('ShareTarget');

const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const notOnPhone = (what: string) => ({ ok: false as const, error: `${what} is set up in the computer app; its items reach your phone through sync.` });

/**
 * The phone's version of `window.api`: the same calls the desktop app makes over IPC,
 * done directly in the app (no separate background process on a phone).
 */
export async function createMobileApi(): Promise<Api> {
  const [eventsData, gradesData, researchData, settingsData] = await Promise.all([readJsonFile<EventsFile>('events.json'), readJsonFile<GradesFile>('grades.json'), readJsonFile<ResearchFile>('research.json'), readJsonFile<Partial<Settings>>('settings.json')]);
  const store = new EventStore(eventsData, (json) => writeFile('events.json', json));
  const grades = new GradeStore(gradesData, (json) => writeFile('grades.json', json));
  const research = new ResearchStore(researchData, (json) => writeFile('research.json', json));
  let settings: Settings = { ...DEFAULT_SETTINGS, ...(settingsData ?? {}), reminderLeadTimes: { ...DEFAULT_SETTINGS.reminderLeadTimes, ...(settingsData?.reminderLeadTimes ?? {}) }, sources: [], researchSources: [] };
  let apiKey = await secureStore.get('anthropicApiKey');
  const rubric = () => defaultRubric;

  const listeners = {
    settings: new Set<(s: PublicSettings) => void>(),
    chat: new Set<(e: ChatEvent) => void>(),
    sync: new Set<(s: SyncStatus) => void>(),
    focus: new Set<(p: { eventId: string; start: string }) => void>(),
  };

  const publicSettings = (): PublicSettings => ({
    ...settings,
    hasApiKey: !!apiKey,
    apiKeySource: apiKey ? 'stored' : null,
    encryptionAvailable: true,
    encryptionBackend: 'Android Keystore',
    timeZone: tz(),
    rubricPath: '',
    model: MODEL,
    hotkeyRegistered: false,
    platform: Capacitor.getPlatform() === 'android' ? 'android' : 'web',
    chatModel: CHAT_MODEL,
    hasNotionToken: false,
    googleConfigured: !!googleConfig(settings),
    googleBuiltIn: !!(BUILT_IN_GOOGLE.clientId && BUILT_IN_GOOGLE.clientSecret),
  });
  const emitSettings = () => listeners.settings.forEach((f) => f(publicSettings()));

  const chat = new ChatSession({ apiKey: () => apiKey, rubric, events: () => store.list(), sources: () => [], courses: () => grades.list() });

  const sync = new SyncEngine({
    events: store,
    grades,
    research,
    secrets: { get: (k) => secureStore.get(`sync.${k}`), set: (k, v) => secureStore.set(`sync.${k}`, v) },
    google: () => googleConfig(settings),
    onStatus: (s) => listeners.sync.forEach((f) => f(s)),
  });
  void sync.start();

  // Reminders: hand Android the next two weeks of notifications whenever anything changes.
  let remindTimer: ReturnType<typeof setTimeout> | undefined;
  const reschedule = () => {
    clearTimeout(remindTimer);
    remindTimer = setTimeout(() => void scheduleReminders(store.list(), settings).catch((e) => console.error(e)), 1500);
  };
  store.onChange(reschedule);
  reschedule();
  void CapApp.addListener('appStateChange', ({ isActive }) => {
    if (isActive) {
      sync.resumed();
      void sync.syncNow();
      reschedule();
    }
  }).catch(() => undefined);

  // Tapping a reminder opens that item. The tap can arrive before the screen is ready, so keep it until then.
  let tapped: { eventId: string; start: string } | null = null;
  if (Capacitor.isNativePlatform()) {
    void LocalNotifications.addListener('localNotificationActionPerformed', ({ notification }) => {
      const x = notification.extra as { eventId?: string; start?: string } | undefined;
      if (!x?.eventId || !x.start) return;
      const p = { eventId: x.eventId, start: x.start };
      if (listeners.focus.size) listeners.focus.forEach((f) => f(p));
      else tapped = p;
    });
    // Back closes whatever is open, then leaves the app running in the background.
    void CapApp.addListener('backButton', () => {
      if (!goBack()) void CapApp.minimizeApp();
    });
  }

  const on = <T,>(set: Set<(x: T) => void>, cb: (x: T) => void) => {
    set.add(cb);
    return () => set.delete(cb);
  };

  const api: Api = {
    parse: (text, files = []) => parseText(text, files, apiKey, rubric(), new Date(), tz()),

    chatSend: (text, files = []) => chat.send(text, files, (e) => listeners.chat.forEach((f) => f(e))),
    chatStop: async () => chat.stop(),
    chatReset: async () => chat.reset(),
    chatNote: async (id, outcome) => chat.noteProposal(id, outcome),
    onChatEvent: (cb) => on(listeners.chat, cb),
    applyProposal: async (adds, updates, deleteIds, label) => store.applyProposal(adds, updates, deleteIds, label),

    addIcsSource: async () => notOnPhone('Connecting Brightspace'),
    addNotionSource: async () => notOnPhone('Connecting Notion'),
    removeSource: async () => notOnPhone('Connected calendars'),
    syncSources: async () => ({ ok: false, message: 'Brightspace and Notion sync run on the computer app.' }),
    setNotionToken: async () => notOnPhone('Connecting Notion'),
    clearNotionToken: async () => notOnPhone('Connecting Notion'),
    listNotionDatabases: async () => notOnPhone('Connecting Notion'),

    reassess: async () => {
      const now = new Date();
      const upcoming = new Set(expandAll(store.list(), now, new Date(now.getTime() + 30 * 86_400_000), tz()).map((o) => o.eventId));
      const candidates = store.list().filter((e) => upcoming.has(e.id) && !e.priorityUserSet);
      const locked = store.list().filter((e) => upcoming.has(e.id) && e.priorityUserSet).length;
      if (!candidates.length) return { ok: true, changed: 0, locked };
      const res = await reassessPriorities(candidates, apiKey, rubric(), now, tz(), grades.list());
      if (!res.ok) return res;
      const r = store.applyAiPriorities(res.data.items);
      return { ok: true, changed: r.changed, locked: locked + r.locked };
    },

    listEvents: async () => store.snapshot(),
    addEvents: async (drafts) => store.addDrafts(drafts),
    updateEvent: async (e) => store.update(e),
    deleteEvent: async (id) => store.remove(id),
    deleteOccurrence: async (id, start) => store.removeOccurrence(id, start),
    setPriority: async (id, p) => store.setPriority(id, p),
    undo: async () => store.undo(),
    setDone: async (id, done, occ) => store.setDone(id, done, occ),

    listGrades: async () => grades.snapshot(),
    saveCourse: async (c) => grades.saveCourse(c),
    deleteCourse: async (id) => grades.deleteCourse(id),
    applyGradeEntries: async (entries) => grades.applyEntries(entries),
    undoGrades: async () => grades.undo(),
    importSyllabus: (files, text) => importSyllabus(files, text, apiKey, grades.list(), new Date(), tz()),
    parseGrades: (text, files) => parseGrades(text, files, apiKey, grades.list()),
    onGradesChanged: (cb) => grades.onChange(cb),
    onEventsChanged: (cb) => store.onChange(cb),
    onFocusEvent: (cb) => {
      const off = on(listeners.focus, cb);
      if (tapped) cb(tapped);
      tapped = null;
      return off;
    },

    listResearch: async () => research.snapshot(),
    savePerson: async (o) => {
      try {
        research.savePerson(o);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: (err as Error).message };
      }
    },
    deletePerson: async (id) => research.deletePerson(id),
    undoResearch: async () => research.undo(),
    readResearch: async (text, files) => {
      const r = await readResearch(text, files, apiKey, research.list(), new Date());
      if (!r.ok) return r;
      if (!r.people.length) return { ok: false, error: r.message ?? "I didn't find a researcher in that." };
      return { ok: true, ...research.addInfo(r.people) };
    },
    addResearchSource: async () => ({ ok: false, message: 'Link the tracker in the computer app; the list reaches your phone through sync.' }),
    removeResearchSource: async () => undefined,
    syncResearch: async () => {
      await sync.syncNow();
      return { ok: true, message: 'Checked.' };
    },
    onResearchChanged: (cb) => research.onChange(cb),

    exportIcs: async () => notOnPhone('Calendar files'),
    importIcs: async () => notOnPhone('Calendar files'),

    getSettings: async () => publicSettings(),
    updateSettings: async (patch) => {
      const { hotkey: _h, launchAtLogin: _l, ...allowed } = patch;
      settings = { ...settings, ...allowed };
      writeFile('settings.json', JSON.stringify({ ...settings, sources: undefined }));
      reschedule();
      emitSettings();
      if (patch.googleClientId !== undefined || patch.googleClientSecret !== undefined) void sync.start();
      return { ok: true, settings: publicSettings() };
    },
    onSettingsChanged: (cb) => on(listeners.settings, cb),
    setApiKey: async (key) => {
      const k = key.trim();
      if (!/^sk-ant-[A-Za-z0-9_-]+$/.test(k)) return { ok: false, error: 'That does not look like an Anthropic API key (they start with "sk-ant-").' };
      await secureStore.set('anthropicApiKey', k);
      apiKey = k;
      emitSettings();
      return { ok: true };
    },
    clearApiKey: async () => {
      await secureStore.set('anthropicApiKey', null);
      apiKey = null;
      emitSettings();
      return { ok: true };
    },
    testApiKey: async () => (apiKey ? testKey(apiKey) : { ok: false, error: 'No key saved.' }),
    openRubric: async () => ({ ok: false, error: 'Edit the rubric in the computer app.' }),
    resetRubric: async () => ({ ok: true }),
    openDataFolder: async () => ({ ok: false, error: 'Not available on the phone.' }),

    syncStatus: async () => sync.getStatus(),
    syncConnect: async () => {
      void sync.connect();
      return { ok: true };
    },
    syncCancel: async () => sync.cancelConnect(),
    syncDisconnect: () => sync.disconnect(),
    syncSetPassword: (pw) => sync.setPassword(pw),
    syncStartOver: (pw) => sync.startOver(pw),
    syncNow: () => sync.syncNow(),
    onSyncStatus: (cb) => on(listeners.sync, cb),
    openUrl: async (url) => {
      if (Capacitor.isNativePlatform()) await Browser.open({ url });
      else window.open(url, '_blank', 'noopener');
      return { ok: true };
    },

    // Desktop-only quick-add window
    hideQuick: async () => undefined,
    quickHold: async () => undefined,
    resizeQuick: async () => undefined,
    openMain: async () => undefined,
    onQuickShown: () => () => undefined,

    onShared: (cb) => {
      if (!Capacitor.isNativePlatform()) return () => undefined;
      const take = () => void ShareTarget.take().then((r) => r.shared && cb(r.shared)).catch((e) => console.error(e));
      const handle = ShareTarget.addListener('shared', take);
      take(); // shared before the app was open
      return () => void handle.then((h) => h.remove());
    },
  };
  return api;
}
