import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SyncEngine, type SyncSecrets, type SyncStatus } from '../src/core/syncEngine';
import { EventStore } from '../src/core/store';
import { GradeStore } from '../src/core/gradeStore';
import { ResearchStore } from '../src/core/researchStore';
import { ev } from './helpers';

/** A tiny fake of the Google endpoints the engine uses, shared by two "devices". */
function fakeGoogle() {
  const files = new Map<string, { name: string; body: string; rev: number }>();
  let pendingPolls = 1;
  let nextId = 1;
  const calls: string[] = [];
  const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
  const fetchImpl = async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    calls.push(`${method} ${url.pathname}`);
    const body = typeof init.body === 'string' ? init.body : '';
    if (url.pathname === '/device/code') return json({ device_code: 'dev123', user_code: 'ABCD-EFGH', verification_url: 'https://www.google.com/device', expires_in: 60, interval: 0 });
    if (url.pathname === '/token') {
      const p = new URLSearchParams(body);
      if (p.get('client_secret') !== 'secret') return json({ error: 'invalid_client' }, 401);
      if (p.get('grant_type') === 'refresh_token') return json({ access_token: 'acc', expires_in: 3600 });
      if (pendingPolls-- > 0) return json({ error: 'authorization_pending' }, 428);
      return json({ access_token: 'acc', refresh_token: 'refresh-1', expires_in: 3600 });
    }
    if ((init.headers as Record<string, string>)?.Authorization !== 'Bearer acc') return json({ error: 'unauthorized' }, 401);
    if (url.pathname === '/drive/v3/about') return json({ user: { emailAddress: 'student@example.com' } });
    if (url.pathname === '/drive/v3/files' && method === 'GET') {
      expect(url.searchParams.get('spaces')).toBe('drive');
      return json({ files: [...files].map(([id, f]) => ({ id, headRevisionId: String(f.rev) })) });
    }
    const m = /^\/drive\/v3\/files\/(\w+)$/.exec(url.pathname);
    if (m && url.searchParams.get('alt') === 'media') return new Response(files.get(m[1])!.body);
    if (url.pathname === '/upload/drive/v3/files' && method === 'POST') {
      const boundary = /boundary=(\S+)/.exec((init.headers as Record<string, string>)['Content-Type'])![1];
      const parts = body.split(`--${boundary}`);
      const meta = JSON.parse(parts[1].split('\r\n\r\n')[1]);
      expect(meta.parents).toBeUndefined();
      const id = `f${nextId++}`;
      files.set(id, { name: meta.name, body: parts[2].split('\r\n\r\n')[1].replace(/\r\n$/, ''), rev: 1 });
      return json({ id });
    }
    const u = /^\/upload\/drive\/v3\/files\/(\w+)$/.exec(url.pathname);
    if (u && method === 'PATCH') {
      const f = files.get(u[1])!;
      files.set(u[1], { ...f, body, rev: f.rev + 1 });
      return json({ id: u[1] });
    }
    return json({ error: 'not found' }, 404);
  };
  return { fetchImpl, files, calls, resetPolls: () => (pendingPolls = 1) };
}

const endpoints = {
  deviceCode: 'https://g.test/device/code',
  token: 'https://g.test/token',
  revoke: 'https://g.test/revoke',
  files: 'https://g.test/drive/v3/files',
  upload: 'https://g.test/upload/drive/v3/files',
  about: 'https://g.test/drive/v3/about',
};

function device(name: string) {
  const secrets = new Map<string, string>();
  const s: SyncSecrets = { get: async (k) => secrets.get(k) ?? null, set: async (k, v) => void (v === null ? secrets.delete(k) : secrets.set(k, v)) };
  const events = new EventStore(null, () => undefined);
  const grades = new GradeStore(null, () => undefined);
  const research = new ResearchStore(null, () => undefined);
  const statuses: SyncStatus[] = [];
  const engine = new SyncEngine({ events, grades, research, secrets: s, google: () => ({ clientId: 'cid', clientSecret: 'secret' }), onStatus: (x) => statuses.push(x), endpoints });
  return { name, events, grades, research, engine, statuses, last: () => statuses.at(-1)! };
}

describe('SyncEngine with a fake Google Drive', () => {
  let g: ReturnType<typeof fakeGoogle>;
  beforeEach(() => {
    g = fakeGoogle();
    vi.stubGlobal('fetch', g.fetchImpl);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('connects with a code, asks for a password, and keeps two devices in sync', async () => {
    const pc = device('pc');
    pc.events.addDrafts([{ ...ev({ id: 'exam', title: 'Midterm' }), sourceText: '' }]);
    await pc.engine.connect();
    expect(pc.statuses.some((s) => s.state === 'connecting' && s.userCode === 'ABCD-EFGH')).toBe(true);
    expect(pc.last().account).toBe('student@example.com');
    await pc.engine.syncNow();
    expect(pc.last().state).toBe('needs-password');
    await pc.engine.setPassword('hunter22');
    expect(pc.last().state).toBe('ok');
    expect(g.files.size).toBe(1);
    expect([...g.files.values()][0].body).not.toContain('Midterm'); // encrypted

    // The phone signs in with the same password and receives the PC's data.
    g.resetPolls();
    const phone = device('phone');
    await phone.engine.connect();
    await phone.engine.setPassword('hunter22');
    expect(phone.last().state).toBe('ok');
    expect(phone.events.list().map((e) => e.title)).toEqual(['Midterm']);

    // Phone adds a deadline; PC deletes the midterm. After both sync, both agree.
    await new Promise((r) => setTimeout(r, 5));
    phone.events.addDrafts([{ ...ev({ id: 'essay', title: 'Essay due', kind: 'deadline' }), sourceText: '' }]);
    pc.events.remove('exam');
    await phone.engine.syncNow();
    await pc.engine.syncNow();
    await phone.engine.syncNow();
    expect(pc.events.list().map((e) => e.title)).toEqual(['Essay due']);
    expect(phone.events.list().map((e) => e.title)).toEqual(['Essay due']);

    // Grades sync too.
    phone.grades.saveCourse({ id: 'c1', code: 'BIOL 201', name: 'Cell Bio', categories: [], items: [], scale: [], target: 85, notes: '', createdAt: '2026-01-01', updatedAt: '' });
    await phone.engine.syncNow();
    await pc.engine.syncNow();
    expect(pc.grades.list().map((c) => c.code)).toEqual(['BIOL 201']);
    pc.engine.stop();
    phone.engine.stop();
  });

  it('a wrong password on the second device is reported, not overwritten', async () => {
    const pc = device('pc');
    await pc.engine.connect();
    await pc.engine.setPassword('right-password');
    const before = [...g.files.values()][0].body;
    g.resetPolls();
    const phone = device('phone');
    await phone.engine.connect();
    await phone.engine.setPassword('wrong-password');
    expect(phone.last().state).toBe('wrong-password');
    expect([...g.files.values()][0].body).toBe(before);
    pc.engine.stop();
    phone.engine.stop();
  });

  it('explains a bad client secret', async () => {
    const d = device('x');
    (d.engine as unknown as { deps: { google: () => unknown } }).deps.google = () => ({ clientId: 'cid', clientSecret: 'nope' });
    await d.engine.connect();
    expect(d.last().state).toBe('error');
    expect(d.last().error).toMatch(/client ID or secret/);
  });
});

describe('sign-in address fallback', () => {
  it('uses the older Google address when the main one cannot be reached', async () => {
    const seen: string[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL | Request) => {
      const u = String(input);
      seen.push(u);
      if (u.startsWith('https://oauth2.googleapis.com')) throw new TypeError('Unable to resolve host');
      return new Response(JSON.stringify({ device_code: 'd', user_code: 'U', verification_url: 'https://www.google.com/device', expires_in: 1, interval: 0 }), { status: 200 });
    }) as typeof fetch;
    try {
      const statuses: string[] = [];
      const eng = new SyncEngine({
        events: { exportSync: () => ({ events: [], tombstones: {}, dismissed: [] }), importSync: () => undefined } as never,
        grades: { exportSync: () => ({ courses: [], tombstones: {} }), importSync: () => undefined } as never,
        research: { exportSync: () => ({ people: {}, tombstones: {} }), importSync: () => undefined } as never,
        secrets: { get: async () => null, set: async () => undefined },
        google: () => ({ clientId: 'id', clientSecret: 's' }),
        onStatus: (st) => statuses.push(st.state),
      });
      const p = eng.connect();
      await new Promise((r) => setTimeout(r, 20));
      eng.cancelConnect();
      await p.catch(() => undefined);
      expect(seen[0]).toBe('https://oauth2.googleapis.com/device/code');
      expect(seen[1]).toBe('https://accounts.google.com/o/oauth2/device/code');
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

describe('sign-in while the app is in the background', () => {
  it('keeps waiting through network failures, and a resume does not hide the code', async () => {
    let tokenCalls = 0;
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL | Request) => {
      const u = String(input);
      if (u.includes('/device/code')) return new Response(JSON.stringify({ device_code: 'd', user_code: 'CODE-1', verification_url: 'https://www.google.com/device', expires_in: 60, interval: 0 }), { status: 200 });
      if (u.includes('/token')) {
        tokenCalls++;
        throw new TypeError('Unable to resolve host "oauth2.googleapis.com"'); // backgrounded: no network
      }
      throw new TypeError('offline');
    }) as typeof fetch;
    try {
      const states: SyncStatus[] = [];
      const eng = new SyncEngine({
        events: new EventStore(null, () => undefined),
        grades: new GradeStore(null, () => undefined),
        research: new ResearchStore(null, () => undefined),
        secrets: { get: async () => null, set: async () => undefined },
        google: () => ({ clientId: 'id', clientSecret: 's' }),
        onStatus: (st) => states.push({ ...st }),
      });
      const p = eng.connect();
      await new Promise((r) => setTimeout(r, 30));
      eng.resumed();
      await eng.syncNow();
      await new Promise((r) => setTimeout(r, 10));
      const last = states[states.length - 1];
      expect(tokenCalls).toBeGreaterThan(1);
      expect(last.state).toBe('connecting');
      expect(last.userCode).toBe('CODE-1');
      eng.cancelConnect();
      await p;
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

describe('sync robustness', () => {
  let g: ReturnType<typeof fakeGoogle>;
  beforeEach(() => {
    g = fakeGoogle();
    vi.stubGlobal('fetch', g.fetchImpl);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('keeps an edit made while a sync is talking to Google', async () => {
    const pc = device('pc');
    pc.events.addDrafts([{ ...ev({ id: 'a', title: 'From PC' }), sourceText: '' }]);
    await pc.engine.connect();
    await pc.engine.setPassword('hunter22');
    g.resetPolls();
    const phone = device('phone');
    await phone.engine.connect();
    let added = false;
    vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
      if (!added && String(input).includes('alt=media')) {
        added = true;
        setTimeout(() => phone.events.addDrafts([{ ...ev({ id: 'b', title: 'Typed mid-sync' }), sourceText: '' }]), 0);
        await new Promise((r) => setTimeout(r, 10));
      }
      const res = await g.fetchImpl(input, init);
      return res;
    });
    // The edit lands after the local copy was taken, before the merged copy is applied.
    const orig = phone.engine as unknown as { localDoc: () => unknown };
    const real = orig.localDoc.bind(phone.engine);
    let first = true;
    orig.localDoc = () => {
      const d = structuredClone(real());
      if (first) {
        first = false;
        phone.events.addDrafts([{ ...ev({ id: 'c', title: 'Typed during upload' }), sourceText: '' }]);
      }
      return d;
    };
    await phone.engine.setPassword('hunter22');
    expect(phone.last().state).toBe('ok');
    expect(phone.events.list().map((e) => e.title).sort()).toEqual(['From PC', 'Typed during upload', 'Typed mid-sync']);
    pc.engine.stop();
    phone.engine.stop();
  });

  it('says so when Google signs the device out, and reconnecting resumes', async () => {
    const d = device('pc');
    await d.engine.connect();
    await d.engine.setPassword('hunter22');
    expect(d.last().state).toBe('ok');
    (d.engine as unknown as { access: null }).access = null;
    vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) =>
      String(input).endsWith('/token') ? new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 }) : g.fetchImpl(input, init),
    );
    await d.engine.syncNow();
    expect(d.last().state).toBe('expired');
    await d.engine.syncNow();
    expect(d.last().state).toBe('expired');
    vi.stubGlobal('fetch', g.fetchImpl);
    g.resetPolls();
    await d.engine.connect();
    await d.engine.syncNow();
    expect(d.last().state).toBe('ok');
    await d.engine.disconnect();
    await d.engine.syncNow();
    expect(d.last().state).toBe('off');
  });
});
