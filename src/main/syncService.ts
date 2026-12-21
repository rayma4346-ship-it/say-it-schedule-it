import { app, net, Notification, powerMonitor } from 'electron';
import type { CalEvent, CalendarSource, Course, NotionDatabaseInfo } from '../shared/types';
import { importIcs } from '../shared/ics';
import { normalizeFeedUrl, planSync, prepareIncoming } from '../shared/sync';
import { databaseTitle, notionPageToEvent, pickDateProperty, type NotionDatabase, type NotionPage } from '../shared/notion';
import { reassessPriorities } from '../core/ai';
import type { EventStore } from '../core/store';
import type { SettingsStore } from './settings';
import type { SecretStore } from './secrets';
import { iconPath } from './paths';

const SYNC_EVERY_MS = 60 * 60_000;
const MAX_FEED_BYTES = 15 * 1024 * 1024;
// SIS_NOTION_API_BASE lets the development build point at a test server; ignored in the installed app.
const NOTION_API = (!app.isPackaged && process.env.SIS_NOTION_API_BASE) || 'https://api.notion.com/v1';
// A stable, widely supported Notion API version (works with standard single-source databases).
const NOTION_VERSION = '2022-06-28';

async function fetchText(url: string, init: RequestInit = {}): Promise<string> {
  const res = await net.fetch(url, { ...init, signal: AbortSignal.timeout(30_000), headers: { 'User-Agent': 'SayItScheduleIt/1.1', ...(init.headers ?? {}) } });
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) throw new Error(`Access denied (${res.status}). The link or key may have expired.`);
    if (res.status === 404) throw new Error('Not found (404). Check the link.');
    throw new Error(`The server answered ${res.status}.`);
  }
  const text = await res.text();
  if (text.length > MAX_FEED_BYTES) throw new Error('That calendar is too large (over 15 MB).');
  return text;
}

export class SyncService {
  private timer: NodeJS.Timeout | undefined;
  private running = new Set<string>();

  constructor(
    private store: EventStore,
    private settings: SettingsStore,
    private notionToken: SecretStore,
    private deps: { apiKey: () => string | null; rubric: () => string; courses: () => Course[]; onChanged: () => void; onNotificationClick: () => void },
  ) {}

  start(): void {
    setTimeout(() => void this.syncAll(), 8_000);
    this.timer = setInterval(() => void this.syncAll(), SYNC_EVERY_MS);
    powerMonitor.on('resume', () => setTimeout(() => void this.syncAll(), 15_000));
  }

  stop(): void {
    clearInterval(this.timer);
  }

  async syncAll(): Promise<void> {
    for (const s of this.settings.get().sources) if (s.enabled) await this.syncOne(s.id, false);
  }

  private updateSource(id: string, patch: Partial<CalendarSource>): void {
    const sources = this.settings.get().sources.map((s) => (s.id === id ? { ...s, ...patch } : s));
    this.settings.update({ sources });
    this.deps.onChanged();
  }

  /** Fetch one source and merge it. Returns a short human summary. */
  async syncOne(id: string, manual: boolean): Promise<{ ok: boolean; message: string }> {
    const source = this.settings.get().sources.find((s) => s.id === id);
    if (!source) return { ok: false, message: 'Unknown calendar.' };
    if (this.running.has(id)) return { ok: true, message: 'Already syncing.' };
    if (!net.isOnline()) return { ok: false, message: "You're offline." };
    this.running.add(id);
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    try {
      const raw = source.type === 'ics' ? await this.fetchIcs(source, tz) : await this.fetchNotion(source, tz);
      const incoming = prepareIncoming(raw, source);
      const now = new Date();
      const plan = planSync(this.store.list(), incoming, source.id, this.store.dismissedIds(), now);
      if (plan.adds.length) await this.prioritize(plan.adds, tz);
      this.store.applySync(plan.adds, plan.updates, plan.removeIds);
      this.updateSource(id, { lastSync: now.toISOString(), lastError: null, lastCount: incoming.length });
      const parts = [plan.adds.length && `${plan.adds.length} new`, plan.updates.length && `${plan.updates.length} updated`, plan.removeIds.length && `${plan.removeIds.length} removed`].filter(Boolean);
      const message = parts.length ? parts.join(', ') : 'No changes';
      if (parts.length && this.settings.get().notificationsEnabled && Notification.isSupported()) {
        const titles = plan.adds.slice(0, 3).map((e) => `• ${e.title}`).join('\n');
        const n = new Notification({ title: `${source.name}: ${message}`, body: titles || 'Your calendar was updated.', icon: iconPath('icon.png') });
        n.on('click', this.deps.onNotificationClick);
        n.show();
      }
      return { ok: true, message: `${source.name}: ${message}` };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.updateSource(id, { lastError: message });
      return { ok: false, message: `${source.name}: ${message}` };
    } finally {
      this.running.delete(id);
      void manual;
    }
  }

  /** New items get AI priorities (deadlines/exams weighed by your rubric). Falls back to a simple rule offline. */
  private async prioritize(adds: CalEvent[], tz: string): Promise<void> {
    const key = this.deps.apiKey();
    if (!key) return;
    for (let i = 0; i < adds.length; i += 60) {
      const batch = adds.slice(i, i + 60);
      const r = await reassessPriorities(batch, key, this.deps.rubric(), new Date(), tz, this.deps.courses());
      if (!r.ok) return;
      const byId = new Map(r.data.items.map((x) => [x.id, x]));
      for (const e of batch) {
        const s = byId.get(e.id);
        if (s) {
          e.priority = s.priority;
          e.priorityReason = s.priorityReason;
        }
      }
    }
  }

  private async fetchIcs(source: CalendarSource, tz: string): Promise<CalEvent[]> {
    const text = await fetchText(normalizeFeedUrl(source.url ?? ''));
    if (!/BEGIN:VCALENDAR/i.test(text.slice(0, 2000))) throw new Error("That link didn't return a calendar file. Make sure you copied the calendar subscription link.");
    return importIcs(text, tz).events;
  }

  // ----- Notion -----

  private notionHeaders(): Record<string, string> {
    const token = this.notionToken.get();
    if (!token) throw new Error('Connect Notion in Settings first.');
    return { Authorization: `Bearer ${token}`, 'Notion-Version': NOTION_VERSION, 'Content-Type': 'application/json' };
  }

  private async notionPost<T>(path: string, body: unknown): Promise<T> {
    const text = await fetchText(`${NOTION_API}${path}`, { method: 'POST', headers: this.notionHeaders(), body: JSON.stringify(body) });
    return JSON.parse(text) as T;
  }

  private async notionGet<T>(path: string): Promise<T> {
    return JSON.parse(await fetchText(`${NOTION_API}${path}`, { headers: this.notionHeaders() })) as T;
  }

  /** Databases the integration has been given access to. */
  async listNotionDatabases(): Promise<NotionDatabaseInfo[]> {
    const out: NotionDatabaseInfo[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 5; page++) {
      const r = await this.notionPost<{ results: NotionDatabase[]; has_more: boolean; next_cursor: string | null }>('/search', {
        filter: { property: 'object', value: 'database' },
        page_size: 100,
        ...(cursor ? { start_cursor: cursor } : {}),
      });
      for (const db of r.results) out.push({ id: db.id, title: databaseTitle(db), dateProperty: pickDateProperty(db.properties) });
      if (!r.has_more || !r.next_cursor) break;
      cursor = r.next_cursor;
    }
    return out;
  }

  private async fetchNotion(source: CalendarSource, tz: string): Promise<CalEvent[]> {
    const dbId = source.notionDatabaseId ?? '';
    const db = await this.notionGet<NotionDatabase>(`/databases/${encodeURIComponent(dbId)}`);
    const dateProp = pickDateProperty(db.properties);
    if (!dateProp) throw new Error(`"${databaseTitle(db)}" has no date property.`);
    const nowIso = new Date().toISOString();
    const pages = await this.queryNotion(dbId, { property: dateProp, date: { is_not_empty: true } });
    return pages.map((p) => notionPageToEvent(p, dateProp, source, tz, nowIso)).filter((e): e is CalEvent => !!e);
  }

  /** Every page of a database (up to 2,000). */
  async queryNotion(databaseId: string, filter?: object): Promise<NotionPage[]> {
    const out: NotionPage[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 20; page++) {
      const r = await this.notionPost<{ results: NotionPage[]; has_more: boolean; next_cursor: string | null }>(`/databases/${encodeURIComponent(databaseId)}/query`, {
        page_size: 100,
        ...(filter ? { filter } : {}),
        ...(cursor ? { start_cursor: cursor } : {}),
      });
      out.push(...r.results);
      if (!r.has_more || !r.next_cursor) break;
      cursor = r.next_cursor;
    }
    return out;
  }

  /** Check a Notion key works before saving it. */
  async testNotion(): Promise<void> {
    await this.notionGet('/users/me');
  }
}
