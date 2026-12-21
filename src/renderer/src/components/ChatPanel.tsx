import { forwardRef, Fragment, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from 'react';
import { Check, Paperclip, Plus, X } from 'lucide-react';
import type { Attachment, ChatProposal } from '../../../shared/types';
import { conflictsForDrafts } from '../../../shared/conflicts';
import { InputBar, type InputHandle } from './InputBar';
import { HighMark, Warn } from './ui';
import { useApp } from '../lib/app';
import { fmtItemWhen } from '../lib/format';
import { TZ } from '../lib/form';

type ProposalState = 'pending' | 'applying' | 'applied' | 'dismissed';
type Item =
  | { role: 'user'; text: string; files: string[] }
  | { role: 'assistant'; text: string; tools: string[]; proposals: { p: ChatProposal; state: ProposalState }[]; error?: string; done: boolean };

const STARTERS = ['What should I focus on this week?', 'Plan study time for my next exam', 'Am I overloaded in the next two weeks?'];

export interface ChatHandle {
  send: (text: string) => void;
  focus: () => void;
}

/** Tiny, safe markdown: paragraphs, bullet/numbered lists, **bold**. React escapes everything else. */
function renderText(text: string): ReactNode {
  const inline = (s: string) =>
    s.split(/(\*\*[^*]+\*\*)/g).map((part, i) => (part.startsWith('**') && part.endsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : <Fragment key={i}>{part}</Fragment>));
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const flush = () => {
    if (!list) return;
    const Tag = list.ordered ? 'ol' : 'ul';
    blocks.push(
      <Tag key={blocks.length} className={`${list.ordered ? 'list-decimal' : 'list-disc'} my-1 ml-5 space-y-0.5`}>
        {list.items.map((it, i) => (
          <li key={i}>{inline(it)}</li>
        ))}
      </Tag>,
    );
    list = null;
  };
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd();
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
    const num = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (bullet || num) {
      const ordered = !!num;
      if (!list || list.ordered !== ordered) {
        flush();
        list = { ordered, items: [] };
      }
      list.items.push((bullet ?? num)![1]);
      continue;
    }
    flush();
    if (!line.trim()) continue;
    const heading = /^#{1,4}\s+(.*)$/.exec(line);
    blocks.push(
      <p key={blocks.length} className={heading ? 'mt-2 font-semibold' : 'my-1'}>
        {inline(heading ? heading[1] : line)}
      </p>,
    );
  }
  flush();
  return blocks;
}

/** What the assistant wants to change. Nothing happens until you say so. */
function ProposalCard({ p, state, onApply, onDismiss }: { p: ChatProposal; state: ProposalState; onApply: () => void; onDismiss: () => void }) {
  const { events, tint } = useApp();
  const pending = state === 'pending' || state === 'applying';
  const conflicts = pending && p.adds.length ? conflictsForDrafts(p.adds.map((d) => ({ ...d, createdAt: '', updatedAt: '' })), events, TZ) : [];
  const count = p.adds.length + p.updates.length + p.deletes.length;
  return (
    <div className="mt-3 rounded-xl border border-line bg-surface p-3.5">
      <p className="font-medium">{p.summary}</p>
      <ul className="mt-2.5 grid gap-2.5">
        {p.adds.map((d) => (
          <Change key={d.id} tint={tint(d.course)} label="Add">
            <span className="font-medium">
              {d.title}
              <HighMark priority={d.priority} reason={d.priorityReason} />
            </span>
            <span className="block text-xs text-muted">{fmtItemWhen(d)}</span>
            {d.flags.filter((f) => f.level === 'check').map((f, i) => (
              <Warn key={i}>{f.message}</Warn>
            ))}
          </Change>
        ))}
        {p.updates.map((u) => (
          <Change key={u.after.id} tint={tint(u.after.course)} label="Change">
            <span className="font-medium">{u.after.title}</span>
            {fmtItemWhen(u.before) !== fmtItemWhen(u.after) && <span className="block text-xs text-faint line-through">{fmtItemWhen(u.before)}</span>}
            <span className="block text-xs text-muted">{fmtItemWhen(u.after)}</span>
            {u.reason && <span className="block text-xs text-muted">{u.reason}</span>}
          </Change>
        ))}
        {p.deletes.map((d) => (
          <Change key={d.event.id} tint={tint(d.event.course)} label="Delete">
            <span className="font-medium line-through">{d.event.title}</span>
            <span className="block text-xs text-muted">{[fmtItemWhen(d.event), d.reason].filter(Boolean).join(' · ')}</span>
          </Change>
        ))}
      </ul>
      {conflicts.length > 0 && (
        <div className="mt-2.5 grid gap-1">
          {conflicts.slice(0, 3).map((c, i) => (
            <Warn key={i}>{c.message}</Warn>
          ))}
        </div>
      )}
      <div className="mt-3 flex items-center gap-2">
        {pending ? (
          <>
            <button type="button" className="btn-primary" onClick={onApply} disabled={state === 'applying'}>
              {count > 1 ? `Apply all ${count}` : 'Apply'}
            </button>
            <button type="button" className="btn-quiet" onClick={onDismiss} disabled={state === 'applying'}>
              Dismiss
            </button>
          </>
        ) : (
          <span className="flex items-center gap-1.5 text-xs text-muted">
            {state === 'applied' && <Check size={13} />} {state === 'applied' ? 'Applied' : 'Dismissed'}
          </span>
        )}
      </div>
    </div>
  );
}

function Change({ tint, label, children }: { tint: string; label: string; children: ReactNode }) {
  return (
    <li className={`flex gap-2.5 ${tint}`}>
      <span className="bar h-auto self-stretch" />
      <div className="min-w-0 flex-1">{children}</div>
      <span className="text-xs text-faint">{label}</span>
    </li>
  );
}

export const ChatPanel = forwardRef<ChatHandle, { onClose: () => void }>(function ChatPanel({ onClose }, ref) {
  const { hasKey, openSettings, flash } = useApp();
  const [items, setItems] = useState<Item[]>([]);
  const [text, setText] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [busy, setBusy] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<InputHandle>(null);

  useEffect(
    () =>
      window.api.onChatEvent((ev) => {
        setItems((xs) => {
          const last = xs[xs.length - 1];
          if (!last || last.role !== 'assistant') return xs;
          const a = { ...last };
          if (ev.type === 'text') a.text += ev.delta;
          else if (ev.type === 'tool') a.tools = [...a.tools, ev.label];
          else if (ev.type === 'proposal') a.proposals = [...a.proposals, { p: ev.proposal, state: 'pending' }];
          else if (ev.type === 'error') a.error = ev.error;
          else if (ev.type === 'done') a.done = true;
          return [...xs.slice(0, -1), a];
        });
      }),
    [],
  );

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [items]);

  const send = async (override?: string) => {
    const t = (override ?? text).trim();
    const sentFiles = override ? [] : files;
    if ((!t && !sentFiles.length) || busy) return;
    setItems((xs) => [...xs, { role: 'user', text: t, files: sentFiles.map((f) => f.name) }, { role: 'assistant', text: '', tools: [], proposals: [], done: false }]);
    if (!override) {
      setText('');
      setFiles([]);
    }
    setBusy(true);
    try {
      await window.api.chatSend(t, sentFiles);
    } catch (e) {
      setItems((xs) => {
        const last = xs[xs.length - 1];
        return last?.role === 'assistant' ? [...xs.slice(0, -1), { ...last, error: (e as Error).message, done: true }] : xs;
      });
    } finally {
      setBusy(false);
    }
  };
  useImperativeHandle(ref, () => ({
    // While an answer is still coming in, leave the question in the box instead of losing it.
    send: (t) => (busy ? setText(t) : void send(t)),
    focus: () => input.current?.focus(),
  }));

  const setProposalState = (id: string, state: ProposalState) =>
    setItems((xs) => xs.map((it) => (it.role === 'assistant' ? { ...it, proposals: it.proposals.map((x) => (x.p.id === id ? { ...x, state } : x)) } : it)));

  const apply = async (p: ChatProposal) => {
    setProposalState(p.id, 'applying');
    try {
      await window.api.applyProposal(p.adds, p.updates.map((u) => u.after), p.deletes.map((d) => d.event.id), `planner: ${p.summary.slice(0, 60)}`);
      setProposalState(p.id, 'applied');
      void window.api.chatNote(p.id, 'applied');
      flash('Calendar updated', 'events');
    } catch {
      setProposalState(p.id, 'pending');
      flash("Couldn't apply that.");
    }
  };

  const dismiss = (p: ChatProposal) => {
    setProposalState(p.id, 'dismissed');
    void window.api.chatNote(p.id, 'dismissed');
  };

  const reset = () => {
    void window.api.chatReset();
    setItems([]);
    input.current?.focus();
  };

  return (
    <div className="flex h-full flex-col" aria-label="Assistant">
      <div className="flex items-center gap-1 px-4 pt-3 pb-1">
        <h2 className="mr-auto font-semibold">Assistant</h2>
        {items.length > 0 && (
          <button type="button" className="icon-btn" onClick={reset} disabled={busy} aria-label="New chat" title="New chat">
            <Plus size={17} />
          </button>
        )}
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close assistant" title="Close">
          <X size={17} />
        </button>
      </div>
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto px-4 pb-3">
        {items.length === 0 && (
          <div className="mt-2 grid justify-items-start gap-2">
            <p className="mb-1 text-muted">I can see your calendar and suggest changes. Nothing changes until you approve it.</p>
            {hasKey ? (
              STARTERS.map((s) => (
                <button key={s} type="button" className="pill text-left whitespace-normal" onClick={() => void send(s)} disabled={busy}>
                  {s}
                </button>
              ))
            ) : (
              <button type="button" className="btn" onClick={() => openSettings('ai')}>
                Add your API key to start
              </button>
            )}
          </div>
        )}
        {items.map((it, i) =>
          it.role === 'user' ? (
            <div key={i} className="mt-5 ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-hover px-3.5 py-2">
              {it.text && <div className="break-words whitespace-pre-wrap">{it.text}</div>}
              {it.files.length > 0 && (
                <div className="mt-1 flex items-center gap-1 text-xs text-muted">
                  <Paperclip size={12} /> {it.files.join(', ')}
                </div>
              )}
            </div>
          ) : (
            <div key={i} className="mt-3">
              {it.text && <div className="leading-relaxed break-words">{renderText(it.text)}</div>}
              {!it.done && !it.error && (
                <div className="mt-1 flex items-center gap-2 text-xs text-muted">
                  <span className="spinner size-3" /> {it.tools.at(-1) ?? 'Thinking'}…
                </div>
              )}
              {it.proposals.map(({ p, state }) => (
                <ProposalCard key={p.id} p={p} state={state} onApply={() => void apply(p)} onDismiss={() => dismiss(p)} />
              ))}
              {it.error && (
                <div className="notice notice-alert mt-2" role="alert">
                  {it.error}
                </div>
              )}
            </div>
          ),
        )}
      </div>
      <div className="p-3">
        <InputBar ref={input} slim value={text} onChange={setText} onSubmit={() => void send()} busy={busy} files={files} onFilesChange={setFiles} submitLabel="Send" onStop={() => void window.api.chatStop()} placeholder="Ask about your schedule" />
      </div>
    </div>
  );
});
