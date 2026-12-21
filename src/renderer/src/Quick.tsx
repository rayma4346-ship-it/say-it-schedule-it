import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import type { CalEvent, Course } from '../../shared/types';
import { AddBox, useAdding } from './components/AddBox';
import type { InputHandle } from './components/InputBar';
import { CoursesCtx } from './lib/courses';

/** The small pop-up opened by the global shortcut: type, check, done. */
export function Quick() {
  const [done, setDone] = useState<string | null>(null);
  const [existing, setExisting] = useState<CalEvent[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<InputHandle>(null);
  const adding = useAdding((ds) => {
    setDone(ds.length === 1 ? `Added “${ds[0].title}”` : `Added ${ds.length} items`);
    window.setTimeout(() => {
      setDone(null);
      void window.api.hideQuick();
    }, 900);
  });

  useEffect(() => {
    const refresh = () => {
      void window.api.listEvents().then((s) => setExisting(s.events));
      void window.api.listGrades().then((s) => setCourses(s.courses));
    };
    refresh();
    const offs = [
      window.api.onEventsChanged((s) => setExisting(s.events)),
      window.api.onQuickShown(() => {
        setDone(null);
        refresh();
        input.current?.focus();
      }),
    ];
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && void window.api.hideQuick();
    window.addEventListener('keydown', onKey);
    return () => {
      offs.forEach((o) => o());
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  // Grow/shrink the window to fit its content.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const ro = new ResizeObserver(() => void window.api.resizeQuick(el.scrollHeight + 2));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <CoursesCtx.Provider value={courses}>
      <div ref={root} className="rounded-2xl border border-line bg-paper p-3">
        {done ? (
          <p className="flex items-center justify-center gap-2 py-2.5 font-medium">
            <Check size={16} className="text-good" /> {done}
          </p>
        ) : (
          <AddBox adding={adding} existing={existing} inputRef={input} autoFocus onBeforePick={() => void window.api.quickHold()} />
        )}
        <div className="drag-region mt-2 flex justify-between px-1 text-xs text-faint">
          <span>Esc to close</span>
          <button type="button" className="link" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties} onClick={() => void window.api.openMain()}>
            Open app
          </button>
        </div>
      </div>
    </CoursesCtx.Provider>
  );
}
