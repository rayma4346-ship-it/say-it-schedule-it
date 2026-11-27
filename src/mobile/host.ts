import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { SecureStoragePlugin } from 'capacitor-secure-storage-plugin';
import { LocalNotifications } from '@capacitor/local-notifications';
import { computeReminders, reminderBody } from '../shared/reminders';
import { PRIORITY_META } from '../shared/priority';
import type { CalEvent, Settings } from '../shared/types';

/** Phone-side storage, secrets and notifications (Capacitor plugins). */

export async function readFile(name: string): Promise<string | null> {
  try {
    const r = await Filesystem.readFile({ path: name, directory: Directory.Data, encoding: Encoding.UTF8 });
    return typeof r.data === 'string' ? r.data : null;
  } catch {
    return null;
  }
}

export async function readJsonFile<T>(name: string): Promise<T | null> {
  const text = await readFile(name);
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

/** Writes are queued per file so they land in order; the last write always wins. */
const pending = new Map<string, string>();
const writing = new Set<string>();
export function writeFile(name: string, data: string): void {
  pending.set(name, data);
  if (writing.has(name)) return;
  writing.add(name);
  void (async () => {
    try {
      while (pending.has(name)) {
        const d = pending.get(name)!;
        pending.delete(name);
        await Filesystem.writeFile({ path: `${name}.tmp`, data: d, directory: Directory.Data, encoding: Encoding.UTF8 });
        await Filesystem.rename({ from: `${name}.tmp`, to: name, directory: Directory.Data, toDirectory: Directory.Data });
      }
    } catch (err) {
      console.error('save failed', name, err);
    } finally {
      writing.delete(name);
    }
  })();
}

/** Secrets (API key, Google token, sync password) live in the Android Keystore-backed secure storage. */
export const secureStore = {
  async get(key: string): Promise<string | null> {
    try {
      return (await SecureStoragePlugin.get({ key })).value || null;
    } catch {
      return null;
    }
  },
  async set(key: string, value: string | null): Promise<void> {
    if (value === null) {
      try {
        await SecureStoragePlugin.remove({ key });
      } catch {
        /* not there */
      }
      return;
    }
    await SecureStoragePlugin.set({ key, value });
  },
};

/** Android notification ids are 32-bit ints; derive a stable one from the reminder key. */
function idFor(key: string): number {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (Math.imul(31, h) + key.charCodeAt(i)) | 0;
  return Math.abs(h) % 2_000_000_000;
}

let notifyAllowed: boolean | null = null;

/**
 * Phones can't keep a background timer running, so reminders are handed to Android ahead of time:
 * everything due in the next 14 days, rescheduled whenever your events change or the app opens.
 */
export async function scheduleReminders(events: CalEvent[], settings: Settings): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  if (notifyAllowed === null) {
    const p = await LocalNotifications.checkPermissions();
    notifyAllowed = p.display === 'granted' || (await LocalNotifications.requestPermissions()).display === 'granted';
  }
  if (!notifyAllowed) return;
  const pendingList = await LocalNotifications.getPending();
  if (pendingList.notifications.length) await LocalNotifications.cancel({ notifications: pendingList.notifications.map((n) => ({ id: n.id })) });
  if (!settings.notificationsEnabled) return;
  const now = new Date();
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const reminders = computeReminders(events, settings, now, new Date(now.getTime() + 14 * 86_400_000)).slice(0, 60);
  if (!reminders.length) return;
  await LocalNotifications.schedule({
    notifications: reminders.map((r) => ({
      id: idFor(r.key),
      title: `${PRIORITY_META[r.priority].icon} ${r.priority} · ${r.title}`,
      body: reminderBody(r, tz, new Date(r.fireAt)),
      schedule: { at: new Date(r.fireAt), allowWhileIdle: true },
      extra: { eventId: r.eventId, start: r.occurrenceStart },
    })),
  });
}
