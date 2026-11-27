import { useMemo, useState } from 'react';
import type { Attachment, CalEvent, Course, DraftEvent, GradeEntryProposal, GradeItem, SyllabusImport } from '../../../shared/types';
import { computeCourse, courseLabel, fmtPct } from '../../../shared/grades';
import { InputBar } from './InputBar';
import { Modal } from './Modal';
import { CourseEditor, blankCourse, scaleToText, textToScale } from './CourseEditor';
import { fmtItemWhen } from '../lib/format';
import { PriorityBadge } from './PriorityBadge';

interface Props {
  courses: Course[];
  events: CalEvent[];
  undoLabel: string | null;
  hasKey: boolean;
  onOpenSettings: () => void;
  flash: (m: string) => void;
}

type EditorState = { course: Course; scaleText: string; mode: 'new' | 'edit' | 'import'; flags: string[]; deadlines: DraftEvent[]; picked: Set<string> } | null;

/** Same title and same day as something already on the calendar. */
function isDuplicate(d: DraftEvent, events: CalEvent[]): boolean {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const day = (e: { start: string; allDay: boolean }) => (e.allDay ? e.start : new Date(e.start).toLocaleDateString('en-CA'));
  return events.some((e) => norm(e.title) === norm(d.title) && day(e) === day(d));
}

export function GradesView({ courses, events, undoLabel, hasKey, onOpenSettings, flash }: Props) {
  const [text, setText] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [proposals, setProposals] = useState<GradeEntryProposal[]>([]);
  const [editor, setEditor] = useState<EditorState>(null);
  const [importOpen, setImportOpen] = useState(false);

  const submitGrades = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await window.api.parseGrades(text.trim(), files);
      if (!r.ok) setError(r.error ?? 'Could not read those grades.');
      else if (!r.entries.length) setError(r.message ?? "I didn't find any grades in that.");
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
    flash(`Saved ${ready.length} grade${ready.length === 1 ? '' : 's'}.`);
  };

  const openEditor = (course: Course, mode: 'new' | 'edit') => setEditor({ course: structuredClone(course), scaleText: scaleToText(course.scale), mode, flags: [], deadlines: [], picked: new Set() });

  const saveEditor = async () => {
    if (!editor) return;
    const scale = editor.scaleText.trim() ? textToScale(editor.scaleText) : [];
    if (scale === null) return;
    const c = { ...editor.course, code: editor.course.code.trim(), name: editor.course.name.trim(), scale, categories: editor.course.categories.filter((k) => k.name.trim() || k.weight) };
    if (!c.code && !c.name) return alert('Give the course a code or a name.');
    await window.api.saveCourse(c);
    const chosen = editor.deadlines.filter((d) => editor.picked.has(d.id));
    if (chosen.length) await window.api.addEvents(chosen);
    flash(`${editor.mode === 'new' ? 'Added' : 'Saved'} ${courseLabel(c)}${chosen.length ? ` and ${chosen.length} due date${chosen.length === 1 ? '' : 's'}` : ''}.`);
    setEditor(null);
  };

  return (
    <div className="flex h-full flex-col">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold">Grades</h2>
        <div className="ml-auto flex gap-2">
          {undoLabel && (
            <button type="button" className="btn-ghost" onClick={() => void window.api.undoGrades()}>
              ↶ Undo {undoLabel}
            </button>
          )}
          <button type="button" className="btn" onClick={() => setImportOpen(true)} disabled={!hasKey} title={hasKey ? '' : 'Add your API key in Settings first'}>
            📄 Import syllabus
          </button>
          <button type="button" className="btn" onClick={() => openEditor(blankCourse(), 'new')}>
            + Course
          </button>
        </div>
      </div>

      <div className="mb-3">
        <InputBar
          value={text}
          onChange={setText}
          onSubmit={() => void submitGrades()}
          busy={busy}
          files={files}
          onFilesChange={setFiles}
          submitLabel="Add grades"
          placeholder={courses.length ? 'Tell me a grade, e.g. "got 42/50 on quiz 3 in BIOL 201, 88% on the chem midterm", or paste a gradebook screenshot' : 'Import a syllabus or add a course first, then tell me your grades here'}
        />
        {!hasKey && (
          <p className="mt-1 text-xs text-slate-500">
            Reading syllabi and grades uses AI.{' '}
            <button type="button" className="link" onClick={onOpenSettings}>
              Add your API key
            </button>{' '}
            - or add courses and grades by hand.
          </p>
        )}
        {error && (
          <p className="mt-2 rounded-md bg-red-50 p-2 text-sm text-red-900 dark:bg-red-500/10 dark:text-red-200" role="alert">
            ⚠ {error}
          </p>
        )}
        {proposals.length > 0 && <GradeReview proposals={proposals} setProposals={setProposals} courses={courses} onApply={() => void applyProposals()} />}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        {courses.length === 0 ? (
          <div className="mt-8 text-center text-sm text-slate-500">
            <p className="mb-1 text-base font-medium text-slate-700 dark:text-slate-200">No courses yet</p>
            <p>Click <b>📄 Import syllabus</b> and pick a syllabus PDF: I'll read the grade weights (and due dates). Or click <b>+ Course</b> to set weights yourself.</p>
          </div>
        ) : (
          <div className="grid gap-3 xl:grid-cols-2">
            {courses.map((c) => (
              <CourseCard key={c.id} course={c} onEdit={() => openEditor(c, 'edit')} />
            ))}
          </div>
        )}
      </div>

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
          title={editor.mode === 'new' ? 'New course' : editor.mode === 'edit' ? `Edit ${courseLabel(editor.course)}` : 'Check what I read from the syllabus'}
          onClose={() => setEditor(null)}
          footer={
            <>
              {editor.mode === 'edit' && (
                <button
                  type="button"
                  className="btn mr-auto text-red-600"
                  onClick={async () => {
                    if (!confirm(`Delete ${courseLabel(editor.course)} and all its grades? (You can undo this.)`)) return;
                    await window.api.deleteCourse(editor.course.id);
                    setEditor(null);
                  }}
                >
                  Delete course
                </button>
              )}
              <button type="button" className="btn" onClick={() => setEditor(null)}>
                Cancel
              </button>
              <button type="button" className="btn-primary" onClick={() => void saveEditor()}>
                {editor.mode === 'import' ? `Save course${editor.picked.size ? ` + ${editor.picked.size} due date${editor.picked.size === 1 ? '' : 's'}` : ''}` : 'Save'}
              </button>
            </>
          }
        >
          {editor.flags.length > 0 && (
            <div className="mb-3 grid gap-1">
              {editor.flags.map((f, i) => (
                <div key={i} className="badge-check">
                  ⚠ Check this: {f}
                </div>
              ))}
            </div>
          )}
          <CourseEditor course={editor.course} onChange={(course) => setEditor({ ...editor, course })} scaleText={editor.scaleText} onScaleText={(scaleText) => setEditor({ ...editor, scaleText })} />
          {editor.mode === 'import' && editor.deadlines.length > 0 && (
            <div className="mt-4">
              <div className="mb-1 flex items-center justify-between">
                <span className="label">Dates found in the syllabus (added to your calendar)</span>
                <button
                  type="button"
                  className="btn-ghost text-xs"
                  onClick={() => setEditor({ ...editor, picked: editor.picked.size === editor.deadlines.length ? new Set() : new Set(editor.deadlines.map((d) => d.id)) })}
                >
                  {editor.picked.size === editor.deadlines.length ? 'Select none' : 'Select all'}
                </button>
              </div>
              <ul className="grid max-h-60 gap-1 overflow-y-auto">
                {editor.deadlines.map((d) => (
                  <li key={d.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={editor.picked.has(d.id)}
                      onChange={(e) => {
                        const picked = new Set(editor.picked);
                        if (e.target.checked) picked.add(d.id);
                        else picked.delete(d.id);
                        setEditor({ ...editor, picked });
                      }}
                      aria-label={d.title}
                    />
                    <span>{d.kind === 'deadline' ? '⏰' : '📅'}</span>
                    <PriorityBadge priority={d.priority} reason={d.priorityReason} compact />
                    <span className="flex-1 truncate">
                      {d.title}
                      {isDuplicate(d, events) && <span className="ml-1 text-xs text-slate-500">(already on your calendar)</span>}
                    </span>
                    <span className="text-xs text-slate-500">{fmtItemWhen(d)}</span>
                    {d.flags.some((f) => f.level === 'check') && <span className="badge-check" title={d.flags.map((f) => f.message).join('\n')}>⚠</span>}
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
      else setError(r.error ?? 'Could not read the syllabus.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Import a syllabus" onClose={onClose}>
      <p className="mb-3 text-sm text-slate-600 dark:text-slate-300">
        Attach the syllabus (PDF or screenshots of the grading section), or paste its text. I'll read the grade weights, letter scale and any due dates. You can check and fix everything before saving. This takes about 20–40 seconds.
      </p>
      <InputBar value={text} onChange={setText} onSubmit={() => void read()} busy={busy} files={files} onFilesChange={setFiles} submitLabel="Read it" placeholder="Attach the PDF with 📎 (or drop it here), or paste the grading section" autoFocus />
      {busy && <p className="mt-2 text-sm text-slate-500">Reading the syllabus…</p>}
      {error && <p className="mt-2 text-sm text-red-600">⚠ {error}</p>}
    </Modal>
  );
}

function GradeReview({ proposals, setProposals, courses, onApply }: { proposals: GradeEntryProposal[]; setProposals: (p: GradeEntryProposal[]) => void; courses: Course[]; onApply: () => void }) {
  const set = (i: number, patch: Partial<GradeEntryProposal>) => setProposals(proposals.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const ready = proposals.filter((p) => p.courseId && p.categoryId).length;
  return (
    <section className="panel mt-3" aria-label="Review grades">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">
          Review {proposals.length} grade{proposals.length === 1 ? '' : 's'} <span className="font-normal text-slate-500">· nothing is saved until you approve</span>
        </h3>
        <div className="flex gap-2">
          <button type="button" className="btn" onClick={() => setProposals([])}>
            Discard
          </button>
          <button type="button" className="btn-primary" disabled={!ready} onClick={onApply}>
            Save {ready === proposals.length ? 'all' : `${ready} of ${proposals.length}`}
          </button>
        </div>
      </div>
      <div className="overflow-x-auto">
      <div className="grid min-w-[40rem] grid-cols-[minmax(8rem,1fr)_minmax(7rem,1fr)_minmax(8rem,1.2fr)_4.5rem_4.5rem_3.5rem_2rem] items-center gap-1.5 text-xs">
        <span className="text-slate-500">Course</span>
        <span className="text-slate-500">Category</span>
        <span className="text-slate-500">Item</span>
        <span className="text-slate-500">Score</span>
        <span className="text-slate-500">Out of</span>
        <span className="text-slate-500">%</span>
        <span />
        {proposals.map((p, i) => {
          const course = courses.find((c) => c.id === p.courseId);
          return (
            <div key={i} className="contents">
              <select className={`input py-1 ${!p.courseId ? 'ring-2 ring-yellow-400' : ''}`} value={p.courseId ?? ''} onChange={(e) => set(i, { courseId: e.target.value || null, categoryId: null, itemId: null })} aria-label="Course">
                <option value="">Pick a course…</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {courseLabel(c)}
                  </option>
                ))}
              </select>
              <select className={`input py-1 ${!p.categoryId ? 'ring-2 ring-yellow-400' : ''}`} value={p.categoryId ?? ''} onChange={(e) => set(i, { categoryId: e.target.value || null })} aria-label="Category" disabled={!course}>
                <option value="">Pick…</option>
                {course?.categories.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.name} ({k.weight}%)
                  </option>
                ))}
              </select>
              <input className="input py-1" value={p.itemName} onChange={(e) => set(i, { itemName: e.target.value, itemId: null })} aria-label="Item name" title={p.sourceText} />
              <input type="number" min={0} step="any" className="input py-1" value={p.score} onChange={(e) => set(i, { score: Number(e.target.value) || 0 })} aria-label="Score" />
              <input type="number" min={0} step="any" className="input py-1" value={p.outOf} onChange={(e) => set(i, { outOf: Number(e.target.value) || 1 })} aria-label="Out of" />
              <span className="text-slate-600 dark:text-slate-300">{p.outOf > 0 ? `${Math.round((p.score / p.outOf) * 1000) / 10}%` : '–'}</span>
              <button type="button" className="btn-ghost text-red-600" aria-label="Remove" onClick={() => setProposals(proposals.filter((_, j) => j !== i))}>
                ✕
              </button>
              {(p.flags.length > 0 || p.itemId) && (
                <div className="col-span-7 -mt-1 mb-1 flex flex-wrap gap-1">
                  {p.itemId && <span className="text-[11px] text-slate-500">updates the existing "{course?.items.find((x) => x.id === p.itemId)?.name}"</span>}
                  {p.flags.map((f, j) => (
                    <span key={j} className="badge-check">
                      ⚠ {f}
                    </span>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
      </div>
    </section>
  );
}

function CourseCard({ course, onEdit }: { course: Course; onEdit: () => void }) {
  const r = useMemo(() => computeCourse(course), [course]);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState<{ categoryId: string; name: string; score: string; outOf: string } | null>(null);

  const saveItems = (items: GradeItem[]) => void window.api.saveCourse({ ...course, items });
  const tone = r.current === null ? 'text-slate-400' : r.current >= 80 ? 'text-emerald-700 dark:text-emerald-400' : r.current >= 65 ? 'text-sky-700 dark:text-sky-400' : r.current >= 50 ? 'text-amber-700 dark:text-amber-400' : 'text-red-700 dark:text-red-400';

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900" aria-label={courseLabel(course)}>
      <header className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-base font-semibold">{course.code || course.name}</h3>
          {course.code && course.name && <p className="truncate text-sm text-slate-500">{course.name}</p>}
        </div>
        <div className="text-right">
          <div className={`text-3xl font-bold tabular-nums ${tone}`}>{fmtPct(r.current)}</div>
          {r.letter && <div className={`text-sm font-semibold ${tone}`}>{r.letter}</div>}
        </div>
        <button type="button" className="btn-ghost text-xs" onClick={onEdit}>
          Edit
        </button>
      </header>

      <div className="mt-3">
        <div className="flex justify-between text-xs text-slate-500">
          <span>{r.totalWeight > 0 ? `${Math.round(r.gradedWeight)}% of the course graded` : 'No weights yet - click Edit to add them'}</span>
          {course.target !== null && (
            <span>
              Target {course.target}%:{' '}
              {r.neededForTarget === null ? (
                r.current !== null && r.current >= course.target ? <b className="text-emerald-700 dark:text-emerald-400">on track</b> : '–'
              ) : r.neededForTarget <= 0 ? (
                <b className="text-emerald-700 dark:text-emerald-400">already secured</b>
              ) : r.neededForTarget > 100 ? (
                <b className="text-red-600">needs {Math.round(r.neededForTarget)}% (out of reach)</b>
              ) : (
                <b>need {Math.round(r.neededForTarget * 10) / 10}% on the rest</b>
              )}
            </span>
          )}
        </div>
        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" role="progressbar" aria-valuenow={Math.round(r.gradedWeight)} aria-valuemin={0} aria-valuemax={100} aria-label="Percent graded">
          <div className="h-full bg-indigo-500" style={{ width: `${Math.min(100, r.gradedWeight)}%` }} />
        </div>
        {r.totalWeight > 0 && Math.abs(r.totalWeight - 100) > 0.5 && <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">⚠ Weights add up to {r.totalWeight}%, not 100%.</p>}
      </div>

      <table className="mt-3 w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-slate-500">
            <th className="py-1 font-medium">Category</th>
            <th className="py-1 text-right font-medium">Weight</th>
            <th className="py-1 text-right font-medium">Average</th>
            <th className="py-1 text-right font-medium">Graded</th>
          </tr>
        </thead>
        <tbody>
          {r.categories.map((k) => {
            const items = course.items.filter((i) => i.categoryId === k.category.id);
            const isOpen = open === k.category.id;
            return (
              <FragmentRows key={k.category.id}>
                <tr className="cursor-pointer border-t border-slate-100 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50" onClick={() => setOpen(isOpen ? null : k.category.id)}>
                  <td className="py-1.5">
                    <span className="text-slate-400">{isOpen ? '▾' : '▸'}</span> {k.category.name || 'Untitled'}
                    {k.category.dropLowest > 0 && <span className="ml-1 text-[11px] text-slate-400">(drop {k.category.dropLowest})</span>}
                  </td>
                  <td className="py-1.5 text-right tabular-nums">{k.category.weight}%</td>
                  <td className="py-1.5 text-right tabular-nums">{k.average === null ? '–' : fmtPct(k.average * 100)}</td>
                  <td className="py-1.5 text-right text-slate-500 tabular-nums">
                    {k.gradedCount}
                    {k.category.expectedCount ? `/${k.category.expectedCount}` : ''}
                  </td>
                </tr>
                {isOpen && (
                  <tr>
                    <td colSpan={4} className="pb-2 pl-4">
                      <ul className="grid gap-1">
                        {items.map((it) => (
                          <li key={it.id} className={`flex items-center gap-2 text-xs ${k.dropped.some((d) => d.id === it.id) ? 'opacity-50' : ''}`}>
                            <input className="input flex-1 py-0.5 text-xs" defaultValue={it.name} aria-label="Item name" onBlur={(e) => e.target.value !== it.name && saveItems(course.items.map((x) => (x.id === it.id ? { ...x, name: e.target.value } : x)))} />
                            <input
                              type="number"
                              step="any"
                              min={0}
                              className="input w-16 py-0.5 text-xs"
                              defaultValue={it.score ?? ''}
                              placeholder="–"
                              aria-label="Score"
                              onBlur={(e) => {
                                const v = e.target.value === '' ? null : Number(e.target.value);
                                if (v !== it.score) saveItems(course.items.map((x) => (x.id === it.id ? { ...x, score: v } : x)));
                              }}
                            />
                            <span>/</span>
                            <input
                              type="number"
                              step="any"
                              min={0}
                              className="input w-16 py-0.5 text-xs"
                              defaultValue={it.outOf}
                              aria-label="Out of"
                              onBlur={(e) => {
                                const v = Number(e.target.value);
                                if (v > 0 && v !== it.outOf) saveItems(course.items.map((x) => (x.id === it.id ? { ...x, outOf: v } : x)));
                              }}
                            />
                            {k.dropped.some((d) => d.id === it.id) && <span className="text-[11px]">dropped</span>}
                            <button type="button" className="btn-ghost px-1 py-0 text-red-600" aria-label={`Delete ${it.name}`} onClick={() => saveItems(course.items.filter((x) => x.id !== it.id))}>
                              ✕
                            </button>
                          </li>
                        ))}
                        {adding?.categoryId === k.category.id ? (
                          <li className="flex items-center gap-2 text-xs">
                            <input className="input flex-1 py-0.5 text-xs" placeholder="e.g. Quiz 4" value={adding.name} onChange={(e) => setAdding({ ...adding, name: e.target.value })} autoFocus aria-label="New item name" />
                            <input type="number" step="any" min={0} className="input w-16 py-0.5 text-xs" placeholder="score" value={adding.score} onChange={(e) => setAdding({ ...adding, score: e.target.value })} aria-label="New score" />
                            <span>/</span>
                            <input type="number" step="any" min={0} className="input w-16 py-0.5 text-xs" value={adding.outOf} onChange={(e) => setAdding({ ...adding, outOf: e.target.value })} aria-label="New out of" />
                            <button
                              type="button"
                              className="btn-primary px-2 py-0.5 text-xs"
                              onClick={() => {
                                const outOf = Number(adding.outOf) || 100;
                                saveItems([...course.items, { id: globalThis.crypto.randomUUID(), categoryId: k.category.id, name: adding.name.trim() || `${k.category.name} ${items.length + 1}`, score: adding.score === '' ? null : Number(adding.score), outOf }]);
                                setAdding(null);
                              }}
                            >
                              Add
                            </button>
                            <button type="button" className="btn-ghost px-1 py-0" onClick={() => setAdding(null)} aria-label="Cancel">
                              ✕
                            </button>
                          </li>
                        ) : (
                          <li>
                            <button type="button" className="btn-ghost px-1 py-0 text-xs" onClick={() => setAdding({ categoryId: k.category.id, name: '', score: '', outOf: '100' })}>
                              + Add grade
                            </button>
                          </li>
                        )}
                      </ul>
                    </td>
                  </tr>
                )}
              </FragmentRows>
            );
          })}
        </tbody>
      </table>
      {r.uncategorized.length > 0 && <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">⚠ {r.uncategorized.length} grade(s) aren't in a category and don't count. Click Edit to fix the categories.</p>}
    </article>
  );
}

function FragmentRows({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
