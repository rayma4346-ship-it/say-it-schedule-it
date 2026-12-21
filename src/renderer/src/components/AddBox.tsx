import { useCallback, useState, type Ref } from 'react';
import { X } from 'lucide-react';
import type { Attachment, CalEvent, DraftEvent, ParseResult } from '../../../shared/types';
import { ConfirmPanel } from './ConfirmPanel';
import { InputBar, type InputHandle } from './InputBar';

type Failure = Extract<ParseResult, { ok: false }>;

/** What you're typing and what came back. Kept in one place so the box on Today and the pop-up share it. */
export interface Adding {
  text: string;
  setText: (t: string) => void;
  files: Attachment[];
  setFiles: (f: Attachment[]) => void;
  busy: boolean;
  failure: Failure | null;
  info: string | null;
  drafts: DraftEvent[];
  submit: () => Promise<void>;
  dismiss: () => void;
  discard: () => void;
  approve: (ds: DraftEvent[]) => Promise<void>;
}

export function useAdding(onAdded: (ds: DraftEvent[]) => void): Adding {
  const [text, setText] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<DraftEvent[]>([]);

  const dismiss = useCallback(() => {
    setFailure(null);
    setInfo(null);
  }, []);
  return {
    text,
    setText,
    files,
    setFiles,
    busy,
    failure,
    info,
    drafts,
    dismiss,
    submit: async () => {
      setBusy(true);
      dismiss();
      try {
        const r = await window.api.parse(text.trim(), files);
        if (!r.ok) setFailure(r);
        else if (!r.drafts.length) setInfo(r.noEventsMessage ?? 'I found nothing to schedule in that.');
        else setDrafts(r.drafts);
      } catch (e) {
        setFailure({ ok: false, kind: 'unknown', error: (e as Error).message });
      } finally {
        setBusy(false);
      }
    },
    discard: () => setDrafts([]),
    approve: async (ds) => {
      if (ds.length) await window.api.addEvents(ds);
      setDrafts([]);
      if (!ds.length) return;
      setText('');
      setFiles([]);
      onAdded(ds);
    },
  };
}

/** Say it (or paste, or attach it), check it, schedule it. */
export function AddBox({ adding: a, existing, inputRef, autoFocus, onManual, onSettings, onBeforePick }: { adding: Adding; existing: CalEvent[]; inputRef?: Ref<InputHandle>; autoFocus?: boolean; onManual?: () => void; onSettings?: () => void; onBeforePick?: () => void }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      {a.drafts.length === 0 && (
        <InputBar
          ref={inputRef}
          value={a.text}
          onChange={a.setText}
          onSubmit={() => void a.submit()}
          busy={a.busy}
          autoFocus={autoFocus}
          files={a.files}
          onFilesChange={a.setFiles}
          onBeforePick={onBeforePick}
          placeholder="Biochem midterm next Thursday 7pm…"
        />
      )}
      {(a.failure || a.info) && (
        <div className={`notice ${a.failure ? 'notice-alert' : ''}`} role={a.failure ? 'alert' : 'status'}>
          <span className="min-w-48 flex-1">{a.failure?.error ?? a.info}</span>
          {(a.failure?.kind === 'no-key' || a.failure?.kind === 'auth') && onSettings && (
            <button type="button" className="link" onClick={onSettings}>
              Open Settings
            </button>
          )}
          {a.failure && a.failure.kind !== 'no-key' && (
            <button type="button" className="link" onClick={() => void a.submit()}>
              Try again
            </button>
          )}
          {onManual && (
            <button type="button" className="link" onClick={onManual}>
              Add by hand
            </button>
          )}
          <button type="button" aria-label="Dismiss" onClick={a.dismiss}>
            <X size={15} />
          </button>
        </div>
      )}
      {a.drafts.length > 0 && <ConfirmPanel drafts={a.drafts} existing={existing} onApprove={a.approve} onDiscard={a.discard} />}
    </div>
  );
}
