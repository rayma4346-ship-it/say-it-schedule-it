import path from 'node:path';
import { Notification, powerMonitor } from 'electron';
import { dueReminders, pruneFired, reminderBody, type Reminder } from '../shared/reminders';
import { PRIORITY_META } from '../shared/priority';
import { atomicWrite, readJson } from './fsutil';
import type { EventStore } from '../core/store';
import type { SettingsStore } from './settings';
import { iconPath } from './paths';

const TICK_MS = 30_000;

/**
 * Runs in the main process, so reminders fire whenever the app is running
 * (including when the window is closed to the tray).
 */
export class ReminderService {
  private fired: Set<string>;
  private file: string;
  private timer: NodeJS.Timeout | undefined;
  // Keep references so notifications aren't garbage-collected before they're clicked (Windows).
  private live = new Set<Notification>();

  constructor(
    dir: string,
    private store: EventStore,
    private settings: SettingsStore,
    private onClick: (r: Reminder) => void,
  ) {
    this.file = path.join(dir, 'reminders-state.json');
    this.fired = new Set(readJson<{ fired: string[] }>(this.file, { fired: [] }).value.fired ?? []);
  }

  start(): void {
    this.tick();
    this.timer = setInterval(() => this.tick(), TICK_MS);
    powerMonitor.on('resume', () => this.tick());
    powerMonitor.on('unlock-screen', () => this.tick());
  }

  stop(): void {
    clearInterval(this.timer);
  }

  tick(): void {
    const s = this.settings.get();
    if (!s.notificationsEnabled || !Notification.isSupported()) return;
    const now = new Date();
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const due = dueReminders(this.store.list(), s, now, this.fired);
    if (!due.length) return;
    for (const r of due) {
      this.fired.add(r.key);
      this.show(r, tz, now);
    }
    this.fired = new Set(pruneFired(this.fired, now));
    atomicWrite(this.file, JSON.stringify({ fired: [...this.fired] }));
  }

  private show(r: Reminder, tz: string, now: Date): void {
    const n = new Notification({
      title: `${PRIORITY_META[r.priority].icon} ${r.priority} · ${r.title}`,
      body: reminderBody(r, tz, now),
      icon: iconPath('icon.png'),
      urgency: r.priority === 'High' ? 'critical' : 'normal',
      timeoutType: r.priority === 'High' ? 'never' : 'default',
    });
    this.live.add(n);
    n.on('click', () => this.onClick(r));
    n.on('close', () => this.live.delete(n));
    n.show();
    setTimeout(() => this.live.delete(n), 6 * 60 * 60_000);
  }
}
