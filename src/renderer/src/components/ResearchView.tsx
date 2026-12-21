import { forwardRef, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { DateTime } from 'luxon';
import { Check, ChevronRight, Copy, Link2, Mail, Plus, RefreshCw } from 'lucide-react';
import type { Attachment, NotionDatabaseInfo } from '../../../shared/types';
import { OUTREACH_STAGES, STAGE_LABEL, duetInstructions, localDay, outreachDue, type Outreach, type OutreachStage } from '../../../shared/research';
import { useApp, useNow } from '../lib/app';
import { fmtDay } from '../lib/format';
import { InputBar, type InputHandle } from './InputBar';
import { Modal } from './Modal';
import { Empty, Segmented } from './ui';

export function blankPerson(): Outreach {
  const iso = new Date().toISOString();
  return { id: '', name: '', institution: '', area: '', email: '', stage: 'todo', sentOn: null, followedUpOn: null, nextOn: null, nextAction: '', notes: '', subject: '', draft: '', createdAt: iso, updatedAt: iso };
}

export interface ResearchHandle {
  /** Put shared text and files in the box. */
  add: (text: string, files: File[]) => void;
}

/** Researchers you're writing to. Filled by the tracker Duet keeps, by pasting what Duet wrote, or by hand. */
export const ResearchView = forwardRef<ResearchHandle, { people: Outreach[]; onOpen: (o: Outreach) => void }>(function ResearchView({ people, onOpen }, ref) {
  const { settings, hasKey, phone, flash, openSettings } = useApp();
  const now = useNow();
  const [text, setText] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [linking, setLinking] = useState(false);
  const [checking, setChecking] = useState(false);
  const [showClosed, setShowClosed] = useState(false);
  const sources = settings?.researchSources ?? [];
  const desktop = settings?.platform !== 'android' && settings?.platform !== 'web';

  const { due, groups, total } = useMemo(() => {
    const today = localDay(now.toJSDate());
    const shown = people.filter((o) => !o.hidden);
    const due = shown.map((o) => ({ o, due: outreachDue(o, today) })).filter((x) => x.due).sort((a, b) => a.due!.on.localeCompare(b.due!.on));
    const mine = new Set(due.map((x) => x.o.id));
    const latest = (o: Outreach) => o.sentOn ?? o.createdAt;
    const groups = (['replied', 'drafted', 'sent', 'todo', 'closed'] as OutreachStage[]).map((stage) => ({ stage, list: shown.filter((o) => o.stage === stage && !mine.has(o.id)).sort((a, b) => latest(b).localeCompare(latest(a)) || a.name.localeCompare(b.name)) }));
    return { due, groups, total: shown.length };
  }, [people, now]);

  const input = useRef<InputHandle>(null);
  useImperativeHandle(ref, () => ({
    add: (t, f) => {
      if (t) setText((old) => [old, t].filter(Boolean).join('\n\n'));
      if (f.length) input.current?.addFiles(f);
    },
  }));

  const read = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await window.api.readResearch(text.trim(), files);
      if (!r.ok) return setError(r.error ?? "I couldn't read that.");
      setText('');
      setFiles([]);
      flash([r.added && `Added ${r.added}`, r.updated && `updated ${r.updated}`].filter(Boolean).join(', ').replace(/^u/, 'U'), 'research');
    } finally {
      setBusy(false);
    }
  };
  const check = async () => {
    setChecking(true);
    try {
      flash((await window.api.syncResearch()).message);
    } finally {
      setChecking(false);
    }
  };
  const failed = sources.find((s) => s.lastError);
  const last = sources.map((s) => s.lastSync).filter(Boolean).sort().at(-1);

  return (
    <div className="page">
      <header className="mb-4 flex items-center gap-1">
        <h1 className="page-title mr-auto">Research</h1>
        {sources.length > 0 && (
          <button type="button" className="icon-btn" onClick={() => void check()} disabled={checking} aria-label="Check the tracker now" title="Check the tracker now">
            <RefreshCw size={16} className={checking ? 'animate-spin' : ''} />
          </button>
        )}
        {desktop && (
          <button type="button" className="icon-btn" onClick={() => setLinking(true)} aria-label="Link Duet" title="Link Duet">
            <Link2 size={17} />
          </button>
        )}
        <button type="button" className="icon-btn" onClick={() => onOpen(blankPerson())} aria-label="Add someone" title="Add someone">
          <Plus size={18} />
        </button>
      </header>

      <InputBar ref={input} value={text} onChange={setText} onSubmit={() => void read()} busy={busy} files={files} onFilesChange={setFiles} maxLength={32000} submitLabel="Read" placeholder={phone ? 'Paste what Duet wrote…' : 'Paste what Duet wrote, or say “emailed Dr. Lee today”'} />
      <div className="mt-2 mb-6 text-xs text-muted">
        {error ? (
          <span className="text-alert" role="alert">
            {error}{' '}
            {!hasKey && (
              <button type="button" className="link" onClick={() => openSettings('ai')}>
                Open Settings
              </button>
            )}
          </span>
        ) : failed ? (
          <span className="text-alert">
            {failed.name}: {failed.lastError}
          </span>
        ) : sources.length ? (
          `Reading ${sources.map((s) => s.name).join(' and ')}${last ? `, checked ${DateTime.fromISO(last).toRelative()}` : ''}`
        ) : desktop ? (
          <button type="button" className="link" onClick={() => setLinking(true)}>
            Link the tracker Duet keeps
          </button>
        ) : null}
      </div>

      {!total && <Empty title="No one here yet">Link the tracker Duet keeps, or paste one of Duet's messages above.</Empty>}
      <div className="grid gap-5">
        {due.length > 0 && (
          <section>
            <h2 className="section-title mb-1">Your move</h2>
            <ul>
              {due.map((x) => (
                <PersonRow key={x.o.id} o={x.o} onOpen={onOpen} right={x.due!.label} />
              ))}
            </ul>
          </section>
        )}
        {groups.map(({ stage, list }) =>
          !list.length ? null : stage === 'closed' ? (
            <section key={stage}>
              <button type="button" className="section-title mb-1 flex items-center gap-1 hover:text-ink" aria-expanded={showClosed} onClick={() => setShowClosed((s) => !s)}>
                <ChevronRight size={13} className={`transition-transform ${showClosed ? 'rotate-90' : ''}`} /> Closed ({list.length})
              </button>
              {showClosed && <ul>{list.map((o) => <PersonRow key={o.id} o={o} onOpen={onOpen} right="" />)}</ul>}
            </section>
          ) : (
            <section key={stage}>
              <h2 className="section-title mb-1">
                {STAGE_LABEL[stage]} <span className="font-normal text-faint">{list.length}</span>
              </h2>
              <ul>
                {list.map((o) => (
                  <PersonRow key={o.id} o={o} onOpen={onOpen} right={stage === 'sent' && o.sentOn ? fmtDay(o.sentOn) : o.nextOn ? [o.nextAction, fmtDay(o.nextOn)].filter(Boolean).join(', ') : ''} />
                ))}
              </ul>
            </section>
          ),
        )}
      </div>
      {linking && <LinkDialog onClose={() => setLinking(false)} />}
    </div>
  );
});

function PersonRow({ o, onOpen, right }: { o: Outreach; onOpen: (o: Outreach) => void; right: string }) {
  return (
    <li className="row" role="button" tabIndex={0} onClick={() => onOpen(o)} onKeyDown={(e) => e.key === 'Enter' && onOpen(o)}>
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{o.name}</span>
        <span className="block truncate text-xs text-muted">{[o.institution, o.area].filter(Boolean).join(' · ')}</span>
      </span>
      {right && <span className="max-w-[45%] shrink-0 truncate text-xs leading-5 text-muted">{right}</span>}
    </li>
  );
}

const gmailUrl = (o: Outreach) => `https://mail.google.com/mail/?${new URLSearchParams({ view: 'cm', fs: '1', to: o.email, su: o.subject, body: o.draft })}`;

export function PersonDialog({ person, onClose }: { person: Outreach; onClose: () => void }) {
  const { flash } = useApp();
  const isNew = !person.id;
  const [o, setO] = useState(person);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const set = (patch: Partial<Outreach>) => setO({ ...o, ...patch });

  const save = async (patch: Partial<Outreach> = {}, message?: string) => {
    const next = { ...o, ...patch, name: o.name.trim() };
    if (!next.name) return setError('Add a name first.');
    const r = await window.api.savePerson({ ...next, id: next.id || 'new' });
    if (!r.ok) return setError(r.error ?? "Couldn't save.");
    onClose();
    flash(message ?? (isNew ? `Added ${next.name}` : 'Saved'), 'research');
  };
  // Changing the stage by hand fills in the date that goes with it.
  const setStage = (stage: OutreachStage) => set({ stage, ...(stage === 'sent' && !o.sentOn ? { sentOn: localDay() } : {}) });
  const followUp = outreachDue(o, localDay());
  const url = gmailUrl(o);

  return (
    <Modal
      wide
      title={isNew ? 'Add someone' : o.name}
      onClose={onClose}
      footer={
        <>
          {!isNew && (
            <button
              type="button"
              className="btn-quiet mr-auto -ml-2 text-alert hover:text-alert"
              onClick={async () => {
                await window.api.deletePerson(o.id);
                onClose();
                flash(`Deleted ${o.name}`, 'research');
              }}
            >
              Delete
            </button>
          )}
          {!isNew && person.stage === 'drafted' && (
            <button type="button" className="btn" onClick={() => void save({ stage: 'sent', sentOn: localDay() }, `Marked sent: ${o.name}`)}>
              Mark sent
            </button>
          )}
          {!isNew && person.stage === 'sent' && followUp && (
            <button type="button" className="btn" onClick={() => void save({ followedUpOn: localDay(), nextOn: null, nextAction: '' }, `Followed up with ${o.name}`)}>
              Mark followed up
            </button>
          )}
          <button type="button" className="btn-primary" onClick={() => void save()}>
            {isNew ? 'Add' : 'Save'}
          </button>
        </>
      }
    >
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
        <div className="no-bar overflow-x-auto">
          <Segmented value={o.stage} options={OUTREACH_STAGES.map((s) => [s, STAGE_LABEL[s]] as const)} onChange={setStage} label="Status" small />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" value={o.name} onChange={(name) => set({ name })} auto={isNew} />
          <Field label="Email" value={o.email} onChange={(email) => set({ email })} />
          <Field label="Institution" value={o.institution} onChange={(institution) => set({ institution })} />
          <Field label="Research area" value={o.area} onChange={(area) => set({ area })} />
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <DateField label="Emailed" value={o.sentOn} onChange={(sentOn) => set({ sentOn })} />
          <DateField label="Followed up" value={o.followedUpOn} onChange={(followedUpOn) => set({ followedUpOn })} />
          <DateField label="Remind me" value={o.nextOn} onChange={(nextOn) => set({ nextOn })} />
          <Field label="Next step" value={o.nextAction} onChange={(nextAction) => set({ nextAction })} />
        </div>
        <label className="field">
          <span className="label">Notes</span>
          <textarea className="input min-h-14" value={o.notes} onChange={(e) => set({ notes: e.target.value })} />
        </label>
        <Field label="Subject" value={o.subject} onChange={(subject) => set({ subject })} />
        <label className="field">
          <span className="label">Draft</span>
          <textarea className={`input ${o.draft ? 'min-h-48' : 'min-h-14'}`} value={o.draft} onChange={(e) => set({ draft: e.target.value })} />
        </label>
        {o.draft && (
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn" disabled={url.length > 12000} onClick={() => void window.api.openUrl(url)}>
              <Mail size={15} /> Open in Gmail
            </button>
            <button
              type="button"
              className="btn-quiet"
              onClick={async () => {
                await navigator.clipboard?.writeText(o.draft);
                setCopied(true);
              }}
            >
              {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? 'Copied' : 'Copy draft'}
            </button>
            {!o.email && <span className="text-xs text-muted">No address yet</span>}
          </div>
        )}
        {error && <p className="text-alert">{error}</p>}
      </div>
    </Modal>
  );
}

function Field({ label, value, onChange, auto }: { label: string; value: string; onChange: (v: string) => void; auto?: boolean }) {
  return (
    <label className="field">
      <span className="label">{label}</span>
      <input className="input" value={value} onChange={(e) => onChange(e.target.value)} data-autofocus={auto || undefined} />
    </label>
  );
}
function DateField({ label, value, onChange }: { label: string; value: string | null; onChange: (v: string | null) => void }) {
  return (
    <label className="field">
      <span className="label">{label}</span>
      <input type="date" className="input" value={value ?? ''} onChange={(e) => onChange(e.target.value || null)} />
    </label>
  );
}

function LinkDialog({ onClose }: { onClose: () => void }) {
  const { settings, openSettings } = useApp();
  const sources = settings?.researchSources ?? [];
  const [url, setUrl] = useState('');
  const [dbs, setDbs] = useState<NotionDatabaseInfo[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; message: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const run = async (fn: () => Promise<{ ok: boolean; message: string } | null>) => {
    setBusy(true);
    setMsg(null);
    try {
      setMsg(await fn());
    } finally {
      setBusy(false);
    }
  };
  const addSheet = () =>
    run(async () => {
      const r = await window.api.addResearchSource({ type: 'sheet', name: sources.length ? `Tracker ${sources.length + 1}` : 'Outreach tracker', target: url });
      if (r.ok) setUrl('');
      return r;
    });

  return (
    <Modal title="Link Duet" onClose={onClose} footer={<button type="button" className="btn-primary" onClick={onClose}>Done</button>}>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
        <p className="text-muted">This app can't look inside Duet. Instead, Duet keeps a tracker up to date and this app reads it every 15 minutes while it's running.</p>

        {sources.length > 0 && (
          <ul className="grid gap-1">
            {sources.map((s) => (
              <li key={s.id} className="flex items-center gap-2">
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{s.name}</span>
                  <span className={`block text-xs ${s.lastError ? 'text-alert' : 'text-muted'}`}>{s.lastError ?? `${s.lastCount ?? 0} people`}</span>
                </span>
                <button type="button" className="btn-quiet" disabled={busy} onClick={() => void run(async () => (await window.api.removeResearchSource(s.id), { ok: true, message: 'Unlinked. The people stay on your list.' }))}>
                  Unlink
                </button>
              </li>
            ))}
          </ul>
        )}

        <section className="grid gap-2">
          <h3 className="font-medium">1. Choose the tracker</h3>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (url.trim() && !busy) void addSheet();
            }}
          >
            <input className="input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Google Sheets link" aria-label="Google Sheets link" spellCheck={false} data-autofocus />
            <button type="submit" className="btn" disabled={!url.trim() || busy}>
              {busy ? <span className="spinner" /> : 'Link'}
            </button>
          </form>
          <p className="text-xs text-muted">In the sheet, choose Share and set General access to “Anyone with the link” (Viewer). Anyone who gets the link can then read it. To keep the tracker private, use a Notion database instead.</p>
          {settings?.hasNotionToken ? (
            dbs ? (
              <div className="grid gap-1">
                {dbs.length === 0 && <p className="text-xs text-muted">No databases are shared with the app's Notion integration yet.</p>}
                {dbs.map((d) => (
                  <button key={d.id} type="button" className="btn justify-start" disabled={busy || sources.some((s) => s.notionDatabaseId === d.id)} onClick={() => void run(() => window.api.addResearchSource({ type: 'notion', name: d.title, target: d.id }))}>
                    {d.title}
                  </button>
                ))}
              </div>
            ) : (
              <button
                type="button"
                className="btn w-fit"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const r = await window.api.listNotionDatabases();
                    if (!r.ok) return { ok: false, message: r.error ?? "Couldn't load your databases." };
                    setDbs(r.databases);
                    return null;
                  })
                }
              >
                Choose a Notion database
              </button>
            )
          ) : (
            <button type="button" className="link w-fit text-xs" onClick={() => (onClose(), openSettings('calendars'))}>
              Connect Notion first
            </button>
          )}
          {msg && <p className={msg.ok ? 'text-good' : 'text-alert'}>{msg.message}</p>}
        </section>

        <section className="grid gap-2">
          <h3 className="font-medium">2. Tell Duet to keep it current</h3>
          <button
            type="button"
            className="btn w-fit"
            onClick={async () => {
              await navigator.clipboard?.writeText(duetInstructions(sources));
              setCopied(true);
            }}
          >
            {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? 'Copied. Paste it to Duet' : 'Copy the message for Duet'}
          </button>
        </section>
      </div>
    </Modal>
  );
}
