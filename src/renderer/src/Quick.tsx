import { useEffect, useRef, useState } from 'react';
import type { Attachment, CalEvent, DraftEvent, ParseResult } from '../../shared/types';
import { InputBar, type InputHandle } from './components/InputBar';
import { ConfirmPanel } from './components/ConfirmPanel';

type Failure = Extract<ParseResult, { ok: false }>;

/** The small pop-up opened by the global hotkey: type, approve, done. */
export function Quick() {
  const [text, setText] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [busy, setBusy] = useState(false);
  const [drafts, setDrafts] = useState<DraftEvent[]>([]);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [existing, setExisting] = useState<CalEvent[]>([]);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<InputHandle>(null);

  useEffect(() => {
    const refresh = () => void window.api.listEvents().then((s) => setExisting(s.events));
    refresh();
    const offs = [
      window.api.onEventsChanged((s) => setExisting(s.events)),
      window.api.onQuickShown(() => {
        setDone(null);
        refresh();
        input.current?.focus();
      }),
    ];
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') void window.api.hideQuick();
    };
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

  const submit = async () => {
    setBusy(true);
    setFailure(null);
    setInfo(null);
    try {
      const r = await window.api.parse(text.trim(), files);
      if (!r.ok) setFailure(r);
      else if (!r.drafts.length) setInfo(r.noEventsMessage ?? 'No events found.');
      else setDrafts(r.drafts);
    } finally {
      setBusy(false);
    }
  };

  const approve = async (ds: DraftEvent[]) => {
    if (ds.length) await window.api.addEvents(ds);
    setDrafts([]);
    setText('');
    setFiles([]);
    setDone(ds.length ? `✓ Added ${ds.length} item${ds.length === 1 ? '' : 's'}` : null);
    window.setTimeout(() => {
      setDone(null);
      void window.api.hideQuick();
    }, 900);
  };

  return (
    <div ref={root} className="rounded-xl border border-slate-300 bg-white p-3 dark:border-slate-700 dark:bg-slate-950">
      <div className="mb-1.5 flex items-center justify-between text-xs text-slate-500">
        <span className="drag-region font-semibold">Quick add</span>
        <span>
          Enter to parse · Esc to close ·{' '}
          <button type="button" className="link" onClick={() => window.api.openMain()}>
            open app
          </button>
        </span>
      </div>
      {done ? (
        <p className="py-2 text-center text-sm font-medium text-emerald-700 dark:text-emerald-400">{done}</p>
      ) : (
        <InputBar ref={input} value={text} onChange={setText} onSubmit={submit} busy={busy} autoFocus placeholder='e.g. "dentist Tuesday 3pm", or paste a screenshot' files={files} onFilesChange={setFiles} onBeforePick={() => void window.api.quickHold()} />
      )}
      {failure && (
        <div className="mt-2 rounded-md bg-red-50 p-2 text-sm text-red-900 dark:bg-red-500/10 dark:text-red-200" role="alert">
          ⚠ {failure.error}{' '}
          <button type="button" className="link" onClick={() => window.api.openMain()}>
            Open the app to add it manually
          </button>
        </div>
      )}
      {info && <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">ⓘ {info}</p>}
      {drafts.length > 0 && (
        <div className="mt-2">
          <ConfirmPanel drafts={drafts} existing={existing} onApprove={approve} onDiscard={() => setDrafts([])} compact />
        </div>
      )}
    </div>
  );
}
