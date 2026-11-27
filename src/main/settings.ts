import path from 'node:path';
import { DEFAULT_SETTINGS, type Settings } from '../shared/types';
import { atomicWrite, readJson } from './fsutil';

export class SettingsStore {
  private value: Settings;
  readonly file: string;

  constructor(dir: string) {
    this.file = path.join(dir, 'settings.json');
    const loaded = readJson<Partial<Settings>>(this.file, {}).value;
    this.value = {
      ...DEFAULT_SETTINGS,
      ...loaded,
      reminderLeadTimes: { ...DEFAULT_SETTINGS.reminderLeadTimes, ...(loaded.reminderLeadTimes ?? {}) },
    };
  }

  get(): Settings {
    return this.value;
  }

  update(patch: Partial<Settings>): Settings {
    this.value = { ...this.value, ...patch };
    atomicWrite(this.file, JSON.stringify(this.value, null, 2));
    return this.value;
  }
}
