import { createContext, useContext, useEffect, useState } from 'react';
import { DateTime } from 'luxon';
import type { CalEvent, Course, Occurrence, PublicSettings } from '../../../shared/types';
import { TZ } from './form';

export type UndoTarget = 'events' | 'grades' | 'research';
export type SettingsTab = 'ai' | 'sync' | 'calendars' | 'reminders' | 'general';

/** What nearly every screen needs. */
export interface AppContext {
  settings: PublicSettings | null;
  hasKey: boolean;
  phone: boolean;
  events: CalEvent[];
  courses: Course[];
  /** CSS class with the course's colour. */
  tint: (course: string | null | undefined) => string;
  /** Short message at the bottom; with `undo`, it offers an Undo button. */
  flash: (message: string, undo?: UndoTarget) => void;
  open: (o: Occurrence) => void;
  openSettings: (tab?: SettingsTab) => void;
  /** Ask the assistant to find study time for something. */
  plan: (o: Occurrence) => void;
}

export const Ctx = createContext<AppContext | null>(null);
export function useApp(): AppContext {
  const v = useContext(Ctx);
  if (!v) throw new Error('App context missing');
  return v;
}

/** Phone-sized screens get a bottom bar instead of the side rail. */
export function useNarrow(): boolean {
  const q = '(max-width: 767px)';
  const [narrow, setNarrow] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setNarrow(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return narrow;
}

/** The current time, refreshed every minute and whenever you come back to the window. */
export function useNow(): DateTime {
  const [now, setNow] = useState(() => DateTime.now().setZone(TZ));
  useEffect(() => {
    const tick = () => document.visibilityState === 'visible' && setNow(DateTime.now().setZone(TZ));
    const t = setInterval(tick, 60_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  return now;
}
