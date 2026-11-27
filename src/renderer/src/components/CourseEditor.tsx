import type { Course, GradeCategory } from '../../../shared/types';

const uid = () => globalThis.crypto.randomUUID();

export function blankCourse(): Course {
  const iso = new Date().toISOString();
  return { id: uid(), code: '', name: '', categories: [], items: [], scale: [], target: null, notes: '', createdAt: iso, updatedAt: iso };
}

export function scaleToText(scale: Course['scale']): string {
  return scale.map((s) => `${s.letter} ${s.min}`).join(', ');
}

export function textToScale(text: string): Course['scale'] | null {
  const parts = text.split(/[,;\n]+/).map((p) => p.trim()).filter(Boolean);
  const out: Course['scale'] = [];
  for (const p of parts) {
    const m = /^([A-Za-z][+-]?|Pass|Fail)\s*[:=≥>]*\s*(\d+(?:\.\d+)?)\s*%?$/i.exec(p);
    if (!m) return null;
    out.push({ letter: m[1].toUpperCase(), min: Number(m[2]) });
  }
  return out.sort((a, b) => b.min - a.min);
}

/** Edit a course's code/name, weighted categories, letter scale and target. Shared by "+ Course", "Edit" and syllabus import. */
export function CourseEditor({ course, onChange, scaleText, onScaleText }: { course: Course; onChange: (c: Course) => void; scaleText: string; onScaleText: (t: string) => void }) {
  const total = course.categories.reduce((s, c) => s + (Number.isFinite(c.weight) ? c.weight : 0), 0);
  const setCat = (id: string, patch: Partial<GradeCategory>) => onChange({ ...course, categories: course.categories.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
  const usedBy = (id: string) => course.items.filter((i) => i.categoryId === id).length;
  const scaleOk = !scaleText.trim() || textToScale(scaleText) !== null;

  return (
    <div className="grid gap-3 text-sm">
      <div className="flex flex-wrap gap-2">
        <label className="field w-36">
          <span className="label">Course code</span>
          <input className="input" value={course.code} onChange={(e) => onChange({ ...course, code: e.target.value })} placeholder="BIOL 201" autoFocus />
        </label>
        <label className="field min-w-52 flex-1">
          <span className="label">Course name</span>
          <input className="input" value={course.name} onChange={(e) => onChange({ ...course, name: e.target.value })} placeholder="Cell Biology" />
        </label>
        <label className="field w-28">
          <span className="label">Target grade %</span>
          <input
            type="number"
            min={0}
            max={110}
            className="input"
            value={course.target ?? ''}
            onChange={(e) => onChange({ ...course, target: e.target.value === '' ? null : Math.max(0, Math.min(110, Number(e.target.value))) })}
            placeholder="e.g. 85"
          />
        </label>
      </div>

      <div>
        <div className="mb-1 flex items-center justify-between">
          <span className="label">Grade weights</span>
          <span className={`text-xs font-semibold ${Math.abs(total - 100) < 0.01 ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
            Total {Math.round(total * 100) / 100}%{Math.abs(total - 100) < 0.01 ? ' ✓' : ' (should be 100%)'}
          </span>
        </div>
        <div className="overflow-x-auto">
        <div className="grid min-w-[34rem] grid-cols-[1fr_5rem_4.5rem_4.5rem_7.5rem_2rem] items-center gap-1.5 text-xs text-slate-500">
          <span>Category</span>
          <span>Weight %</span>
          <span title="Drop this many lowest scores">Drop lowest</span>
          <span title="How many there will be (for projections)">How many</span>
          <span title="Equal: each item counts the same. Points: total points earned / possible.">Counting</span>
          <span />
          {course.categories.map((c) => (
            <div key={c.id} className="contents">
              <input className="input py-1" value={c.name} onChange={(e) => setCat(c.id, { name: e.target.value })} placeholder="e.g. Quizzes" aria-label="Category name" />
              <input type="number" min={0} step="any" className="input py-1" value={Number.isFinite(c.weight) ? c.weight : ''} onChange={(e) => setCat(c.id, { weight: Number(e.target.value) || 0 })} aria-label="Weight percent" />
              <input type="number" min={0} className="input py-1" value={c.dropLowest} onChange={(e) => setCat(c.id, { dropLowest: Math.max(0, Math.round(Number(e.target.value) || 0)) })} aria-label="Drop lowest" />
              <input type="number" min={0} className="input py-1" value={c.expectedCount ?? ''} placeholder="?" onChange={(e) => setCat(c.id, { expectedCount: e.target.value === '' ? null : Math.max(0, Math.round(Number(e.target.value))) })} aria-label="Expected count" />
              <select className="input py-1" value={c.method} onChange={(e) => setCat(c.id, { method: e.target.value as GradeCategory['method'] })} aria-label="Counting method">
                <option value="equal">Each equal</option>
                <option value="points">By points</option>
              </select>
              <button
                type="button"
                className="btn-ghost text-red-600"
                aria-label={`Remove ${c.name}`}
                onClick={() => {
                  if (usedBy(c.id) && !confirm(`"${c.name}" has ${usedBy(c.id)} grade(s). Remove the category? Its grades will show as uncategorized.`)) return;
                  onChange({ ...course, categories: course.categories.filter((x) => x.id !== c.id) });
                }}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
        </div>
        <button type="button" className="btn mt-2 text-xs" onClick={() => onChange({ ...course, categories: [...course.categories, { id: uid(), name: '', weight: 0, dropLowest: 0, expectedCount: null, method: 'equal' }] })}>
          + Add category
        </button>
      </div>

      <label className="field">
        <span className="label">Letter scale (optional)</span>
        <input className="input" value={scaleText} onChange={(e) => onScaleText(e.target.value)} placeholder="A+ 90, A 85, A- 80, B+ 77, B 73, B- 70, C+ 67, C 63, C- 60, D 50, F 0" />
        {!scaleOk && <span className="text-xs text-red-600">Use the form "A+ 90, A 85, B 70".</span>}
      </label>
    </div>
  );
}
