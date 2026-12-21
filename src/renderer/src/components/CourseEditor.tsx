import { Plus, X } from 'lucide-react';
import type { Course, GradeCategory } from '../../../shared/types';
import { COURSE_COLOR_NAMES } from '../../../shared/courseColors';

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

/** Edit a course's name, colour, weighted categories, letter scale and target. Shared by "Add course", "Edit" and syllabus import. */
export function CourseEditor({ course, color, onChange, scaleText, onScaleText }: { course: Course; /** Colour it has now, also when none was picked. */ color: number | null; onChange: (c: Course) => void; scaleText: string; onScaleText: (t: string) => void }) {
  const total = course.categories.reduce((s, c) => s + (Number.isFinite(c.weight) ? c.weight : 0), 0);
  const setCat = (id: string, patch: Partial<GradeCategory>) => onChange({ ...course, categories: course.categories.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
  const usedBy = (id: string) => course.items.filter((i) => i.categoryId === id).length;
  const scaleOk = !scaleText.trim() || textToScale(scaleText) !== null;
  const full = Math.abs(total - 100) < 0.01;
  const chosen = course.color ?? color;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-[9rem_1fr_6rem]">
        <label className="field">
          <span className="label">Code</span>
          <input className="input" value={course.code} onChange={(e) => onChange({ ...course, code: e.target.value })} placeholder="BIOL 2290" data-autofocus />
        </label>
        <label className="field max-sm:order-3 max-sm:col-span-2">
          <span className="label">Name</span>
          <input className="input" value={course.name} onChange={(e) => onChange({ ...course, name: e.target.value })} placeholder="Cell Biology" />
        </label>
        <label className="field">
          <span className="label">Target %</span>
          <input type="number" min={0} max={110} className="input" value={course.target ?? ''} onChange={(e) => onChange({ ...course, target: e.target.value === '' ? null : Math.max(0, Math.min(110, Number(e.target.value))) })} placeholder="85" />
        </label>
      </div>

      <div className="flex gap-1.5" role="radiogroup" aria-label="Colour">
        {COURSE_COLOR_NAMES.map((name, i) => (
          <button
            key={name}
            type="button"
            role="radio"
            aria-checked={chosen === i}
            aria-label={name}
            title={name}
            className={`cc cc-${i} grid size-8 place-items-center rounded-full border-2 ${chosen === i ? 'border-ink' : 'border-transparent'}`}
            onClick={() => onChange({ ...course, color: i })}
          >
            <span className="dot size-5" />
          </button>
        ))}
      </div>

      <div>
        <div className="mb-1.5 flex items-baseline justify-between">
          <span className="font-medium">Grade weights</span>
          {course.categories.length > 0 && <span className={`text-xs ${full ? 'text-muted' : 'text-warn'}`}>{full ? 'Adds up to 100%' : `Adds up to ${Math.round(total * 100) / 100}%, not 100%`}</span>}
        </div>
        {course.categories.length > 0 && (
          <div className="overflow-x-auto">
            <div className="grid min-w-[33rem] grid-cols-[1fr_4.5rem_4.5rem_4.5rem_7.5rem_2rem] items-center gap-1.5 text-xs text-muted">
              <span>Category</span>
              <span>Weight %</span>
              <span title="How many there will be over the term">How many</span>
              <span title="Leave out this many of the lowest scores">Drop</span>
              <span title="Each equal: every item counts the same. By points: points earned out of points possible.">Counting</span>
              <span />
              {course.categories.map((c) => (
                <div key={c.id} className="contents">
                  <input className="input" value={c.name} onChange={(e) => setCat(c.id, { name: e.target.value })} placeholder="Quizzes" aria-label="Category name" />
                  <input type="number" min={0} step="any" className="input" value={Number.isFinite(c.weight) ? c.weight : ''} onChange={(e) => setCat(c.id, { weight: Number(e.target.value) || 0 })} aria-label="Weight percent" />
                  <input type="number" min={0} className="input" value={c.expectedCount ?? ''} placeholder="?" onChange={(e) => setCat(c.id, { expectedCount: e.target.value === '' ? null : Math.max(0, Math.round(Number(e.target.value))) })} aria-label="How many" />
                  <input type="number" min={0} className="input" value={c.dropLowest} onChange={(e) => setCat(c.id, { dropLowest: Math.max(0, Math.round(Number(e.target.value) || 0)) })} aria-label="Drop lowest" />
                  <select className="input" value={c.method} onChange={(e) => setCat(c.id, { method: e.target.value as GradeCategory['method'] })} aria-label="Counting method">
                    <option value="equal">Each equal</option>
                    <option value="points">By points</option>
                  </select>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Remove ${c.name}`}
                    onClick={() => {
                      if (usedBy(c.id) && !confirm(`“${c.name}” has ${usedBy(c.id)} grade(s). Remove it? Those grades will stop counting until you move them.`)) return;
                      onChange({ ...course, categories: course.categories.filter((x) => x.id !== c.id) });
                    }}
                  >
                    <X size={15} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
        <button type="button" className="btn-quiet mt-1.5 -ml-2" onClick={() => onChange({ ...course, categories: [...course.categories, { id: uid(), name: '', weight: 0, dropLowest: 0, expectedCount: null, method: 'equal' }] })}>
          <Plus size={15} /> Add category
        </button>
      </div>

      <label className="field">
        <span className="label">Letter grades (optional)</span>
        <input className="input" value={scaleText} onChange={(e) => onScaleText(e.target.value)} placeholder="A+ 90, A 80, B 70, C 60, D 50, F 0" />
        {!scaleOk && <span className="text-xs text-alert">Write it like “A+ 90, A 80, B 70”.</span>}
      </label>
    </div>
  );
}
