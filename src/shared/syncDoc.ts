import type { CalEvent, Course } from './types';
import type { Outreach } from './research';

/**
 * Everything that syncs between devices, as one document.
 * Deleted items leave a "tombstone" (id -> deletion time) so a deletion on one device
 * isn't undone by the other device's older copy.
 */
export interface SyncDoc {
  version: 1;
  events: Record<string, CalEvent>;
  eventTombstones: Record<string, string>;
  courses: Record<string, Course>;
  courseTombstones: Record<string, string>;
  outreach: Record<string, Outreach>;
  outreachTombstones: Record<string, string>;
  /** Synced calendar items the user deleted (so Brightspace/Notion don't bring them back). */
  dismissed: string[];
}

export function emptyDoc(): SyncDoc {
  return { version: 1, events: {}, eventTombstones: {}, courses: {}, courseTombstones: {}, outreach: {}, outreachTombstones: {}, dismissed: [] };
}

const TOMBSTONE_DAYS = 120;

function mergeMaps<T extends { updatedAt: string }>(
  a: Record<string, T>,
  aDead: Record<string, string>,
  b: Record<string, T>,
  bDead: Record<string, string>,
  now: Date,
): { items: Record<string, T>; dead: Record<string, string> } {
  const items: Record<string, T> = {};
  const dead: Record<string, string> = {};
  const ids = new Set([...Object.keys(a), ...Object.keys(b), ...Object.keys(aDead), ...Object.keys(bDead)]);
  const cutoff = now.getTime() - TOMBSTONE_DAYS * 86_400_000;
  for (const id of ids) {
    const x = a[id];
    const y = b[id];
    // Newest version wins; on an exact tie prefer the larger JSON so the result is the same on both devices.
    let item: T | undefined = x && y ? (x.updatedAt > y.updatedAt ? x : y.updatedAt > x.updatedAt ? y : JSON.stringify(x) >= JSON.stringify(y) ? x : y) : (x ?? y);
    const deletedAt = [aDead[id], bDead[id]].filter(Boolean).sort().at(-1);
    if (deletedAt && item && deletedAt >= item.updatedAt) item = undefined;
    if (item) items[id] = item;
    else if (deletedAt && new Date(deletedAt).getTime() >= cutoff) dead[id] = deletedAt;
  }
  return { items, dead };
}

/** Merge two devices' data. Order-independent: merge(a, b) equals merge(b, a). */
export function mergeDocs(a: SyncDoc, b: SyncDoc, now: Date = new Date()): SyncDoc {
  const ev = mergeMaps(a.events, a.eventTombstones, b.events, b.eventTombstones, now);
  const co = mergeMaps(a.courses, a.courseTombstones, b.courses, b.courseTombstones, now);
  const re = mergeMaps(a.outreach, a.outreachTombstones, b.outreach, b.outreachTombstones, now);
  return {
    version: 1,
    events: ev.items,
    eventTombstones: ev.dead,
    courses: co.items,
    courseTombstones: co.dead,
    outreach: re.items,
    outreachTombstones: re.dead,
    dismissed: [...new Set([...a.dismissed, ...b.dismissed])].sort(),
  };
}

/** Stable serialization (sorted keys) so "did anything change?" is a string comparison. */
export function canonical(doc: SyncDoc): string {
  const sortObj = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(sortObj);
    if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, sortObj((v as Record<string, unknown>)[k])]));
    return v;
  };
  return JSON.stringify(sortObj(doc));
}

// ---------- end-to-end encryption (AES-GCM, key from your sync password) ----------

const enc = new TextEncoder();
const dec = new TextDecoder();
const b64 = (u: Uint8Array) => btoa(Array.from(u, (c) => String.fromCharCode(c)).join(''));
const unb64 = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)) as Uint8Array<ArrayBuffer>;

async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 310_000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** Encrypt the sync document so the file in Google Drive is unreadable without your password. */
export async function encryptDoc(doc: SyncDoc, password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(doc))));
  return JSON.stringify({ format: 'sayit-sync', v: 1, salt: b64(salt), iv: b64(iv), data: b64(data) });
}

export class WrongPasswordError extends Error {
  constructor() {
    super('The sync password is different from the one used on your other device.');
  }
}

export async function decryptDoc(text: string, password: string): Promise<SyncDoc> {
  const box = JSON.parse(text) as { format?: string; salt: string; iv: string; data: string };
  if (box.format !== 'sayit-sync') throw new Error('Not a Say It, Schedule It sync file.');
  const key = await deriveKey(password, unb64(box.salt));
  let plain: ArrayBuffer;
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, key, unb64(box.data));
  } catch {
    throw new WrongPasswordError();
  }
  const doc = JSON.parse(dec.decode(plain)) as SyncDoc;
  return { ...emptyDoc(), ...doc };
}
