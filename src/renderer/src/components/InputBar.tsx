import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { Attachment } from '../../../shared/types';
import { ACCEPT, fileToAttachment } from '../lib/attachments';

interface Props {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  busy: boolean;
  placeholder?: string;
  autoFocus?: boolean;
  files?: Attachment[];
  onFilesChange?: (files: Attachment[]) => void;
  submitLabel?: string;
  onStop?: () => void;
  /** Called just before the file picker opens (the quick-add window uses it to stay open). */
  onBeforePick?: () => void;
}

export interface InputHandle {
  focus: () => void;
  addFiles: (files: FileList | File[]) => void;
}

const MAX_FILES = 5;

/** One text box. Enter submits, Shift+Enter adds a new line. Paste, drop or 📎 to attach images/PDFs. */
export const InputBar = forwardRef<InputHandle, Props>(function InputBar(
  { value, onChange, onSubmit, busy, placeholder, autoFocus, files = [], onFilesChange, submitLabel = 'Add', onStop, onBeforePick },
  ref,
) {
  const ta = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const filesRef = useRef(files);
  filesRef.current = files;

  const addFiles = async (list: FileList | File[]) => {
    if (!onFilesChange) return;
    setFileError(null);
    const next = [...filesRef.current];
    for (const f of Array.from(list)) {
      if (next.length >= MAX_FILES) {
        setFileError(`Up to ${MAX_FILES} files at a time.`);
        break;
      }
      try {
        next.push(await fileToAttachment(f));
      } catch (e) {
        setFileError((e as Error).message);
      }
    }
    onFilesChange(next);
  };

  useImperativeHandle(ref, () => ({ focus: () => ta.current?.focus(), addFiles: (l) => void addFiles(l) }));

  useEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight + 2, 160)}px`;
    el.style.overflowY = el.scrollHeight > 160 ? 'auto' : 'hidden';
  }, [value]);

  const canSubmit = !busy && (value.trim().length > 0 || files.length > 0);

  return (
    <div
      className={`relative rounded-lg ${dragging ? 'ring-2 ring-indigo-500 ring-offset-2 dark:ring-offset-slate-950' : ''}`}
      onDragOver={(e) => {
        if (!onFilesChange || !e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        setDragging(false);
        if (!onFilesChange || !e.dataTransfer.files.length) return;
        e.preventDefault();
        void addFiles(e.dataTransfer.files);
      }}
    >
      <div className="flex items-start gap-2">
        {onFilesChange && (
          <>
            <button type="button" className="btn h-[46px] px-3" title="Attach images or PDFs (or paste / drag them in)" aria-label="Attach files" onClick={() => {
              onBeforePick?.();
              picker.current?.click();
            }} disabled={busy}>
              📎
            </button>
            <input
              ref={picker}
              type="file"
              accept={ACCEPT}
              multiple
              hidden
              onChange={(e) => {
                if (e.target.files) void addFiles(e.target.files);
                e.target.value = '';
              }}
            />
          </>
        )}
        <textarea
          ref={ta}
          rows={1}
          className="input min-h-[46px] flex-1 resize-none py-2.5 text-base leading-snug"
          value={value}
          autoFocus={autoFocus}
          placeholder={placeholder ?? 'Type anything, or paste a screenshot… e.g. "Biochem midterm next Thursday 7pm in NSC 1, study group Sunday 2-4"'}
          aria-label="Describe your events"
          maxLength={8000}
          onChange={(e) => onChange(e.target.value)}
          onPaste={(e) => {
            if (!onFilesChange) return;
            const pasted = Array.from(e.clipboardData.files);
            if (pasted.length) {
              e.preventDefault();
              void addFiles(pasted);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (canSubmit) onSubmit();
            }
          }}
        />
        {busy && onStop ? (
          <button type="button" className="btn h-[46px] min-w-24" onClick={onStop}>
            ■ Stop
          </button>
        ) : (
          <button type="button" className="btn-primary h-[46px] min-w-24" onClick={onSubmit} disabled={!canSubmit}>
            {busy ? <span className="spinner" aria-label="Working" /> : submitLabel}
          </button>
        )}
      </div>
      {(files.length > 0 || fileError) && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {files.map((f, i) => (
            <span key={i} className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-white py-1 pr-1 pl-1 text-xs dark:border-slate-700 dark:bg-slate-900">
              {f.mediaType === 'application/pdf' ? (
                <span className="flex h-8 w-8 items-center justify-center rounded bg-red-50 text-[10px] font-bold text-red-700 dark:bg-red-500/15 dark:text-red-300">PDF</span>
              ) : (
                <img src={`data:${f.mediaType};base64,${f.data}`} alt="" className="h-8 w-8 rounded object-cover" />
              )}
              <span className="max-w-40 truncate">{f.name}</span>
              <button type="button" className="btn-ghost px-1 py-0" aria-label={`Remove ${f.name}`} onClick={() => onFilesChange?.(files.filter((_, j) => j !== i))} disabled={busy}>
                ✕
              </button>
            </span>
          ))}
          {fileError && <span className="text-xs text-red-600">{fileError}</span>}
        </div>
      )}
    </div>
  );
});
