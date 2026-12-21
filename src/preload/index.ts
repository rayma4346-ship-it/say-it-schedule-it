import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { Attachment, CalEvent, ChatEvent, Course, DraftEvent, EventsSnapshot, GradeEntryProposal, NotionDatabaseInfo, ParseResult, Priority, PublicSettings, Settings, SharedContent, SyllabusImport, SyncStatus } from '../shared/types';
import type { Outreach } from '../shared/research';
import type { ResearchSnapshot } from '../core/researchStore';

type GradesSnapshot = { courses: Course[]; undoLabel: string | null };
type GradeEntry = { courseId: string; categoryId: string; itemId: string | null; itemName: string; score: number; outOf: number };

type Result<T = object> = ({ ok: true } & T) | { ok: false; error?: string; canceled?: boolean; warnings?: string[] };

function on<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_e: IpcRendererEvent, payload: T) => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

/** The only surface the renderer gets. No Node, no raw ipcRenderer, no API key. */
const api = {
  parse: (text: string, files: Attachment[] = []): Promise<ParseResult> => ipcRenderer.invoke('ai:parse', text, files),

  chatSend: (text: string, files: Attachment[] = []): Promise<void> => ipcRenderer.invoke('chat:send', text, files),
  chatStop: (): Promise<void> => ipcRenderer.invoke('chat:stop'),
  chatReset: (): Promise<void> => ipcRenderer.invoke('chat:reset'),
  chatNote: (proposalId: string, outcome: 'applied' | 'dismissed'): Promise<void> => ipcRenderer.invoke('chat:note', proposalId, outcome),
  onChatEvent: (cb: (e: ChatEvent) => void) => on('chat:event', cb),
  applyProposal: (adds: DraftEvent[], updates: CalEvent[], deleteIds: string[], label: string): Promise<EventsSnapshot> =>
    ipcRenderer.invoke('events:applyProposal', adds, updates, deleteIds, label),

  addIcsSource: (name: string, url: string): Promise<Result<{ message: string }>> => ipcRenderer.invoke('sources:addIcs', name, url),
  addNotionSource: (databaseId: string, name: string): Promise<Result<{ message: string }>> => ipcRenderer.invoke('sources:addNotion', databaseId, name),
  removeSource: (id: string): Promise<Result> => ipcRenderer.invoke('sources:remove', id),
  syncSources: (id: string | null): Promise<{ ok: boolean; message: string }> => ipcRenderer.invoke('sources:sync', id),
  setNotionToken: (token: string): Promise<Result> => ipcRenderer.invoke('notion:setToken', token),
  clearNotionToken: (): Promise<Result> => ipcRenderer.invoke('notion:clearToken'),
  listNotionDatabases: (): Promise<Result<{ databases: NotionDatabaseInfo[] }>> => ipcRenderer.invoke('notion:listDatabases'),
  reassess: (): Promise<Result<{ changed: number; locked: number }>> => ipcRenderer.invoke('ai:reassess'),

  listEvents: (): Promise<EventsSnapshot> => ipcRenderer.invoke('events:list'),
  addEvents: (drafts: DraftEvent[]): Promise<EventsSnapshot> => ipcRenderer.invoke('events:add', drafts),
  updateEvent: (e: CalEvent): Promise<EventsSnapshot> => ipcRenderer.invoke('events:update', e),
  deleteEvent: (id: string): Promise<EventsSnapshot> => ipcRenderer.invoke('events:delete', id),
  deleteOccurrence: (id: string, start: string): Promise<EventsSnapshot> => ipcRenderer.invoke('events:deleteOccurrence', id, start),
  setPriority: (id: string, p: Priority): Promise<EventsSnapshot> => ipcRenderer.invoke('events:setPriority', id, p),
  undo: (): Promise<EventsSnapshot> => ipcRenderer.invoke('events:undo'),
  setDone: (id: string, done: boolean, occurrenceStart?: string): Promise<EventsSnapshot> => ipcRenderer.invoke('events:setDone', id, done, occurrenceStart ?? null),

  listGrades: (): Promise<GradesSnapshot> => ipcRenderer.invoke('grades:list'),
  saveCourse: (c: Course): Promise<GradesSnapshot> => ipcRenderer.invoke('grades:saveCourse', c),
  deleteCourse: (id: string): Promise<GradesSnapshot> => ipcRenderer.invoke('grades:deleteCourse', id),
  applyGradeEntries: (entries: GradeEntry[]): Promise<GradesSnapshot> => ipcRenderer.invoke('grades:applyEntries', entries),
  undoGrades: (): Promise<GradesSnapshot> => ipcRenderer.invoke('grades:undo'),
  importSyllabus: (files: Attachment[], text: string): Promise<Result<SyllabusImport>> => ipcRenderer.invoke('grades:importSyllabus', files, text),
  parseGrades: (text: string, files: Attachment[]): Promise<Result<{ entries: GradeEntryProposal[]; message: string | null }>> => ipcRenderer.invoke('grades:parse', text, files),
  onGradesChanged: (cb: (s: GradesSnapshot) => void) => on('grades:changed', cb),
  onEventsChanged: (cb: (s: EventsSnapshot) => void) => on('events:changed', cb),
  onFocusEvent: (cb: (p: { eventId: string; start: string }) => void) => on('focus-event', cb),

  listResearch: (): Promise<ResearchSnapshot> => ipcRenderer.invoke('research:list'),
  savePerson: (o: Outreach): Promise<Result> => ipcRenderer.invoke('research:save', o),
  deletePerson: (id: string): Promise<ResearchSnapshot> => ipcRenderer.invoke('research:delete', id),
  undoResearch: (): Promise<ResearchSnapshot> => ipcRenderer.invoke('research:undo'),
  /** Read a message from Duet (or a note, or a screenshot) and add what it says. */
  readResearch: (text: string, files: Attachment[]): Promise<Result<{ added: number; updated: number }>> => ipcRenderer.invoke('research:read', text, files),
  addResearchSource: (s: { type: 'sheet' | 'notion'; name: string; target: string }): Promise<{ ok: boolean; message: string }> => ipcRenderer.invoke('research:addSource', s),
  removeResearchSource: (id: string): Promise<void> => ipcRenderer.invoke('research:removeSource', id),
  syncResearch: (): Promise<{ ok: boolean; message: string }> => ipcRenderer.invoke('research:sync'),
  onResearchChanged: (cb: (s: ResearchSnapshot) => void) => on('research:changed', cb),

  exportIcs: (): Promise<Result<{ path: string; count: number }>> => ipcRenderer.invoke('ics:export'),
  importIcs: (): Promise<Result<{ added: number; updated: number; skipped: number; warnings: string[] }>> => ipcRenderer.invoke('ics:import'),

  getSettings: (): Promise<PublicSettings> => ipcRenderer.invoke('settings:get'),
  updateSettings: (patch: Partial<Settings>): Promise<{ ok: boolean; error?: string; settings: PublicSettings }> => ipcRenderer.invoke('settings:update', patch),
  onSettingsChanged: (cb: (s: PublicSettings) => void) => on('settings:changed', cb),
  setApiKey: (key: string): Promise<Result> => ipcRenderer.invoke('apikey:set', key),
  clearApiKey: (): Promise<Result> => ipcRenderer.invoke('apikey:clear'),
  testApiKey: (): Promise<Result> => ipcRenderer.invoke('apikey:test'),
  openRubric: (): Promise<Result> => ipcRenderer.invoke('rubric:open'),
  resetRubric: (): Promise<Result> => ipcRenderer.invoke('rubric:reset'),
  openDataFolder: (): Promise<Result> => ipcRenderer.invoke('data:open'),

  syncStatus: (): Promise<SyncStatus> => ipcRenderer.invoke('sync:status'),
  syncConnect: (): Promise<unknown> => ipcRenderer.invoke('sync:connect'),
  syncCancel: (): Promise<void> => ipcRenderer.invoke('sync:cancel'),
  syncDisconnect: (): Promise<void> => ipcRenderer.invoke('sync:disconnect'),
  syncSetPassword: (pw: string): Promise<void> => ipcRenderer.invoke('sync:setPassword', pw),
  syncStartOver: (pw: string): Promise<void> => ipcRenderer.invoke('sync:startOver', pw),
  syncNow: (): Promise<void> => ipcRenderer.invoke('sync:now'),
  onSyncStatus: (cb: (s: SyncStatus) => void) => on('sync:status', cb),
  openUrl: (url: string): Promise<unknown> => ipcRenderer.invoke('app:openUrl', url),

  hideQuick: (): Promise<void> => ipcRenderer.invoke('quick:hide'),
  quickHold: (): Promise<void> => ipcRenderer.invoke('quick:hold'),
  resizeQuick: (h: number): Promise<void> => ipcRenderer.invoke('quick:resize', h),
  openMain: (): Promise<void> => ipcRenderer.invoke('app:openMain'),
  onQuickShown: (cb: () => void) => on('quick:shown', cb),

  /** Android only: text or files shared from another app. Never fires on the desktop. */
  onShared: (_cb: (s: SharedContent) => void): (() => void) => () => undefined,
};

export type Api = typeof api;

contextBridge.exposeInMainWorld('api', api);
