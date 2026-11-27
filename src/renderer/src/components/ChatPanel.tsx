import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Attachment, CalEvent, ChatProposal } from '../../../shared/types';
import { conflictsForDrafts } from '../../../shared/conflicts';
import { InputBar, type InputHandle } from './InputBar';
import { PriorityBadge } from './PriorityBadge';
import { fmtItemWhen, fmtWhen } from '../lib/format';
import { TZ } from '../lib/form';

type ProposalState = 'pending' | 'applying' | 'applied' | 'dismissed';
type Item =
  | { role: 'user'; text: string; files: string[] }
  | { role: 'assistant'; text: string; tools: string[]; proposals: { p: ChatProposal; state: ProposalState }[]; error?: string; done: boolean };

const STARTERS = ['What should I focus on this week?', 'Plan study sessions for my next exam', 'Am I overloaded anywhere in the next two weeks?'];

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

function ProposalCard({ p, state, existing, onApply, onDismiss }: { p: ChatProposal; state: ProposalState; existing: CalEvent[]; onApply: () => void; onDismiss: () => void }) {
  const conflicts = p.adds.length ? conflictsForDrafts(p.adds.map((d) => ({ ...d, createdAt: '', updatedAt: '' })), existing, TZ) : [];
  const count = p.adds.length + p.updates.length + p.deletes.length;
  return (
    <div className="mt-2 rounded-lg border border-indigo-200 bg-indigo-50/60 p-2.5 text-sm dark:border-indigo-500/30 dark:bg-indigo-500/10">
      <div className="mb-1.5 font-semibold">💡 {p.summary}</div>
      <ul className="grid gap-1.5">
        {p.adds.map((d) => (
          <li key={d.id} className="flex items-start gap-2">
            <span className="mt-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">ADD</span>
            <PriorityBadge priority={d.priority} reason={d.priorityReason} compact />
            <div className="min-w-0">
              <div className="font-medium">{d.title}</div>
              <div className="text-xs text-slate-600 dark:text-slate-300">
                {d.kind === 'deadline' ? '⏰ ' : ''}
                {fmtItemWhen(d)}
              </div>
              {d.flags.filter((f) => f.level === 'check').map((f, i) => (
                <div key={i} className="badge-check mt-0.5">⚠ {f.message}</div>
              ))}
            </div>
          </li>
        ))}
        {p.updates.map((u) => (
          <li key={u.after.id} className="flex items-start gap-2">
            <span className="mt-0.5 text-xs font-semibold text-sky-700 dark:text-sky-400">MOVE</span>
            <PriorityBadge priority={u.after.priority} reason={u.after.priorityReason} compact />
            <div className="min-w-0">
              <div className="font-medium">{u.after.title}</div>
              <div className="text-xs text-slate-500 line-through">{fmtWhen(u.before)}</div>
              <div className="text-xs text-slate-700 dark:text-slate-200">→ {fmtWhen(u.after)}</div>
              <div className="text-xs text-slate-500">{u.reason}</div>
            </div>
          </li>
        ))}
        {p.deletes.map((d) => (
          <li key={d.event.id} className="flex items-start gap-2">
            <span className="mt-0.5 text-xs font-semibold text-red-700 dark:text-red-400">DELETE</span>
            <div className="min-w-0">
              <div className="font-medium line-through">{d.event.title}</div>
              <div className="text-xs text-slate-500">
                {fmtWhen(d.event)} · {d.reason}
              </div>
            </div>
          </li>
        ))}
      </ul>
      {conflicts.length > 0 && state === 'pending' && (
        <ul className="mt-1.5 grid gap-1">
          {conflicts.slice(0, 3).map((c, i) => (
            <li key={i} className="badge-conflict">
              ⚠ {c.message}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2 flex items-center gap-2">
        {state === 'pending' || state === 'applying' ? (
          <>
            <button type="button" className="btn-primary" onClick={onApply} disabled={state === 'applying'}>
              Apply {count > 1 ? `all ${count}` : ''}
            </button>
            <button type="button" className="btn" onClick={onDismiss} disabled={state === 'applying'}>
              Dismiss
            </button>
          </>
        ) : (
          <span className="text-xs font-medium text-slate-500">{state === 'applied' ? '✓ Applied (Ctrl+Z to undo)' : 'Dismissed'}</span>
        )}
      </div>
    </div>
  );
}

export function ChatPanel({ existing, hasKey, onOpenSettings }: { existing: CalEvent[]; hasKey: boolean; onOpenSettings: () => void }) {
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
    if ((!t && !files.length) || busy) return;
    const sentFiles = files;
    setItems((xs) => [...xs, { role: 'user', text: t, files: sentFiles.map((f) => f.name) }, { role: 'assistant', text: '', tools: [], proposals: [], done: false }]);
    setText('');
    setFiles([]);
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

  const setProposalState = (id: string, state: ProposalState) =>
    setItems((xs) => xs.map((it) => (it.role === 'assistant' ? { ...it, proposals: it.proposals.map((x) => (x.p.id === id ? { ...x, state } : x)) } : it)));

  const apply = async (p: ChatProposal) => {
    setProposalState(p.id, 'applying');
    try {
      await window.api.applyProposal(p.adds, p.updates.map((u) => u.after), p.deletes.map((d) => d.event.id), `planner: ${p.summary.slice(0, 60)}`);
      setProposalState(p.id, 'applied');
      void window.api.chatNote(p.id, 'applied');
    } catch {
      setProposalState(p.id, 'pending');
    }
  };

  const dismiss = (p: ChatProposal) => {
    setProposalState(p.id, 'dismissed');
    void window.api.chatNote(p.id, 'dismissed');
  };

  const reset = () => {
    void window.api.chatReset();
    setItems([]);
    setBusy(false);
    input.current?.focus();
  };

  return (
    <div className="flex h-full flex-col" aria-label="Plan with AI">
      <div className="flex items-center justify-between px-3 pt-1 pb-2 text-xs text-slate-500">
        <span>Sees your calendar · changes need your OK</span>
        {items.length > 0 && (
          <button type="button" className="btn-ghost py-0.5 text-xs" onClick={reset} disabled={busy}>
            New chat
          </button>
        )}
      </div>
      <div ref={scroller} className="flex-1 overflow-y-auto px-3 pb-3 text-sm">
        {items.length === 0 && (
          <div className="mt-2 grid gap-2">
            <p className="text-slate-600 dark:text-slate-300">Ask me to plan your week, spread out study time, or sort out a busy day. You can also attach a syllabus or a screenshot.</p>
            {!hasKey && (
              <p className="badge-check">
                Add your API key in{' '}
                <button type="button" className="link" onClick={onOpenSettings}>
                  Settings
                </button>{' '}
                to use the planner.
              </p>
            )}
            {STARTERS.map((s) => (
              <button key={s} type="button" className="btn justify-start text-left text-xs" onClick={() => void send(s)} disabled={!hasKey || busy}>
                {s}
              </button>
            ))}
          </div>
        )}
        {items.map((it, i) =>
          it.role === 'user' ? (
            <div key={i} className="my-2 ml-8 rounded-lg bg-indigo-600 px-3 py-2 text-white">
              {it.text && <div className="whitespace-pre-wrap">{it.text}</div>}
              {it.files.length > 0 && <div className="mt-1 text-xs opacity-80">📎 {it.files.join(', ')}</div>}
            </div>
          ) : (
            <div key={i} className="my-2 mr-2">
              {it.tools.map((t, j) => (
                <div key={j} className="text-xs text-slate-500">
                  🔎 {t}
                </div>
              ))}
              {it.text && <div className="leading-relaxed">{renderText(it.text)}</div>}
              {!it.text && !it.done && !it.error && (
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span className="spinner border-slate-400/40 border-t-slate-500" /> Thinking…
                </div>
              )}
              {it.proposals.map(({ p, state }) => (
                <ProposalCard key={p.id} p={p} state={state} existing={existing} onApply={() => void apply(p)} onDismiss={() => dismiss(p)} />
              ))}
              {it.error && (
                <div className="mt-1 rounded-md bg-red-50 p-2 text-xs text-red-900 dark:bg-red-500/10 dark:text-red-200" role="alert">
                  ⚠ {it.error}
                </div>
              )}
            </div>
          ),
        )}
      </div>
      <div className="border-t border-slate-200 p-2 dark:border-slate-800">
        <InputBar
          ref={input}
          value={text}
          onChange={setText}
          onSubmit={() => void send()}
          busy={busy}
          files={files}
          onFilesChange={setFiles}
          submitLabel="Send"
          onStop={() => void window.api.chatStop()}
          placeholder="Ask about your schedule…"
        />
      </div>
    </div>
  );
}
