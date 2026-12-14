import { useCallback, useEffect, useRef, useState } from 'react';
import { DateTime } from 'luxon';
import type { Attachment, CalEvent, DraftEvent, EventsSnapshot, Occurrence, ParseResult, Priority, PublicSettings } from '../../shared/types';
import { ChatPanel } from './components/ChatPanel';
import { DeadlinesView } from './components/DeadlinesView';
import { GradesView } from './components/GradesView';
import type { Course } from '../../shared/types';
import { PRIORITIES, kindOf } from '../../shared/types';
import { PRIORITY_META } from '../../shared/priority';
import { InputBar, type InputHandle } from './components/InputBar';
import { ConfirmPanel } from './components/ConfirmPanel';
import { CalendarView, type CalendarHandle } from './components/CalendarView';
import { Agenda } from './components/Agenda';
import { EventDialog } from './components/EventDialog';
import { SettingsDialog } from './components/SettingsDialog';
import { blankAllDay, blankEvent, TZ } from './lib/form';

type Failure = Extract<ParseResult, { ok: false }>;
interface DialogState {
  event: CalEvent;
  isNew: boolean;
  occurrence?: { start: string; end: string; allDay: boolean };
}

function readVisible(): Set<Priority> {
  try {
    const v = JSON.parse(localStorage.getItem('visiblePriorities') ?? 'null') as Priority[] | null;
    if (Array.isArray(v) && v.length) return new Set(v.filter((p) => (PRIORITIES as readonly string[]).includes(p)));
  } catch {
    /* ignore */
  }
  return new Set(PRIORITIES);
}

export function App() {
  const [snap, setSnap] = useState<EventsSnapshot>({ events: [], undoLabel: null });
  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const [text, setText] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [rightTab, setRightTab] = useState<'upcoming' | 'plan'>(() => {
    try {
      return localStorage.getItem('rightTab') === 'plan' ? 'plan' : 'upcoming';
    } catch {
      return 'upcoming';
    }
  });
  const [parsing, setParsing] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<DraftEvent[]>([]);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [settingsOpen, setSettingsOpen] = useState<false | 'normal' | 'first'>(false);
  const [visible, setVisible] = useState<Set<Priority>>(readVisible);
  const [toast, setToast] = useState<string | null>(null);
  const [reassessing, setReassessing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [grades, setGrades] = useState<{ courses: Course[]; undoLabel: string | null }>({ courses: [], undoLabel: null });
  const [mainTab, setMainTab] = useState<'calendar' | 'deadlines' | 'grades'>(() => readLocal('mainTab', ['calendar', 'deadlines', 'grades'], 'calendar'));
  const [showDeadlines, setShowDeadlines] = useState<boolean>(() => readLocal('showDeadlines', ['1', '0'], '0') === '1');
  const narrow = useNarrow();
  const [phoneTab, setPhoneTab] = useState<PhoneTab>(() => readLocal('phoneTab', PHONE_TABS, 'upcoming'));
  useEffect(() => writeLocal('phoneTab', phoneTab), [phoneTab]);
  // On a phone the bottom bar picks the view; the main-tab views follow it.
  const shownMain: 'calendar' | 'deadlines' | 'grades' | null = narrow ? (phoneTab === 'calendar' || phoneTab === 'deadlines' || phoneTab === 'grades' ? phoneTab : null) : mainTab;
  const shownSide: 'upcoming' | 'plan' | null = narrow ? (phoneTab === 'upcoming' || phoneTab === 'plan' ? phoneTab : null) : rightTab;
  const calRef = useRef<CalendarHandle>(null);
  const inputRef = useRef<InputHandle>(null);
  const eventsRef = useRef<CalEvent[]>([]);
  eventsRef.current = snap.events;

  const flash = useCallback((raw: string) => {
    const msg = window.matchMedia('(max-width: 767px)').matches ? raw.replace(/Press Ctrl\+Z to undo\./, 'Tap ↶ to undo.') : raw;
    setToast(msg);
    window.setTimeout(() => setToast((t) => (t === msg ? null : t)), 4000);
  }, []);

  useEffect(() => {
    void window.api.listEvents().then(setSnap);
    void window.api.listGrades().then(setGrades);
    void window.api.getSettings().then((s) => {
      setSettings(s);
      let welcomed = false;
      try {
        welcomed = localStorage.getItem('welcomed') === '1';
        localStorage.setItem('welcomed', '1');
      } catch {
        /* ignore */
      }
      if (!s.hasApiKey && !welcomed) setSettingsOpen('first');
    });
    const offs = [
      window.api.onEventsChanged(setSnap),
      window.api.onGradesChanged(setGrades),
      window.api.onSettingsChanged(setSettings),
      window.api.onFocusEvent(({ eventId, start }) => {
        const ev = eventsRef.current.find((e) => e.id === eventId);
        if (!ev) return;
        calRef.current?.goTo(ev.allDay ? start : new Date(start), 'timeGridDay');
        setDialog({ event: ev, isNew: false, occurrence: { start, end: start, allDay: ev.allDay } });
      }),
    ];
    return () => offs.forEach((off) => off());
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('visiblePriorities', JSON.stringify([...visible]));
    } catch {
      /* ignore */
    }
  }, [visible]);

  useEffect(() => {
    writeLocal('mainTab', mainTab);
    writeLocal('showDeadlines', showDeadlines ? '1' : '0');
  }, [mainTab, showDeadlines]);

  const courseOptions = [...new Set([...grades.courses.map((c) => c.code || c.name), ...snap.events.map((e) => e.course ?? '')].filter(Boolean))].sort();

  const undo = useCallback(async () => {
    const label = snap.undoLabel;
    if (!label) return;
    await window.api.undo();
    flash(`Undid ${label}`);
  }, [snap.undoLabel, flash]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const typing = /INPUT|TEXTAREA|SELECT/.test(target.tagName);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey && !typing && !dialog) {
        e.preventDefault();
        void undo();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n' && !dialog) {
        e.preventDefault();
        setDialog({ event: blankEvent(), isNew: true });
      }
    };
    window.addEventListener('keydown', onKey);
    // The phone's Home screen widget "+" opens the app with the text box ready.
    const onWidgetAdd = () => inputRef.current?.focus();
    window.addEventListener('sisi:focus-input', onWidgetAdd);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('sisi:focus-input', onWidgetAdd);
    };
  }, [undo, dialog]);

  useEffect(() => {
    try {
      localStorage.setItem('rightTab', rightTab);
    } catch {
      /* ignore */
    }
  }, [rightTab]);

  const submit = async () => {
    const t = text.trim();
    if (!t && !files.length) return;
    setParsing(true);
    setFailure(null);
    setInfo(null);
    try {
      const res = await window.api.parse(t, files);
      if (!res.ok) setFailure(res);
      else if (res.drafts.length === 0) setInfo(res.noEventsMessage ?? 'No events found.');
      else setDrafts(res.drafts);
    } catch (e) {
      setFailure({ ok: false, kind: 'unknown', error: (e as Error).message });
    } finally {
      setParsing(false);
    }
  };

  const approve = async (ds: DraftEvent[]) => {
    if (!ds.length) return setDrafts([]);
    await window.api.addEvents(ds);
    setDrafts([]);
    setText('');
    setFiles([]);
    const first = [...ds].sort((a, b) => a.start.localeCompare(b.start))[0];
    calRef.current?.goTo(first.allDay ? first.start : new Date(first.start));
    flash(`Added ${ds.length} item${ds.length === 1 ? '' : 's'}. Press Ctrl+Z to undo.`);
  };

  const addManually = () => {
    setFailure(null);
    setDialog({ event: blankEvent({ title: text.trim().slice(0, 200) }), isNew: true });
  };

  const openDeadlines = snap.events.filter((e) => kindOf(e) === 'deadline' && !e.done && (e.rrule || new Date(e.allDay ? e.end : e.start) >= new Date(Date.now() - 86_400_000 * 30))).length;

  const openOcc = (o: Occurrence) => setDialog({ event: o.event, isNew: false, occurrence: { start: o.start, end: o.end, allDay: o.allDay } });

  const reassess = async () => {
    setReassessing(true);
    try {
      const r = await window.api.reassess();
      if (r.ok) flash(`Re-assessed: ${r.changed} priorit${r.changed === 1 ? 'y' : 'ies'} changed${r.locked ? `, ${r.locked} user-set left alone` : ''}.`);
      else flash(r.error ?? 'Could not re-assess.');
    } finally {
      setReassessing(false);
    }
  };

  const importIcs = async () => {
    setMenuOpen(false);
    const r = await window.api.importIcs();
    if (r.ok) flash(`Imported ${r.added} new, ${r.updated} updated${r.skipped ? `, ${r.skipped} skipped` : ''}.`);
    else if (!r.canceled) flash(r.error ?? 'Import failed.');
  };
  const exportIcs = async () => {
    setMenuOpen(false);
    const r = await window.api.exportIcs();
    if (r.ok) flash(`Exported ${r.count} events.`);
  };

  const toggle = (p: Priority) =>
    setVisible((v) => {
      const n = new Set(v);
      if (n.has(p)) n.delete(p);
      else n.add(p);
      return n.size ? n : new Set(PRIORITIES);
    });

  return (
    <div className="app-shell flex h-screen flex-col">
      <header className={`border-b border-slate-200 bg-white pt-3 pb-3 dark:border-slate-800 dark:bg-slate-950 ${narrow ? 'max-h-[65vh] overflow-y-auto px-3' : 'px-4'}`}>
        <div className="mb-2 flex items-center gap-3">
          <h1 className="text-sm font-semibold tracking-tight">
            <span className="text-indigo-600 dark:text-indigo-400">Say It,</span> Schedule It
          </h1>
          <div className="ml-auto flex items-center gap-1">
            <button type="button" className="btn-ghost" disabled={!snap.undoLabel} onClick={undo} title={snap.undoLabel ? `Undo ${snap.undoLabel} (Ctrl+Z)` : 'Undo'} aria-label="Undo">
              ↶ {narrow ? '' : snap.undoLabel ? `Undo ${snap.undoLabel}` : 'Undo'}
            </button>
            <button type="button" className="btn-ghost" onClick={() => setDialog({ event: blankEvent(), isNew: true })} title="Ctrl+N" aria-label="New event">
              + {narrow ? '' : 'New'}
            </button>
            {!narrow && <div className="relative">
              <button type="button" className="btn-ghost" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((m) => !m)}>
                Calendar file ▾
              </button>
              {menuOpen && (
                <div role="menu" className="absolute right-0 z-40 mt-1 w-48 rounded-lg border border-slate-200 bg-white p-1 shadow-lg dark:border-slate-700 dark:bg-slate-900" onMouseLeave={() => setMenuOpen(false)}>
                  <button role="menuitem" type="button" className="menu-item" onClick={importIcs}>
                    Import .ics…
                  </button>
                  <button role="menuitem" type="button" className="menu-item" onClick={exportIcs}>
                    Export .ics…
                  </button>
                </div>
              )}
            </div>}
            <button type="button" className="btn-ghost" onClick={() => setSettingsOpen('normal')} aria-label="Settings" title="Settings">
              ⚙ {narrow ? '' : 'Settings'}
            </button>
          </div>
        </div>
        <InputBar ref={inputRef} value={text} onChange={setText} onSubmit={submit} busy={parsing} autoFocus={!narrow} files={files} onFilesChange={setFiles} placeholder={narrow ? 'Type or snap a photo… e.g. "essay due Friday 11:59pm"' : undefined} />
        {settings && !settings.hasApiKey && !failure && (
          <p className="mt-1 text-xs text-slate-500">
            AI parsing is off until you{' '}
            <button type="button" className="link" onClick={() => setSettingsOpen('normal')}>
              add an API key
            </button>
            . You can still add events with + New.
          </p>
        )}
        {failure && (
          <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-200" role="alert">
            <span className="flex-1">⚠ {failure.error} Your text is still in the box.</span>
            {(failure.kind === 'no-key' || failure.kind === 'auth') && (
              <button type="button" className="btn" onClick={() => setSettingsOpen('normal')}>
                Open Settings
              </button>
            )}
            {failure.kind !== 'no-key' && (
              <button type="button" className="btn" onClick={submit}>
                Try again
              </button>
            )}
            <button type="button" className="btn" onClick={addManually}>
              Add manually
            </button>
            <button type="button" className="btn-ghost" onClick={() => setFailure(null)} aria-label="Dismiss">
              ✕
            </button>
          </div>
        )}
        {info && (
          <div className="mt-2 flex items-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900" role="status">
            <span className="flex-1">ⓘ {info}</span>
            <button type="button" className="btn" onClick={addManually}>
              Add manually
            </button>
            <button type="button" className="btn-ghost" onClick={() => setInfo(null)} aria-label="Dismiss">
              ✕
            </button>
          </div>
        )}
        {drafts.length > 0 && (
          <div className="mt-3">
            <ConfirmPanel drafts={drafts} existing={snap.events} onApprove={approve} onDiscard={() => setDrafts([])} />
          </div>
        )}
      </header>

      <div className="flex min-h-0 flex-1">
        <main className={`${shownMain ? 'flex' : 'hidden'} min-w-0 flex-1 flex-col ${narrow ? 'p-2' : 'p-3'}`}>
          {!narrow && <div className="mb-2 flex flex-wrap items-center gap-1" role="tablist" aria-label="Views">
            {(
              [
                ['calendar', '📅 Calendar'],
                ['deadlines', `⏰ Deadlines${openDeadlines ? ` (${openDeadlines})` : ''}`],
                ['grades', '🎓 Grades'],
              ] as const
            ).map(([t, label]) => (
              <button key={t} type="button" role="tab" aria-selected={mainTab === t} className={`main-tab ${mainTab === t ? 'main-tab-on' : ''}`} onClick={() => setMainTab(t)}>
                {label}
              </button>
            ))}
          </div>}
          {shownMain === 'deadlines' && (
            <div className="min-h-0 flex-1">
              <DeadlinesView
                events={snap.events}
                visible={visible}
                sources={settings?.sources ?? []}
                onOpen={openOcc}
                onNew={() => {
                  const d = new Date();
                  d.setDate(d.getDate() + 1);
                  d.setHours(23, 59, 0, 0);
                  setDialog({ event: blankEvent({ kind: 'deadline', start: d.toISOString(), end: d.toISOString() }), isNew: true });
                }}
              />
            </div>
          )}
          {shownMain === 'grades' && (
            <div className="min-h-0 flex-1">
              <GradesView courses={grades.courses} events={snap.events} undoLabel={grades.undoLabel} hasKey={!!settings?.hasApiKey} onOpenSettings={() => setSettingsOpen('normal')} flash={flash} />
            </div>
          )}
          <div className={shownMain === 'calendar' ? 'flex min-h-0 flex-1 flex-col' : 'hidden'}>
          <div className="mb-2 flex flex-wrap items-center gap-2 text-xs" role="group" aria-label="Filter by priority">
            <span className="text-slate-500">Show:</span>
            {PRIORITIES.map((p) => (
              <button key={p} type="button" aria-pressed={visible.has(p)} className={`chip chip-${p.toLowerCase()} ${visible.has(p) ? '' : 'chip-off'}`} onClick={() => toggle(p)}>
                {PRIORITY_META[p].icon} {p}
              </button>
            ))}
            <button type="button" aria-pressed={showDeadlines} className={`chip chip-low ${showDeadlines ? '' : 'chip-off'}`} onClick={() => setShowDeadlines((s) => !s)} title="Show deadlines on the calendar too">
              ⏰ Deadlines
            </button>
            {!narrow && <span className="ml-auto text-slate-400">{TZ} · {DateTime.now().setZone(TZ).toFormat('ZZZZ')}</span>}
          </div>
          <div className="min-h-0 flex-1">
            <CalendarView
              ref={calRef}
              events={snap.events}
              visible={visible}
              showDeadlines={showDeadlines}
              compact={narrow}
              onOpen={openOcc}
              onMoved={(m) => flash(`${m}. Press Ctrl+Z to undo.`)}
              onCreate={(r) => {
                if (r.allDay) setDialog({ event: blankAllDay(r.startStr.slice(0, 10), r.endStr.slice(0, 10)), isNew: true });
                else setDialog({ event: blankEvent({ start: r.start.toISOString(), end: r.end.toISOString() }), isNew: true });
              }}
            />
          </div>
          </div>
        </main>
        <datalist id="course-options">
          {courseOptions.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <div className={`${!shownSide ? 'hidden' : narrow ? 'flex flex-1' : rightTab === 'plan' ? 'flex w-[26rem]' : 'flex w-80'} min-w-0 shrink-0 flex-col border-l border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950`}>
          {!narrow && <div className="flex gap-1 px-3 pt-3" role="tablist">
            {(['upcoming', 'plan'] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={rightTab === t}
                className={`rounded-md px-3 py-1 text-sm font-semibold ${rightTab === t ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'}`}
                onClick={() => setRightTab(t)}
              >
                {t === 'upcoming' ? 'Upcoming' : '💬 Plan with AI'}
              </button>
            ))}
          </div>}
          <div className="min-h-0 flex-1">
            {/* Both stay mounted so the chat keeps its history when you switch tabs. */}
            <div className={shownSide === 'upcoming' ? 'h-full' : 'hidden'}>
              <Agenda events={snap.events} visible={visible} onOpen={openOcc} onReassess={reassess} reassessing={reassessing} canReassess={!!settings?.hasApiKey} />
            </div>
            <div className={shownSide === 'plan' ? 'h-full' : 'hidden'}>
              <ChatPanel existing={snap.events} hasKey={!!settings?.hasApiKey} onOpenSettings={() => setSettingsOpen('normal')} />
            </div>
          </div>
        </div>
      </div>

      {narrow && (
        <nav className="bottom-nav grid grid-cols-5 border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950" aria-label="Views">
          {(
            [
              ['upcoming', '🗓️', 'Upcoming'],
              ['calendar', '📅', 'Calendar'],
              ['deadlines', '⏰', openDeadlines ? `Due (${openDeadlines})` : 'Due'],
              ['grades', '🎓', 'Grades'],
              ['plan', '💬', 'Plan'],
            ] as const
          ).map(([t, icon, label]) => (
            <button key={t} type="button" aria-current={phoneTab === t ? 'page' : undefined} className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${phoneTab === t ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-500'}`} onClick={() => setPhoneTab(t)}>
              <span className="text-lg leading-none" aria-hidden>
                {icon}
              </span>
              {label}
            </button>
          ))}
        </nav>
      )}

      {dialog && <EventDialog key={dialog.event.id} event={dialog.event} isNew={dialog.isNew} occurrence={dialog.occurrence} onClose={() => setDialog(null)} />}
      {settingsOpen && settings && <SettingsDialog settings={settings} firstRun={settingsOpen === 'first'} onClose={() => setSettingsOpen(false)} />}
      {toast && (
        <div className="toast fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-slate-900 px-4 py-2 text-sm text-white shadow-lg dark:bg-slate-100 dark:text-slate-900" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}

function readLocal<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const v = localStorage.getItem(key) as T | null;
    return v && allowed.includes(v) ? v : fallback;
  } catch {
    return fallback;
  }
}

function writeLocal(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}

type PhoneTab = 'upcoming' | 'calendar' | 'deadlines' | 'grades' | 'plan';
const PHONE_TABS = ['upcoming', 'calendar', 'deadlines', 'grades', 'plan'] as const;

/** Phone-sized screens get a bottom tab bar instead of the sidebar. */
function useNarrow(): boolean {
  const q = '(max-width: 767px)';
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setNarrow(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return narrow;
}
