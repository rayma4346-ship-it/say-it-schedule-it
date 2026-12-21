import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, CircleCheck, GraduationCap, Mail, MessageCircle, Plus, Settings, Sun, type LucideIcon } from 'lucide-react';
import { DateTime } from 'luxon';
import { kindOf, type CalEvent, type Course, type EventsSnapshot, type Occurrence, type PublicSettings, type SharedContent } from '../../shared/types';
import type { Outreach } from '../../shared/research';
import type { ResearchSnapshot } from '../../core/researchStore';
import { courseColorer } from '../../shared/courseColors';
import { AddBox, useAdding } from './components/AddBox';
import { CalendarView, type CalendarHandle } from './components/CalendarView';
import { ChatPanel, type ChatHandle } from './components/ChatPanel';
import { DeadlinesView } from './components/DeadlinesView';
import { EventDialog } from './components/EventDialog';
import { GradesView } from './components/GradesView';
import type { InputHandle } from './components/InputBar';
import { Modal } from './components/Modal';
import { PersonDialog, ResearchView, type ResearchHandle } from './components/ResearchView';
import { SettingsDialog } from './components/SettingsDialog';
import { useSyncStatus } from './components/SyncSection';
import { TodayView } from './components/TodayView';
import { Ctx, useNarrow, type AppContext, type SettingsTab, type UndoTarget } from './lib/app';
import { sharedToFile } from './lib/attachments';
import { useBack } from './lib/back';
import { CoursesCtx } from './lib/courses';
import { blankAllDay, blankEvent, TZ } from './lib/form';
import { fmtDay } from './lib/format';
import { readLocal, writeLocal } from './lib/local';

type View = 'today' | 'calendar' | 'deadlines' | 'grades' | 'research';
const VIEWS: readonly { id: View; label: string; short: string; icon: LucideIcon }[] = [
  { id: 'today', label: 'Today', short: 'Today', icon: Sun },
  { id: 'calendar', label: 'Calendar', short: 'Calendar', icon: CalendarDays },
  { id: 'deadlines', label: 'Deadlines', short: 'Due', icon: CircleCheck },
  { id: 'grades', label: 'Grades', short: 'Grades', icon: GraduationCap },
  { id: 'research', label: 'Research', short: 'Research', icon: Mail },
];

interface Dialog {
  event: CalEvent;
  isNew: boolean;
  occurrence?: Occurrence;
}
interface Toast {
  id: number;
  text: string;
  undo?: UndoTarget;
}

export function App() {
  const [snap, setSnap] = useState<EventsSnapshot | null>(null);
  const [grades, setGrades] = useState<{ courses: Course[]; undoLabel: string | null }>({ courses: [], undoLabel: null });
  const [research, setResearch] = useState<ResearchSnapshot>({ people: [], undoLabel: null });
  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const sync = useSyncStatus();
  const phone = useNarrow();
  // Always opens on Today: that's the page that answers "what now?".
  const [view, setView] = useState<View>('today');
  const [chat, setChat] = useState(() => readLocal('chatOpen', ['1', '0'], '0') === '1' && !window.matchMedia('(max-width: 767px)').matches);
  const [adderOpen, setAdderOpen] = useState(false);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [person, setPerson] = useState<Outreach | null>(null);
  const [settingsTab, setSettingsTab] = useState<SettingsTab | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [focus, setFocus] = useState<{ eventId: string; start: string } | null>(null);
  const calRef = useRef<CalendarHandle>(null);
  const inputRef = useRef<InputHandle>(null);
  const chatRef = useRef<ChatHandle>(null);
  const researchRef = useRef<ResearchHandle>(null);
  const toastTimer = useRef(0);

  const events = useMemo(() => snap?.events ?? [], [snap]);
  const courses = grades.courses;
  const people = useMemo(() => research.people.filter((o) => !o.hidden), [research]);

  const flash = useCallback((text: string, undo?: UndoTarget) => {
    window.clearTimeout(toastTimer.current);
    const id = Date.now();
    setToast({ id, text, undo });
    toastTimer.current = window.setTimeout(() => setToast((t) => (t?.id === id ? null : t)), undo ? 8000 : 4000);
  }, []);

  const undo = useCallback(
    async (target: UndoTarget) => {
      const label = target === 'events' ? snap?.undoLabel : target === 'grades' ? grades.undoLabel : research.undoLabel;
      if (!label) return flash('Nothing to undo');
      await (target === 'events' ? window.api.undo() : target === 'grades' ? window.api.undoGrades() : window.api.undoResearch());
      flash('Undone');
    },
    [snap, grades, research, flash],
  );

  const adding = useAdding((ds) => {
    setAdderOpen(false);
    const first = [...ds].sort((a, b) => a.start.localeCompare(b.start))[0];
    calRef.current?.goTo(first.allDay ? first.start : new Date(first.start));
    flash(ds.length === 1 ? `Added “${first.title}” for ${fmtDay(first.start)}` : `Added ${ds.length} items`, 'events');
  });
  const { setText, setFiles } = adding;

  useEffect(() => {
    void window.api.listEvents().then(setSnap);
    void window.api.listGrades().then(setGrades);
    void window.api.listResearch().then(setResearch);
    void window.api.getSettings().then(setSettings);
    const offs = [window.api.onEventsChanged(setSnap), window.api.onGradesChanged(setGrades), window.api.onResearchChanged(setResearch), window.api.onSettingsChanged(setSettings), window.api.onFocusEvent(setFocus)];
    return () => offs.forEach((off) => off());
  }, []);
  useEffect(() => writeLocal('chatOpen', chat ? '1' : '0'), [chat]);

  // A reminder was tapped. The app may still be loading, so wait until the events are here.
  useEffect(() => {
    if (!focus || !snap) return;
    setFocus(null);
    const event = snap.events.find((e) => e.id === focus.eventId);
    if (!event) return;
    const length = Date.parse(event.end) - Date.parse(event.start);
    const end = event.allDay ? DateTime.fromISO(focus.start).plus({ days: Math.round(length / 86_400_000) }).toISODate()! : new Date(Date.parse(focus.start) + length).toISOString();
    setDialog({ event, isNew: false, occurrence: { key: `${event.id}@${focus.start}`, eventId: event.id, event, start: focus.start, end, allDay: event.allDay, done: event.rrule ? !!event.doneDates?.includes(focus.start) : !!event.done } });
  }, [focus, snap]);

  // Text, a screenshot or a PDF shared from another app on the phone.
  const onShared = useRef<(s: SharedContent) => void>(() => undefined);
  onShared.current = (s) => {
    if (s.error) flash(s.error);
    const files = s.files.map(sharedToFile);
    if (!s.text && !files.length) return;
    setSettingsTab(null);
    setDialog(null);
    setPerson(null);
    if (view === 'research' && !chat) return researchRef.current?.add(s.text, files);
    if (phone) setChat(false);
    adding.dismiss();
    adding.discard();
    setText(s.text);
    setFiles([]);
    if (phone || view !== 'today') setAdderOpen(true);
    // Once the box is on screen.
    if (files.length) window.setTimeout(() => inputRef.current?.addFiles(files), 50);
  };
  useEffect(() => window.api.onShared((s) => onShared.current(s)), []);

  const openAdder = useCallback(() => {
    if (!phone && view === 'today') inputRef.current?.focus();
    else setAdderOpen(true);
  }, [phone, view]);

  const busyOverlay = !!dialog || !!person || !!settingsTab || adderOpen;
  // An old message shouldn't sit on top of something you just opened.
  useEffect(() => {
    if (busyOverlay) setToast(null);
  }, [busyOverlay]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || busyOverlay) return;
      const key = e.key.toLowerCase();
      const typing = /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName);
      if (key === 'z' && !typing) void undo(view === 'grades' ? 'grades' : view === 'research' ? 'research' : 'events');
      else if (key === 'k') openAdder();
      else if (key === 'n') setDialog({ event: blankEvent(), isNew: true });
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, openAdder, busyOverlay, view]);

  // The phone's back button: close the assistant, then go to Today, then leave the app.
  useBack(() => setView('today'), phone && view !== 'today');
  useBack(() => setChat(false), phone && chat);

  const colorOf = useMemo(() => courseColorer(courses, events), [courses, events]);
  const ctx = useMemo<AppContext>(
    () => ({
      settings,
      hasKey: !!settings?.hasApiKey,
      phone,
      events,
      courses,
      tint: (c) => {
        const n = colorOf(c);
        return n === null ? 'cc' : `cc cc-${n}`;
      },
      flash,
      open: (o) => setDialog({ event: o.event, isNew: false, occurrence: o }),
      openSettings: (tab = 'ai') => setSettingsTab(tab),
      plan: (o) => {
        setChat(true);
        const when = o.allDay ? DateTime.fromISO(o.start).toFormat('cccc, LLLL d') : DateTime.fromISO(o.start).setZone(TZ).toFormat("cccc, LLLL d 'at' h:mm a");
        const what = kindOf(o.event) === 'deadline' ? 'due' : 'on';
        chatRef.current?.send(`Plan study time for “${o.event.title}”${o.event.course ? ` (${o.event.course})` : ''}, ${what} ${when}.`);
      },
    }),
    [settings, phone, events, courses, colorOf, flash],
  );

  const courseOptions = useMemo(() => [...new Set([...courses.map((c) => c.code || c.name), ...events.map((e) => e.course ?? '')].filter(Boolean))].sort(), [courses, events]);
  const byHand = () => {
    adding.dismiss();
    setAdderOpen(false);
    setDialog({ event: blankEvent({ title: adding.text.trim().slice(0, 200) }), isNew: true });
  };
  const addBox = (autoFocus: boolean) => (
    <AddBox
      adding={adding}
      existing={events}
      inputRef={inputRef}
      autoFocus={autoFocus}
      onManual={byHand}
      onSettings={() => {
        setAdderOpen(false);
        setSettingsTab('ai');
      }}
    />
  );
  const newDeadline = () => {
    const at = DateTime.now().setZone(TZ).plus({ days: 1 }).set({ hour: 23, minute: 59, second: 0, millisecond: 0 }).toUTC().toJSDate().toISOString();
    setDialog({ event: blankEvent({ kind: 'deadline', start: at, end: at }), isNew: true });
  };

  const expired = sync?.state === 'expired';
  const syncText = expired ? 'Sync paused' : sync?.state === 'error' ? 'Sync problem' : sync?.state === 'needs-password' || sync?.state === 'wrong-password' ? 'Sync needs your password' : sync?.state === 'offline' ? 'Offline' : null;
  const notices = (
    <>
      {expired && (
        <div className="notice" role="status">
          <span className="flex-1">Sync is paused because Google signed you out.</span>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setSettingsTab('sync');
              void window.api.syncConnect();
            }}
          >
            Reconnect
          </button>
        </div>
      )}
      {settings && !settings.hasApiKey && (
        <div className="notice">
          <span className="flex-1">Add your API key so I can read what you type.</span>
          <button type="button" className="btn" onClick={() => setSettingsTab('ai')}>
            Add key
          </button>
        </div>
      )}
    </>
  );

  const main = (
    <main className="min-h-0 min-w-0 flex-1 overflow-y-auto" key={view}>
      {!snap ? null : view === 'today' ? (
        <TodayView composer={phone ? null : addBox(!busyOverlay && !chat)} notices={notices} people={people} onPerson={setPerson} onResearch={() => setView('research')} />
      ) : view === 'calendar' ? (
        <CalendarView
          ref={calRef}
          onCreate={(r) => setDialog({ event: r.allDay ? blankAllDay(r.startStr.slice(0, 10), r.endStr.slice(0, 10)) : blankEvent({ start: r.start.toISOString(), end: r.end.toISOString() }), isNew: true })}
        />
      ) : view === 'deadlines' ? (
        <DeadlinesView onNew={newDeadline} />
      ) : view === 'grades' ? (
        <GradesView />
      ) : (
        <ResearchView ref={researchRef} people={people} onOpen={setPerson} />
      )}
    </main>
  );
  // Always mounted so the conversation survives closing the panel.
  const chatPanel = <ChatPanel ref={chatRef} onClose={() => setChat(false)} />;

  return (
    <Ctx.Provider value={ctx}>
      <CoursesCtx.Provider value={courses}>
        {phone ? (
          <div className="app-shell flex h-screen flex-col">
            <div className="flex shrink-0 items-center justify-end gap-0.5 px-2 pt-1">
              {expired && view !== 'today' && (
                <button type="button" className="link mr-auto pl-2 text-xs text-muted" onClick={() => setSettingsTab('sync')}>
                  Sync paused
                </button>
              )}
              <button type="button" className={`icon-btn ${view === 'research' ? 'text-ink' : ''}`} aria-label="Research" aria-current={view === 'research' ? 'page' : undefined} onClick={() => setView('research')}>
                <Mail size={19} />
              </button>
              <button type="button" className="icon-btn" aria-label="Assistant" onClick={() => setChat(true)}>
                <MessageCircle size={19} />
              </button>
              <button type="button" className="icon-btn" aria-label="Settings" onClick={() => setSettingsTab('ai')}>
                <Settings size={19} />
              </button>
            </div>
            {main}
            <nav className="bottom-nav grid shrink-0 grid-cols-5 border-t border-line" aria-label="Pages">
              {[VIEWS[0], VIEWS[1], null, VIEWS[2], VIEWS[3]].map((v) =>
                v ? (
                  <button key={v.id} type="button" aria-current={view === v.id ? 'page' : undefined} className={`flex flex-col items-center gap-1 py-2 text-[0.6875rem] ${view === v.id ? 'font-medium text-ink' : 'text-faint'}`} onClick={() => setView(v.id)}>
                    <v.icon size={21} strokeWidth={view === v.id ? 2.2 : 1.8} />
                    {v.short}
                  </button>
                ) : (
                  <button key="add" type="button" className="grid place-items-center" aria-label="Add" onClick={() => setAdderOpen(true)}>
                    <span className="grid size-11 place-items-center rounded-full bg-ink text-on-ink">
                      <Plus size={22} />
                    </span>
                  </button>
                ),
              )}
            </nav>
            <div className={`app-shell fixed inset-0 z-40 bg-paper ${chat ? '' : 'hidden'}`}>{chatPanel}</div>
          </div>
        ) : (
          <div className="app-shell flex h-screen">
            <nav className="flex w-48 shrink-0 flex-col gap-0.5 border-r border-line px-3 py-4" aria-label="Pages">
              <button type="button" className="btn-primary mb-3 justify-start px-2.5" onClick={openAdder} title="Ctrl+K">
                <Plus size={17} /> Add
              </button>
              {VIEWS.map((v) => (
                <button key={v.id} type="button" aria-current={view === v.id ? 'page' : undefined} className={`nav-item ${view === v.id ? 'nav-on' : ''}`} onClick={() => setView(v.id)}>
                  <v.icon size={17} /> {v.label}
                </button>
              ))}
              <div className="mt-auto grid gap-0.5">
                {syncText && (
                  <button type="button" className={`nav-item text-xs ${sync?.state === 'offline' ? '' : 'text-warn'}`} onClick={() => setSettingsTab('sync')}>
                    {syncText}
                  </button>
                )}
                <button type="button" aria-pressed={chat} className={`nav-item ${chat ? 'nav-on' : ''}`} onClick={() => setChat(!chat)}>
                  <MessageCircle size={17} /> Assistant
                </button>
                <button type="button" className="nav-item" onClick={() => setSettingsTab('ai')}>
                  <Settings size={17} /> Settings
                </button>
              </div>
            </nav>
            {main}
            <aside className={`w-96 shrink-0 border-l border-line ${chat ? '' : 'hidden'}`}>{chatPanel}</aside>
          </div>
        )}

        <datalist id="course-options">
          {courseOptions.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>

        {adderOpen && (
          <Modal title="Add" bare wide onClose={() => setAdderOpen(false)}>
            {addBox(true)}
            <div className="mt-2 flex justify-between px-1 pb-[env(safe-area-inset-bottom)] text-xs text-muted">
              <span>Type it, paste it, or attach a photo or PDF</span>
              <button type="button" className="link" onClick={byHand}>
                Add by hand
              </button>
            </div>
          </Modal>
        )}
        {dialog && <EventDialog key={dialog.event.id + (dialog.occurrence?.start ?? '')} event={dialog.event} isNew={dialog.isNew} occurrence={dialog.occurrence} onClose={() => setDialog(null)} />}
        {person && <PersonDialog key={person.id} person={person} onClose={() => setPerson(null)} />}
        {settingsTab && settings && <SettingsDialog key={settingsTab} settings={settings} tab={settingsTab} onClose={() => setSettingsTab(null)} />}
        {toast && (
          <div className="fixed bottom-6 left-1/2 z-60 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-4 rounded-xl bg-ink px-4 py-2.5 text-on-ink shadow-lg shadow-black/20 max-md:bottom-24" role="status">
            <span className="truncate">{toast.text}</span>
            {toast.undo && (
              <button type="button" className="font-medium underline underline-offset-3" onClick={() => void undo(toast.undo!)}>
                Undo
              </button>
            )}
          </div>
        )}
      </CoursesCtx.Provider>
    </Ctx.Provider>
  );
}
