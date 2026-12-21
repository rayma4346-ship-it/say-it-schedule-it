import { net } from 'electron';
import type { ResearchStore } from '../core/researchStore';
import { parseCsv, readNotionTracker, readTracker, sheetCsvUrl, type OutreachInfo, type ResearchSource } from '../shared/research';
import type { NotionPage } from '../shared/notion';
import type { SettingsStore } from './settings';

const EVERY_MS = 15 * 60_000;

/** Reads the trackers Duet keeps (a Google Sheet shared by link, or a Notion database) into the Research tab. */
export class ResearchSync {
  private timer: NodeJS.Timeout | undefined;
  private first: NodeJS.Timeout | undefined;
  private running = new Set<string>();

  constructor(
    private store: ResearchStore,
    private settings: SettingsStore,
    private deps: { queryNotion: (databaseId: string) => Promise<NotionPage[]>; onChanged: () => void },
  ) {}

  start(): void {
    this.first = setTimeout(() => void this.syncAll(), 6_000);
    this.timer = setInterval(() => void this.syncAll(), EVERY_MS);
  }

  stop(): void {
    clearTimeout(this.first);
    clearInterval(this.timer);
  }

  sources(): ResearchSource[] {
    return this.settings.get().researchSources ?? [];
  }

  private patch(id: string, p: Partial<ResearchSource>): void {
    this.settings.update({ researchSources: this.sources().map((s) => (s.id === id ? { ...s, ...p } : s)) });
    this.deps.onChanged();
  }

  async add(source: Omit<ResearchSource, 'id'>): Promise<{ ok: boolean; message: string }> {
    const same = (s: ResearchSource) => (source.type === 'sheet' ? !!s.url && sheetCsvUrl(s.url) === sheetCsvUrl(source.url!) : s.notionDatabaseId === source.notionDatabaseId);
    try {
      if (this.sources().some(same)) return { ok: false, message: 'That tracker is already linked.' };
    } catch (err) {
      return { ok: false, message: (err as Error).message };
    }
    const id = globalThis.crypto.randomUUID().slice(0, 8);
    this.settings.update({ researchSources: [...this.sources(), { ...source, id }] });
    const r = await this.syncOne(id);
    if (!r.ok) this.settings.update({ researchSources: this.sources().filter((s) => s.id !== id) });
    this.deps.onChanged();
    return r;
  }

  remove(id: string): void {
    this.settings.update({ researchSources: this.sources().filter((s) => s.id !== id) });
    this.store.forgetSource(id);
    this.deps.onChanged();
  }

  async syncAll(): Promise<{ ok: boolean; message: string }> {
    const results = [];
    for (const s of this.sources()) results.push(await this.syncOne(s.id));
    return results.find((r) => !r.ok) ?? results.at(-1) ?? { ok: false, message: 'Link a tracker first.' };
  }

  async syncOne(id: string): Promise<{ ok: boolean; message: string }> {
    const source = this.sources().find((s) => s.id === id);
    if (!source) return { ok: false, message: 'Unknown tracker.' };
    if (this.running.has(id)) return { ok: true, message: 'Already checking.' };
    if (!net.isOnline()) return { ok: false, message: "You're offline." };
    this.running.add(id);
    try {
      const rows = source.type === 'sheet' ? await this.readSheet(source.url ?? '') : readNotionTracker(await this.deps.queryNotion(source.notionDatabaseId ?? ''));
      // Unlinked while we were reading it: don't bring anything back.
      if (!this.sources().some((s) => s.id === id)) return { ok: false, message: 'Unknown tracker.' };
      const r = this.store.applyTracker(rows, id);
      this.patch(id, { lastSync: new Date().toISOString(), lastError: null, lastCount: rows.length });
      const parts = [r.added && `${r.added} new`, r.updated && `${r.updated} updated`, r.removed && `${r.removed} removed`].filter(Boolean);
      return { ok: true, message: parts.length ? `${source.name}: ${parts.join(', ')}` : 'Up to date' };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.patch(id, { lastError: message });
      return { ok: false, message };
    } finally {
      this.running.delete(id);
    }
  }

  private async readSheet(link: string): Promise<OutreachInfo[]> {
    const res = await net.fetch(sheetCsvUrl(link), { signal: AbortSignal.timeout(30_000), credentials: 'omit' });
    const text = await res.text();
    // A private sheet answers with Google's sign-in page.
    if (res.status === 401 || res.status === 403 || /^\s*<(!doctype|html)/i.test(text)) throw new Error("The app can't open that sheet. In Google Sheets choose Share, then set General access to “Anyone with the link”.");
    if (res.status === 404) throw new Error('Google says that sheet doesn\'t exist. Check the link.');
    if (!res.ok) throw new Error(`Google answered ${res.status}. It will try again later.`);
    if (text.length > 5_000_000) throw new Error('That sheet is too large.');
    return readTracker(parseCsv(text));
  }
}
