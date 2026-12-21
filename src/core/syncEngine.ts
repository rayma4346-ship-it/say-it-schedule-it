import { canonical, decryptDoc, emptyDoc, encryptDoc, mergeDocs, WrongPasswordError, type SyncDoc } from '../shared/syncDoc';
import type { EventStore } from './store';
import type { GradeStore } from './gradeStore';
import type { ResearchStore } from './researchStore';
import { platform } from './platform';

/**
 * Keeps this device and your other devices in sync through ONE encrypted file in your own
 * Google Drive ("say-it-schedule-it.sync" in My Drive). The app can only see files it created.
 *
 * Sign-in uses Google's device flow: the app shows a short code, you enter it at google.com/device.
 * Scope: drive.file (non-sensitive). Google refuses drive.appdata for the device flow ("Invalid device flow scope").
 */

export type SyncState =
  | 'off'
  /** Google signed us out (every 7 days while the Google project is in Testing mode). */
  | 'expired' | 'connecting' | 'needs-password' | 'wrong-password' | 'syncing' | 'ok' | 'offline' | 'error' | 'not-configured';

export interface SyncStatus {
  state: SyncState;
  lastSync: string | null;
  error: string | null;
  /** While connecting: the code to enter and where. */
  userCode: string | null;
  verificationUrl: string | null;
  account: string | null;
}

export interface SyncSecrets {
  get(key: 'googleRefreshToken' | 'syncPassword' | 'googleAccount'): Promise<string | null>;
  set(key: 'googleRefreshToken' | 'syncPassword' | 'googleAccount', value: string | null): Promise<void>;
}

export interface SyncHostDeps {
  events: EventStore;
  grades: GradeStore;
  research: ResearchStore;
  secrets: SyncSecrets;
  google: () => { clientId: string; clientSecret: string } | null;
  onStatus: (s: SyncStatus) => void;
  /** Overridable for tests. */
  endpoints?: Partial<typeof GOOGLE>;
}

const GOOGLE = {
  deviceCode: 'https://oauth2.googleapis.com/device/code',
  token: 'https://oauth2.googleapis.com/token',
  revoke: 'https://oauth2.googleapis.com/revoke',
  files: 'https://www.googleapis.com/drive/v3/files',
  upload: 'https://www.googleapis.com/upload/drive/v3/files',
  about: 'https://www.googleapis.com/drive/v3/about',
};
/**
 * Google's older addresses for the same sign-in steps. Used when the main one can't be reached
 * (some phones/networks block oauth2.googleapis.com but allow these).
 */
const FALLBACK: Record<string, string> = {
  [GOOGLE.deviceCode]: 'https://accounts.google.com/o/oauth2/device/code',
  [GOOGLE.token]: 'https://www.googleapis.com/oauth2/v4/token',
};
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const FILE_NAME = 'say-it-schedule-it.sync';
const PERIOD_MS = 2 * 60_000;
const DEBOUNCE_MS = 4_000;

class HttpError extends Error {
  constructor(
    public status: number,
    public body: string,
  ) {
    super(`Google answered ${status}`);
  }
}

class SignedOutError extends Error {
  constructor() {
    super('Google signed this device out. Reconnect to keep syncing.');
  }
}

export class SyncEngine {
  private status: SyncStatus = { state: 'off', lastSync: null, error: null, userCode: null, verificationUrl: null, account: null };
  private access: { token: string; expires: number } | null = null;
  private timer: ReturnType<typeof setInterval> | undefined;
  private debounce: ReturnType<typeof setTimeout> | undefined;
  private running: Promise<void> | null = null;
  private queued: Promise<void> | null = null;
  private applying = false;
  private connectAbort: { cancelled: boolean } | null = null;
  private wakePoll: (() => void) | null = null;
  private url: typeof GOOGLE;
  private unsubscribe: (() => void)[] = [];

  constructor(private deps: SyncHostDeps) {
    this.url = { ...GOOGLE, ...(deps.endpoints ?? {}) };
  }

  getStatus(): SyncStatus {
    return this.status;
  }

  private set(patch: Partial<SyncStatus>): void {
    this.status = { ...this.status, ...patch };
    this.deps.onStatus(this.status);
  }

  /** Start background syncing (on launch, every 2 minutes, and a few seconds after each change). */
  async start(): Promise<void> {
    this.stop(); // safe to call again (e.g. after signing in again): never two timers or two sets of listeners
    const token = await this.deps.secrets.get('googleRefreshToken');
    this.set({ account: await this.deps.secrets.get('googleAccount') });
    if (!this.deps.google()) return this.set({ state: 'not-configured' });
    if (!token) return this.set({ state: await this.signedOutState() });
    this.stop();
    const kick = () => {
      if (!this.applying) this.schedule();
    };
    this.unsubscribe = [this.deps.events.onChange(kick), this.deps.grades.onChange(kick), this.deps.research.onChange(kick)];
    this.timer = setInterval(() => void this.syncNow(), PERIOD_MS);
    void this.syncNow();
  }

  stop(): void {
    clearInterval(this.timer);
    this.timer = undefined;
    clearTimeout(this.debounce);
    for (const off of this.unsubscribe.splice(0)) off();
  }

  /** No Google token: either never connected / disconnected on purpose ('off'), or Google signed us out ('expired'). */
  private async signedOutState(): Promise<SyncState> {
    return (await this.deps.secrets.get('googleAccount')) ? 'expired' : 'off';
  }

  private schedule(): void {
    clearTimeout(this.debounce);
    this.debounce = setTimeout(() => void this.syncNow(), DEBOUNCE_MS);
  }

  // ---------- sign-in (device flow) ----------

  private async form(url: string, params: Record<string, string>): Promise<Record<string, unknown>> {
    try {
      return await this.formOnce(url, params);
    } catch (err) {
      const alt = FALLBACK[url];
      // Only on a network failure (no reply at all), never on an answer from Google.
      if (!alt || err instanceof HttpError) throw err;
      return this.formOnce(alt, params);
    }
  }

  private async formOnce(url: string, params: Record<string, string>): Promise<Record<string, unknown>> {
    let status: number, text: string;
    if (platform.postForm) ({ status, text } = await platform.postForm(url, params));
    else {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params).toString() });
      ({ status, text } = { status: res.status, text: await res.text() });
    }
    const res = { ok: status >= 200 && status < 300, status };
    let json: Record<string, unknown> = {};
    try {
      json = JSON.parse(text);
    } catch {
      /* not JSON */
    }
    if (!res.ok) throw Object.assign(new HttpError(res.status, text), { json });
    return json;
  }

  /** Shows a code; resolves when you've approved it at google.com/device (or it expires / is cancelled). */
  async connect(): Promise<void> {
    const g = this.deps.google();
    if (!g) return this.set({ state: 'not-configured', error: 'Google sign-in is not set up yet (see Settings).' });
    if (!platform.isOnline()) return this.set({ state: 'offline', error: "You're offline." });
    this.cancelConnect();
    const ticket = { cancelled: false };
    this.connectAbort = ticket;
    try {
      const dc = await this.form(this.url.deviceCode, { client_id: g.clientId, scope: SCOPE });
      const deviceCode = String(dc.device_code);
      let interval = Number(dc.interval ?? 5) * 1000;
      const expires = Date.now() + Number(dc.expires_in ?? 1800) * 1000;
      this.set({ state: 'connecting', error: null, userCode: String(dc.user_code), verificationUrl: String(dc.verification_url ?? 'https://www.google.com/device') });
      while (!ticket.cancelled && Date.now() < expires) {
        // Wait, but wake early when the app comes back to the foreground (see resumed()).
        await new Promise<void>((r) => {
          const t = setTimeout(r, interval);
          this.wakePoll = () => {
            clearTimeout(t);
            r();
          };
        });
        this.wakePoll = null;
        if (ticket.cancelled) return;
        try {
          const tok = await this.form(this.url.token, { client_id: g.clientId, client_secret: g.clientSecret, device_code: deviceCode, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' });
          await this.deps.secrets.set('googleRefreshToken', String(tok.refresh_token));
          this.access = { token: String(tok.access_token), expires: Date.now() + (Number(tok.expires_in ?? 3600) - 60) * 1000 };
          this.set({ userCode: null, verificationUrl: null });
          // Remember that this device is connected, so a later sign-out is recognised even if the name lookup fails.
          if (!(await this.deps.secrets.get('googleAccount'))) await this.deps.secrets.set('googleAccount', 'Google');
          this.connectAbort = null; // signed in: normal syncing may run again
          await this.fetchAccount(); // cosmetic; never throws
          if (!this.timer) await this.start();
          else void this.syncNow();
          return;
        } catch (err) {
          const code = (err as { json?: { error?: string } }).json?.error;
          if (code === 'authorization_pending') continue;
          if (code === 'slow_down') {
            interval += 5000;
            continue;
          }
          // No reply at all (e.g. Android cuts off network while the app is in the background
          // and you're entering the code in the browser): keep waiting and try again.
          if (!(err instanceof HttpError)) continue;
          if (code === 'access_denied') return this.set({ state: 'off', userCode: null, verificationUrl: null, error: 'Google sign-in was declined.' });
          throw err;
        }
      }
      if (!ticket.cancelled) this.set({ state: 'off', userCode: null, verificationUrl: null, error: 'The code expired. Click Connect to get a new one.' });
    } catch (err) {
      // The client ID isn't secret; showing its start helps tell which client the app is using.
      const which = err instanceof HttpError && /invalid_client/.test(err.body) ? ` [client ID used: ${g.clientId.slice(0, 12)}…, ${g.clientId.length} chars]` : '';
      this.set({ state: 'error', userCode: null, verificationUrl: null, error: describe(err) + which });
    } finally {
      if (this.connectAbort === ticket) this.connectAbort = null;
    }
  }

  /** The app came back to the foreground: check right away whether the code was approved. */
  resumed(): void {
    this.wakePoll?.();
  }

  cancelConnect(): void {
    if (this.connectAbort) this.connectAbort.cancelled = true;
    this.wakePoll?.();
    if (this.status.state === 'connecting') {
      this.set({ state: 'off', userCode: null, verificationUrl: null });
      void this.signedOutState().then((state) => this.status.state === 'off' && this.set({ state }));
    }
  }

  async disconnect(): Promise<void> {
    this.stop();
    this.timer = undefined;
    const token = await this.deps.secrets.get('googleRefreshToken');
    if (token) void fetch(`${this.url.revoke}?token=${encodeURIComponent(token)}`, { method: 'POST' }).catch(() => undefined);
    await this.deps.secrets.set('googleRefreshToken', null);
    await this.deps.secrets.set('googleAccount', null);
    this.access = null;
    this.set({ state: 'off', account: null, error: null, lastSync: null });
  }

  /**
   * Forgot the password? Delete the encrypted copy in Drive and start again from this device's data.
   * Your other device keeps its own data and merges it in once you enter the new password there.
   */
  async startOver(password: string): Promise<void> {
    try {
      const file = await this.findFile();
      if (file) await this.api(`${this.url.files}/${file.id}`, { method: 'DELETE' }, true);
    } catch (err) {
      return this.set({ state: 'error', error: describe(err) });
    }
    await this.setPassword(password);
  }

  async setPassword(password: string): Promise<void> {
    await this.deps.secrets.set('syncPassword', password);
    await this.syncNow();
  }

  private async fetchAccount(): Promise<void> {
    try {
      const about = (await this.api(`${this.url.about}?fields=user(emailAddress)`)) as { user?: { emailAddress?: string } };
      const email = about.user?.emailAddress;
      if (!email) return;
      await this.deps.secrets.set('googleAccount', email);
      this.set({ account: email });
    } catch {
      /* the account name is only for display */
    }
  }

  private async accessToken(): Promise<string> {
    if (this.access && Date.now() < this.access.expires) return this.access.token;
    const g = this.deps.google();
    const refresh = await this.deps.secrets.get('googleRefreshToken');
    if (!g || !refresh) throw new Error('Not connected to Google.');
    try {
      const tok = await this.form(this.url.token, { client_id: g.clientId, client_secret: g.clientSecret, refresh_token: refresh, grant_type: 'refresh_token' });
      this.access = { token: String(tok.access_token), expires: Date.now() + (Number(tok.expires_in ?? 3600) - 60) * 1000 };
      return this.access.token;
    } catch (err) {
      if ((err as { json?: { error?: string } }).json?.error === 'invalid_grant') {
        await this.deps.secrets.set('googleRefreshToken', null);
        throw new SignedOutError();
      }
      throw err;
    }
  }

  private async api(url: string, init: RequestInit = {}, raw = false): Promise<unknown> {
    const token = await this.accessToken();
    const res = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}` } });
    const text = await res.text();
    if (!res.ok) throw new HttpError(res.status, text);
    if (raw) return text;
    return text ? JSON.parse(text) : {};
  }

  // ---------- the sync itself ----------

  /** Sync now; if a sync is already running, run once more right after it (requests in the meantime share that one run). */
  syncNow(): Promise<void> {
    if (!this.running) {
      this.running = this.syncOnce().finally(() => (this.running = null));
      return this.running;
    }
    this.queued ??= this.running.then(() => {
      this.queued = null;
      return this.syncNow();
    });
    return this.queued;
  }

  private localDoc(): SyncDoc {
    const e = this.deps.events.exportSync();
    const g = this.deps.grades.exportSync();
    const r = this.deps.research.exportSync();
    return { ...emptyDoc(), events: e.events, eventTombstones: e.tombstones, dismissed: e.dismissed, courses: g.courses, courseTombstones: g.tombstones, outreach: r.people, outreachTombstones: r.tombstones };
  }

  private async findFile(): Promise<{ id: string; headRevisionId: string } | null> {
    const q = encodeURIComponent(`name = '${FILE_NAME}' and trashed = false`);
    const r = (await this.api(`${this.url.files}?spaces=drive&q=${q}&fields=files(id,headRevisionId,modifiedTime)&orderBy=modifiedTime desc`)) as { files?: { id: string; headRevisionId: string }[] };
    return r.files?.[0] ?? null;
  }

  private async syncOnce(): Promise<void> {
    if (this.connectAbort) return; // signing in: don't touch the status (it's showing the code)
    if (!(await this.deps.secrets.get('googleRefreshToken'))) return this.set({ state: await this.signedOutState() });
    const password = await this.deps.secrets.get('syncPassword');
    if (!password) return this.set({ state: 'needs-password' });
    if (!platform.isOnline()) return this.set({ state: 'offline' });
    this.set({ state: 'syncing', error: null });
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        const file = await this.findFile();
        let remote: SyncDoc | null = null;
        if (file) remote = await decryptDoc(String(await this.api(`${this.url.files}/${file.id}?alt=media`, {}, true)), password);
        const local = this.localDoc();
        const merged = remote ? mergeDocs(local, remote) : local;
        const mergedText = canonical(merged);

        if (!remote || canonical(remote) !== mergedText) {
          // Someone else may have written meanwhile: only overwrite the revision we merged with.
          if (file) {
            const latest = await this.findFile();
            if (latest && latest.headRevisionId !== file.headRevisionId) continue;
          }
          const body = await encryptDoc(merged, password);
          if (file) {
            await this.api(`${this.url.upload}/${file.id}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/octet-stream' }, body });
          } else {
            const boundary = `sayit${Math.random().toString(36).slice(2)}`;
            const multipart =
              `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: FILE_NAME, description: 'Encrypted sync data for Say It, Schedule It. Deleting it stops sync until the app creates a new one.' })}\r\n` +
              `--${boundary}\r\nContent-Type: application/octet-stream\r\n\r\n${body}\r\n--${boundary}--`;
            await this.api(`${this.url.upload}?uploadType=multipart`, { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body: multipart });
          }
        }
        if (canonical(local) !== mergedText) {
          // You may have changed something while we were talking to Google: merge with what's here *now*,
          // not with the copy from before the upload. (That change already scheduled another sync.)
          const latest = mergeDocs(this.localDoc(), merged);
          this.applying = true;
          try {
            this.deps.events.importSync(latest.events, latest.eventTombstones, latest.dismissed);
            this.deps.grades.importSync(latest.courses, latest.courseTombstones);
            this.deps.research.importSync(latest.outreach, latest.outreachTombstones);
          } finally {
            this.applying = false;
          }
        }
        return this.set({ state: 'ok', lastSync: new Date().toISOString(), error: null });
      }
      throw new Error('Your other device kept changing things while syncing. It will try again shortly.');
    } catch (err) {
      if (err instanceof WrongPasswordError) return this.set({ state: 'wrong-password', error: err.message });
      if (err instanceof SignedOutError) return this.set({ state: 'expired', error: null });
      this.set({ state: platform.isOnline() ? 'error' : 'offline', error: describe(err) });
    }
  }
}

/** Google's own error code and description, e.g. "unauthorized_client: Invalid client type." */
function googleSaid(body: string): string {
  try {
    const j = JSON.parse(body) as { error?: string | { message?: string; status?: string }; error_description?: string };
    if (typeof j.error === 'string') return [j.error, j.error_description].filter(Boolean).join(': ');
    if (j.error && typeof j.error === 'object') return [j.error.status, j.error.message].filter(Boolean).join(': ');
  } catch {
    /* not JSON */
  }
  return body.slice(0, 160);
}

function describe(err: unknown): string {
  if (err instanceof HttpError) return `${describeKnown(err)} (Google said: ${googleSaid(err.body)})`;
  return err instanceof Error ? err.message : String(err);
}

function describeKnown(err: HttpError): string {
  if (/invalid_client/.test(err.body)) return 'The Google client ID or secret is wrong (see the setup steps).';
  if (err.status === 401 || err.status === 403) {
    if (/accessNotConfigured|SERVICE_DISABLED|has not been used/i.test(err.body)) return 'The Google Drive API is not enabled in your Google Cloud project (see the setup steps).';
    return 'Google refused access. Try Disconnect, then Connect again.';
  }
  if (/invalid_scope/.test(err.body)) return 'Google refused the Drive permission this app asks for.';
  if (/restricted_client|unauthorized_client/.test(err.body)) return 'This Google client can\'t use this sign-in method. Make sure it was created as "TVs and Limited Input devices".';
  return err.message;
}
