import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { ArrowUp, FileText, Paperclip, Square, X } from 'lucide-react';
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
  maxLength?: number;
  /** Big box (Today page) or a slim one. */
  slim?: boolean;
  onStop?: () => void;
  /** Called just before the file picker opens (the quick-add window uses it to stay open). */
  onBeforePick?: () => void;
}

export interface InputHandle {
  focus: () => void;
  addFiles: (files: FileList | File[]) => void;
}

const MAX_FILES = 5;

/** One text box. Enter submits, Shift+Enter adds a new line. Paste, drop or use the paperclip to attach images/PDFs. */
export const InputBar = forwardRef<InputHandle, Props>(function InputBar(
  { value, onChange, onSubmit, busy, placeholder, autoFocus, files = [], onFilesChange, submitLabel = 'Add', maxLength = 8000, slim, onStop, onBeforePick },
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
    if (!el.scrollHeight) return; // hidden for now
    el.style.height = `${Math.min(el.scrollHeight + 2, 160)}px`;
    el.style.overflowY = el.scrollHeight > 160 ? 'auto' : 'hidden';
  }, [value]);

  const canSubmit = !busy && (value.trim().length > 0 || files.length > 0);
  const round = 'grid size-8 shrink-0 place-items-center rounded-full transition-opacity';

  return (
    <div>
      <div
        className={`rounded-2xl border bg-surface transition-colors focus-within:border-ink ${dragging ? 'border-ink' : 'border-line hover:border-line-strong'}`}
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
        {files.length > 0 && (
          <div className="flex flex-wrap gap-1.5 px-2.5 pt-2.5">
            {files.map((f, i) => (
              <span key={i} className="flex items-center gap-1.5 rounded-lg bg-hover p-1 text-xs">
                {f.mediaType === 'application/pdf' ? (
                  <FileText size={16} className="mx-1.5 text-muted" aria-hidden />
                ) : (
                  <img src={`data:${f.mediaType};base64,${f.data}`} alt="" className="size-7 rounded object-cover" />
                )}
                <span className="max-w-40 truncate">{f.name}</span>
                <button type="button" className="rounded p-1 text-muted hover:text-ink" aria-label={`Remove ${f.name}`} onClick={() => onFilesChange?.(files.filter((_, j) => j !== i))} disabled={busy}>
                  <X size={13} />
                </button>
              </span>
            ))}
          </div>
        )}
        <div className={`flex items-end gap-1 ${slim ? 'p-1' : 'p-1.5'}`}>
          {onFilesChange && (
            <>
              <button
                type="button"
                className={`${round} text-muted hover:bg-hover hover:text-ink`}
                title="Attach images or PDFs (or paste / drop them here)"
                aria-label="Attach files"
                onClick={() => {
                  onBeforePick?.();
                  picker.current?.click();
                }}
                disabled={busy}
              >
                <Paperclip size={17} />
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
            className={`min-w-0 flex-1 resize-none bg-transparent px-1.5 py-1.5 leading-5 outline-none max-md:text-base ${slim ? 'text-sm' : 'text-[0.9375rem]'}`}
            value={value}
            autoFocus={autoFocus}
            data-autofocus={autoFocus || undefined}
            placeholder={placeholder}
            aria-label={placeholder ?? submitLabel}
            maxLength={maxLength}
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
            <button type="button" className={`${round} bg-ink text-on-ink`} onClick={onStop} aria-label="Stop" title="Stop">
              <Square size={12} fill="currentColor" />
            </button>
          ) : (
            <button type="button" className={`${round} bg-ink text-on-ink disabled:opacity-20`} onClick={onSubmit} disabled={!canSubmit} aria-label={submitLabel} title={submitLabel}>
              {busy ? <span className="spinner" aria-label="Working" /> : <ArrowUp size={17} />}
            </button>
          )}
        </div>
      </div>
      {fileError && <p className="mt-1.5 text-xs text-alert">{fileError}</p>}
    </div>
  );
});
