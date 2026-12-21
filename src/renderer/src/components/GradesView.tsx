import { Fragment, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Ellipsis, FileText, Plus, X } from 'lucide-react';
import type { Attachment, CalEvent, Course, DraftEvent, GradeEntryProposal, GradeItem, SyllabusImport } from '../../../shared/types';
import { computeCourse, courseLabel, fmtPct, letterFor, openCategories, whatIf, type CourseResult } from '../../../shared/grades';
import { useApp } from '../lib/app';
import { useBack } from '../lib/back';
import { fmtItemWhen } from '../lib/format';
import { InputBar } from './InputBar';
import { Modal } from './Modal';
import { CourseEditor, blankCourse, scaleToText, textToScale } from './CourseEditor';
import { Empty, HighMark, Menu, Warn } from './ui';

type EditorState = { course: Course; scaleText: string; mode: 'new' | 'edit' | 'import'; flags: string[]; deadlines: DraftEvent[]; picked: Set<string> } | null;

/** Same title and same day as something already on the calendar. */
function isDuplicate(d: DraftEvent, events: CalEvent[]): boolean {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const day = (e: { start: string; allDay: boolean }) => (e.allDay ? e.start : new Date(e.start).toLocaleDateString('en-CA'));
  return events.some((e) => norm(e.title) === norm(d.title) && day(e) === day(d));
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

export function GradesView() {
  const { courses, events, hasKey, flash, tint, openSettings } = useApp();
  const [text, setText] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [proposals, setProposals] = useState<GradeEntryProposal[]>([]);
  const [editor, setEditor] = useState<EditorState>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const course = courses.find((c) => c.id === openId);
  useBack(() => setOpenId(null), !!course);

  const results = useMemo(() => new Map(courses.map((c) => [c.id, computeCourse(c)])), [courses]);
  const averages = [...results.values()].map((r) => r.current).filter((x): x is number => x !== null);

  const submitGrades = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await window.api.parseGrades(text.trim(), files);
      if (!r.ok) setError(r.error ?? "I couldn't read those grades.");
      else if (!r.entries.length) setError(r.message ?? 'I found no grades in that.');
      else setProposals(r.entries);
    } finally {
      setBusy(false);
    }
  };

  const applyProposals = async () => {
    const ready = proposals.filter((p) => p.courseId && p.categoryId);
    await window.api.applyGradeEntries(ready.map((p) => ({ courseId: p.courseId!, categoryId: p.categoryId!, itemId: p.itemId, itemName: p.itemName, score: p.score, outOf: p.outOf })));
    setProposals([]);
    setText('');
    setFiles([]);
    flash(`Saved ${plural(ready.length, 'grade')}`, 'grades');
  };

  const openEditor = (c: Course, mode: 'new' | 'edit') => setEditor({ course: structuredClone(c), scaleText: scaleToText(c.scale), mode, flags: [], deadlines: [], picked: new Set() });

  const saveEditor = async () => {
    if (!editor) return;
    const scale = editor.scaleText.trim() ? textToScale(editor.scaleText) : [];
    if (scale === null) return;
    const c = { ...editor.course, code: editor.course.code.trim(), name: editor.course.name.trim(), scale, categories: editor.course.categories.filter((k) => k.name.trim() || k.weight) };
    if (!c.code && !c.name) return alert('Give the course a code or a name.');
    await window.api.saveCourse(c);
    const chosen = editor.deadlines.filter((d) => editor.picked.has(d.id));
    if (chosen.length) await window.api.addEvents(chosen);
    flash(`Saved ${c.code || c.name}${chosen.length ? ` and ${plural(chosen.length, 'date')}` : ''}`, 'grades');
    setEditor(null);
  };

  const input = (
    <div>
      <InputBar value={text} onChange={setText} onSubmit={() => void submitGrades()} busy={busy} files={files} onFilesChange={setFiles} submitLabel="Read grades" placeholder={course ? 'Got 42/50 on the last quiz…' : 'Got 42/50 on the BIOL quiz…'} />
      {error && (
        <div className="notice notice-alert mt-2" role="alert">
          <span className="flex-1">{error}</span>
          {!hasKey && (
            <button type="button" className="link" onClick={() => openSettings('ai')}>
              Open Settings
            </button>
          )}
          <button type="button" aria-label="Dismiss" onClick={() => setError(null)}>
            <X size={15} />
          </button>
        </div>
      )}
      {proposals.length > 0 && <GradeReview proposals={proposals} setProposals={setProposals} onApply={() => void applyProposals()} />}
    </div>
  );

  return (
    <div className="page">
      {course ? (
        <CourseDetail key={course.id} course={course} result={results.get(course.id)!} onBack={() => setOpenId(null)} onEdit={() => openEditor(course, 'edit')} input={input} />
      ) : (
        <>
          <header className="mb-4 flex items-center gap-1">
            <h1 className="page-title mr-auto">Grades</h1>
            <button type="button" className="btn-quiet" onClick={() => setImportOpen(true)} disabled={!hasKey} title={hasKey ? undefined : 'Add your API key in Settings first'}>
              <FileText size={15} /> Import syllabus
            </button>
            <button type="button" className="icon-btn" onClick={() => openEditor(blankCourse(), 'new')} aria-label="Add course" title="Add course">
              <Plus size={18} />
            </button>
          </header>
          {courses.length === 0 ? (
            <Empty title="No courses yet">Import a syllabus and I'll read the grade weights and due dates, or add a course yourself.</Empty>
          ) : (
            <>
              {input}
              <ul className="mt-6">
                {courses.map((c) => {
                  const r = results.get(c.id)!;
                  return (
                    <li key={c.id}>
                      <button type="button" className={`row w-[calc(100%+1rem)] items-center text-left ${tint(c.code || c.name)}`} onClick={() => setOpenId(c.id)}>
                        <span className="bar h-9" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{c.code || c.name}</span>
                          <span className="block truncate text-xs text-muted">{[c.code && c.name, r.totalWeight > 0 ? `${Math.round(r.gradedWeight)}% graded` : 'No weights yet'].filter(Boolean).join(' · ')}</span>
                        </span>
                        <span className="text-right">
                          <span className="text-xl font-semibold tracking-tight tabular-nums">{fmtPct(r.current)}</span>
                          {r.letter && <span className="ml-2 inline-block w-6 text-sm text-muted">{r.letter}</span>}
                        </span>
                        <ChevronRight size={16} className="text-faint" />
                      </button>
                    </li>
                  );
                })}
              </ul>
              {averages.length > 1 && (
                <p className="mt-3 border-t border-line pt-3 pr-7 text-right text-muted">
                  Average across courses <span className="ml-2 font-medium text-ink tabular-nums">{fmtPct(averages.reduce((a, b) => a + b, 0) / averages.length)}</span>
                </p>
              )}
            </>
          )}
        </>
      )}

      {importOpen && (
        <SyllabusImporter
          onClose={() => setImportOpen(false)}
          onRead={(r) => {
            setImportOpen(false);
            setEditor({ course: r.course, scaleText: scaleToText(r.course.scale), mode: 'import', flags: r.flags, deadlines: r.deadlines, picked: new Set(r.deadlines.filter((d) => !isDuplicate(d, events)).map((d) => d.id)) });
          }}
        />
      )}

      {editor && (
        <Modal
          wide
          title={editor.mode === 'new' ? 'Add course' : editor.mode === 'edit' ? editor.course.code || editor.course.name : 'Check the syllabus'}
          onClose={() => setEditor(null)}
          footer={
            <>
              {editor.mode === 'edit' && (
                <button
                  type="button"
                  className="btn-quiet mr-auto -ml-2 text-alert hover:text-alert"
                  onClick={async () => {
                    await window.api.deleteCourse(editor.course.id);
                    setEditor(null);
                    setOpenId(null);
                    flash(`Deleted ${editor.course.code || editor.course.name} and its grades`, 'grades');
                  }}
                >
                  Delete
                </button>
              )}
              <button type="button" className="btn-primary" onClick={() => void saveEditor()}>
                {editor.picked.size ? `Save with ${plural(editor.picked.size, 'date')}` : 'Save'}
              </button>
            </>
          }
        >
          {editor.flags.length > 0 && (
            <div className="mb-4 grid gap-1">
              {editor.flags.map((f, i) => (
                <Warn key={i}>{f}</Warn>
              ))}
            </div>
          )}
          <CourseEditor course={editor.course} color={colorOf(tint(editor.course.code || editor.course.name))} onChange={(c) => setEditor({ ...editor, course: c })} scaleText={editor.scaleText} onScaleText={(scaleText) => setEditor({ ...editor, scaleText })} />
          {editor.deadlines.length > 0 && (
            <div className="mt-5">
              <div className="mb-1 flex items-baseline justify-between">
                <span className="font-medium">Dates to add</span>
                <button type="button" className="link text-xs text-muted" onClick={() => setEditor({ ...editor, picked: editor.picked.size === editor.deadlines.length ? new Set() : new Set(editor.deadlines.map((d) => d.id)) })}>
                  {editor.picked.size === editor.deadlines.length ? 'Select none' : 'Select all'}
                </button>
              </div>
              <ul>
                {editor.deadlines.map((d) => (
                  <li key={d.id}>
                    <label className="flex cursor-pointer items-start gap-3 py-1.5">
                      <input
                        type="checkbox"
                        className="mt-0.5"
                        checked={editor.picked.has(d.id)}
                        onChange={(e) => {
                          const picked = new Set(editor.picked);
                          if (e.target.checked) picked.add(d.id);
                          else picked.delete(d.id);
                          setEditor({ ...editor, picked });
                        }}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block">
                          {d.title}
                          <HighMark priority={d.priority} reason={d.priorityReason} />
                        </span>
                        <span className="block text-xs text-muted">{[fmtItemWhen(d), isDuplicate(d, events) && 'already on your calendar'].filter(Boolean).join(' · ')}</span>
                        {d.flags.filter((f) => f.level === 'check').map((f, i) => (
                          <Warn key={i}>{f.message}</Warn>
                        ))}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}

const colorOf = (tint: string): number | null => {
  const m = /cc-(\d)/.exec(tint);
  return m ? Number(m[1]) : null;
};

function CourseDetail({ course, result: r, onBack, onEdit, input }: { course: Course; result: CourseResult; onBack: () => void; onEdit: () => void; input: React.ReactNode }) {
  const { tint, flash } = useApp();
  const [open, setOpen] = useState<string | null>(null);
  const [guessing, setGuessing] = useState(false);
  const [guesses, setGuesses] = useState<Record<string, number | undefined>>({});
  const left = openCategories(r);
  const predicted = guessing ? whatIf(r, guesses) : null;
  const shown = guessing ? predicted : r.current;
  const letter = guessing ? letterFor(predicted, course.scale) : r.letter;
  const all = left.map((k) => guesses[k.category.id]);
  const same = all.length && all.every((g) => g !== undefined && g === all[0]) ? all[0]! : null;
  const start = Math.round(r.current ?? 75);

  const saveItems = (items: GradeItem[], message: string) => void window.api.saveCourse({ ...course, items }).then(() => flash(message, 'grades'));
  const target =
    course.target === null || r.totalWeight === 0
      ? null
      : r.neededForTarget === null
        ? r.current === null
          ? null
          : r.current >= course.target
            ? `You reached your ${course.target}% target.`
            : `Your target was ${course.target}%.`
        : r.neededForTarget <= 0
          ? `Your ${course.target}% target is already secured.`
          : r.neededForTarget > 100
            ? `Reaching ${course.target}% would take ${Math.round(r.neededForTarget)}% on everything left.`
            : `You need ${Math.round(r.neededForTarget * 10) / 10}% on everything left to reach ${course.target}%.`;

  return (
    <div className={tint(course.code || course.name)}>
      <header className="mb-5 flex items-center gap-1">
        <button type="button" className="btn-quiet -ml-2 mr-auto" onClick={onBack}>
          <ChevronLeft size={16} /> Grades
        </button>
        {left.length > 0 && (
          <button
            type="button"
            aria-pressed={guessing}
            className={guessing ? 'btn-primary' : 'btn'}
            onClick={() => {
              setGuesses(guessing ? {} : Object.fromEntries(left.map((k) => [k.category.id, start])));
              setGuessing(!guessing);
            }}
          >
            {guessing ? 'Done guessing' : 'What if…'}
          </button>
        )}
        <Menu icon={<Ellipsis size={18} />} label="More">
          {(close) => (
            <button type="button" className="menu-item" onClick={() => (close(), onEdit())}>
              Edit course and weights
            </button>
          )}
        </Menu>
      </header>

      <div className="flex items-end gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="page-title truncate">{course.code || course.name}</h1>
          {course.code && course.name && <p className="truncate text-muted">{course.name}</p>}
        </div>
        <div className="text-right">
          <p className="text-4xl leading-none font-semibold tracking-tight tabular-nums" aria-live="polite">
            {fmtPct(shown)}
          </p>
          <p className="mt-1 text-sm text-muted">{guessing ? `If this happens${letter ? `: ${letter}` : ''}` : (letter ?? ' ')}</p>
        </div>
      </div>

      {r.totalWeight > 0 && (
        <div className="mt-4 h-1 overflow-hidden rounded-full bg-hover" role="progressbar" aria-valuenow={Math.round(r.gradedWeight)} aria-valuemin={0} aria-valuemax={100} aria-label="Graded so far">
          <div className="h-full rounded-full bg-(--cc)" style={{ width: `${Math.min(100, r.gradedWeight)}%` }} />
        </div>
      )}
      <p className="mt-2 text-xs text-muted">
        {r.totalWeight > 0 ? `${Math.round(r.gradedWeight)}% of the course is graded.` : 'Add the grade weights to see a weighted average.'} {target}
      </p>

      {guessing ? (
        <div className="mt-6 rounded-xl border border-line bg-surface p-4">
          <label className="grid gap-2">
            <span className="flex justify-between font-medium">
              <span>If I average this on everything left</span>
              <span className="tabular-nums">{same === null ? 'Mixed' : `${same}%`}</span>
            </span>
            <input type="range" min={0} max={100} value={same ?? start} onChange={(e) => setGuesses(Object.fromEntries(left.map((k) => [k.category.id, Number(e.target.value)])))} />
          </label>
          <p className="mt-1 text-xs text-muted">Or type a guess for each part below. Nothing here is saved.</p>
        </div>
      ) : (
        <div className="mt-6">{input}</div>
      )}

      {r.totalWeight > 0 && Math.abs(r.totalWeight - 100) > 0.5 && (
        <div className="mt-4">
          <Warn>The weights add up to {Math.round(r.totalWeight * 10) / 10}%, not 100%.</Warn>
        </div>
      )}
      {r.uncategorized.length > 0 && (
        <div className="mt-4">
          <Warn>{plural(r.uncategorized.length, 'grade')} without a category, so not counted. Pick a category below.</Warn>
        </div>
      )}

      <ul className="mt-6">
        {r.categories.map((k) => {
          const id = k.category.id;
          const items = course.items.filter((i) => i.categoryId === id);
          const isOpen = open === id && !guessing;
          const more = left.find((x) => x.category.id === id);
          const count = k.category.expectedCount ? `${k.gradedCount} of ${k.category.expectedCount} graded` : k.gradedCount ? `${k.gradedCount} graded` : 'Nothing graded yet';
          return (
            <li key={id} className="border-t border-line first:border-t-0">
              <div className="flex items-center gap-3 py-2.5">
                <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" aria-expanded={isOpen} disabled={guessing} onClick={() => setOpen(isOpen ? null : id)}>
                  <ChevronRight size={14} className={`shrink-0 text-faint transition-transform ${isOpen ? 'rotate-90' : ''} ${guessing ? 'invisible' : ''}`} />
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{k.category.name || 'Untitled'}</span>
                    <span className="block text-xs text-muted">{[`${k.category.weight}% of grade`, count, k.category.dropLowest > 0 && `lowest ${k.category.dropLowest > 1 ? `${k.category.dropLowest} ` : ''}dropped`].filter(Boolean).join(' · ')}</span>
                  </span>
                </button>
                {guessing && more ? (
                  <label className="flex items-center gap-1.5 text-muted">
                    {k.average !== null && <span className="text-xs">{fmtPct(k.average * 100, 0)} so far, rest</span>}
                    <input
                      type="number"
                      min={0}
                      max={120}
                      className="input w-18 text-right tabular-nums"
                      aria-label={`Guess for ${k.category.name}`}
                      value={guesses[id] ?? ''}
                      placeholder="–"
                      onChange={(e) => setGuesses({ ...guesses, [id]: e.target.value === '' ? undefined : Math.max(0, Math.min(120, Number(e.target.value))) })}
                    />
                    %
                  </label>
                ) : (
                  <span className={`tabular-nums ${k.average === null ? 'text-faint' : 'font-medium'}`}>{k.average === null ? '–' : fmtPct(k.average * 100)}</span>
                )}
              </div>
              {isOpen && <Items course={course} categoryId={id} items={items} dropped={new Set(k.dropped.map((d) => d.id))} save={saveItems} />}
            </li>
          );
        })}
        {r.uncategorized.length > 0 && !guessing && (
          <li className="border-t border-line py-2.5">
            <p className="font-medium">No category</p>
            <Items course={course} categoryId={null} items={r.uncategorized} dropped={new Set()} save={saveItems} />
          </li>
        )}
      </ul>
      {!r.categories.length && (
        <button type="button" className="btn" onClick={onEdit}>
          Add grade weights
        </button>
      )}
    </div>
  );
}

/** The grades in one category. Edits are saved when you leave a box. */
function Items({ course, categoryId, items, dropped, save }: { course: Course; categoryId: string | null; items: GradeItem[]; dropped: Set<string>; save: (items: GradeItem[], message: string) => void }) {
  const [draft, setDraft] = useState<{ name: string; score: string; outOf: string } | null>(null);
  const patch = (id: string, p: Partial<GradeItem>) => save(course.items.map((x) => (x.id === id ? { ...x, ...p } : x)), 'Saved');
  const add = () => {
    if (!draft || categoryId === null) return;
    const category = course.categories.find((c) => c.id === categoryId);
    const name = draft.name.trim() || `${category?.name ?? 'Grade'} ${items.length + 1}`;
    save([...course.items, { id: globalThis.crypto.randomUUID(), categoryId, name, score: draft.score === '' ? null : Number(draft.score), outOf: Number(draft.outOf) || 100 }], `Added ${name}`);
    setDraft(null);
  };
  const number = 'input w-16 text-right tabular-nums';
  return (
    <ul className="grid gap-1.5 pb-3 pl-5.5">
      {items.map((it) => (
        <li key={it.id} className={`flex items-center gap-1.5 ${dropped.has(it.id) ? 'opacity-50' : ''}`} title={dropped.has(it.id) ? 'Dropped: one of the lowest' : undefined}>
          <input className="input min-w-0 flex-1" defaultValue={it.name} aria-label="Name" onBlur={(e) => e.target.value.trim() && e.target.value !== it.name && patch(it.id, { name: e.target.value.trim() })} />
          {categoryId === null && (
            <select className="input w-28" value="" aria-label={`Category for ${it.name}`} onChange={(e) => patch(it.id, { categoryId: e.target.value })}>
              <option value="">Category</option>
              {course.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
          <input
            type="number"
            step="any"
            min={0}
            className={number}
            defaultValue={it.score ?? ''}
            placeholder="–"
            aria-label="Score"
            onBlur={(e) => {
              const v = e.target.value === '' ? null : Number(e.target.value);
              if (v !== it.score) patch(it.id, { score: v });
            }}
          />
          <span className="text-faint">/</span>
          <input
            type="number"
            step="any"
            min={0}
            className={number}
            defaultValue={it.outOf}
            aria-label="Out of"
            onBlur={(e) => {
              const v = Number(e.target.value);
              if (v > 0 && v !== it.outOf) patch(it.id, { outOf: v });
            }}
          />
          <button type="button" className="icon-btn" aria-label={`Delete ${it.name}`} onClick={() => save(course.items.filter((x) => x.id !== it.id), `Deleted ${it.name}`)}>
            <X size={15} />
          </button>
        </li>
      ))}
      {categoryId !== null &&
        (draft ? (
          <li>
            <form
              className="flex items-center gap-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                add();
              }}
            >
              <input className="input min-w-0 flex-1" placeholder="Quiz 4" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} autoFocus aria-label="Name" />
              <input type="number" step="any" min={0} className={number} value={draft.score} onChange={(e) => setDraft({ ...draft, score: e.target.value })} aria-label="Score" />
              <span className="text-faint">/</span>
              <input type="number" step="any" min={0} className={number} value={draft.outOf} onChange={(e) => setDraft({ ...draft, outOf: e.target.value })} aria-label="Out of" />
              <button type="submit" className="btn-primary px-2.5">
                Add
              </button>
            </form>
          </li>
        ) : (
          <li>
            <button type="button" className="btn-quiet -ml-2" onClick={() => setDraft({ name: '', score: '', outOf: '100' })}>
              <Plus size={15} /> Add grade
            </button>
          </li>
        ))}
    </ul>
  );
}

function SyllabusImporter({ onClose, onRead }: { onClose: () => void; onRead: (r: SyllabusImport) => void }) {
  const [files, setFiles] = useState<Attachment[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const read = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await window.api.importSyllabus(files, text);
      if (r.ok) onRead(r);
      else setError(r.error ?? "I couldn't read the syllabus.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Import a syllabus" onClose={onClose}>
      <p className="mb-3 text-muted">Attach the PDF or screenshots, or paste the text. I'll read the grade weights and due dates, and you check them before anything is saved.</p>
      <InputBar value={text} onChange={setText} onSubmit={() => void read()} busy={busy} files={files} onFilesChange={setFiles} submitLabel="Read it" placeholder="Attach or drop the syllabus" autoFocus maxLength={60000} />
      {busy && <p className="mt-2 text-xs text-muted">Reading it. This can take up to a minute.</p>}
      {error && <p className="mt-2 text-alert">{error}</p>}
    </Modal>
  );
}

function GradeReview({ proposals, setProposals, onApply }: { proposals: GradeEntryProposal[]; setProposals: (p: GradeEntryProposal[]) => void; onApply: () => void }) {
  const { courses } = useApp();
  const set = (i: number, patch: Partial<GradeEntryProposal>) => setProposals(proposals.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const ready = proposals.filter((p) => p.courseId && p.categoryId).length;
  return (
    <section className="mt-3 rounded-xl border border-line bg-surface p-4" aria-label="Check the grades">
      <ul className="grid gap-4">
        {proposals.map((p, i) => {
          const course = courses.find((c) => c.id === p.courseId);
          const existing = p.itemId && course?.items.find((x) => x.id === p.itemId)?.name;
          return (
            <Fragment key={i}>
              <li className="grid gap-1.5">
                <div className="flex items-center gap-1.5">
                  <input className="input min-w-0 flex-1" value={p.itemName} onChange={(e) => set(i, { itemName: e.target.value, itemId: null })} aria-label="Name" title={p.sourceText} />
                  <input type="number" min={0} step="any" className="input w-16 text-right" value={p.score} onChange={(e) => set(i, { score: Number(e.target.value) || 0 })} aria-label="Score" />
                  <span className="text-faint">/</span>
                  <input type="number" min={0} step="any" className="input w-16 text-right" value={p.outOf} onChange={(e) => set(i, { outOf: Number(e.target.value) || 1 })} aria-label="Out of" />
                  <button type="button" className="icon-btn" aria-label="Remove" onClick={() => setProposals(proposals.filter((_, j) => j !== i))}>
                    <X size={15} />
                  </button>
                </div>
                <div className="flex gap-1.5 pr-9.5 max-md:pr-11.5">
                  <select className={`input ${p.courseId ? '' : 'border-warn'}`} value={p.courseId ?? ''} onChange={(e) => set(i, { courseId: e.target.value || null, categoryId: null, itemId: null })} aria-label="Course">
                    <option value="">Which course?</option>
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {courseLabel(c)}
                      </option>
                    ))}
                  </select>
                  <select className={`input ${p.categoryId ? '' : 'border-warn'}`} value={p.categoryId ?? ''} onChange={(e) => set(i, { categoryId: e.target.value || null })} aria-label="Category" disabled={!course}>
                    <option value="">Which part?</option>
                    {course?.categories.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.name} ({k.weight}%)
                      </option>
                    ))}
                  </select>
                </div>
                {existing && <p className="text-xs text-muted">Replaces the score for “{existing}”.</p>}
                {p.flags.map((f, j) => (
                  <Warn key={j}>{f}</Warn>
                ))}
              </li>
            </Fragment>
          );
        })}
      </ul>
      <div className="mt-4 flex items-center justify-end gap-2">
        <button type="button" className="btn-quiet" onClick={() => setProposals([])}>
          Discard
        </button>
        <button type="button" className="btn-primary" disabled={!ready} onClick={onApply}>
          {ready === proposals.length ? `Save ${plural(ready, 'grade')}` : `Save ${ready} of ${proposals.length}`}
        </button>
      </div>
    </section>
  );
}
