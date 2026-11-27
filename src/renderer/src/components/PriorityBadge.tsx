import type { Priority } from '../../../shared/types';
import { PRIORITY_META, cyclePriority } from '../../../shared/priority';

const STYLES: Record<Priority, string> = {
  High: 'bg-red-100 text-red-800 ring-red-300 dark:bg-red-500/15 dark:text-red-300 dark:ring-red-500/40',
  Medium: 'bg-sky-100 text-sky-800 ring-sky-300 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-500/40',
  Low: 'bg-slate-100 text-slate-600 ring-slate-300 dark:bg-slate-500/15 dark:text-slate-300 dark:ring-slate-500/40',
};

interface Props {
  priority: Priority;
  reason?: string;
  userSet?: boolean;
  /** When provided, clicking cycles High -> Medium -> Low. */
  onCycle?: (next: Priority) => void;
  compact?: boolean;
}

/** Priority is shown with color + icon + text, so it reads without color. */
export function PriorityBadge({ priority, reason, userSet, onCycle, compact }: Props) {
  const meta = PRIORITY_META[priority];
  const title = [`${priority} priority`, reason, userSet ? 'User-set (AI will not change it)' : null, onCycle ? 'Click to change' : null].filter(Boolean).join('\n');
  const cls = `inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset whitespace-nowrap ${STYLES[priority]}`;
  const content = (
    <>
      <span aria-hidden>{meta.icon}</span>
      <span>{compact ? meta.short : priority}</span>
      {userSet && !compact && <span className="font-normal opacity-70">· user-set</span>}
    </>
  );
  if (!onCycle) {
    return (
      <span className={cls} title={title} aria-label={`${priority} priority`}>
        {content}
      </span>
    );
  }
  return (
    <button
      type="button"
      className={`${cls} cursor-pointer hover:brightness-95 focus:outline-none focus-visible:ring-2`}
      title={title}
      aria-label={`${priority} priority${userSet ? ', user-set' : ''}. Click to change.`}
      onClick={(e) => {
        e.stopPropagation();
        onCycle(cyclePriority(priority));
      }}
    >
      {content}
    </button>
  );
}

export function PrioritySelect({ value, onChange }: { value: Priority; onChange: (p: Priority) => void }) {
  return (
    <select className="input w-auto" value={value} onChange={(e) => onChange(e.target.value as Priority)} aria-label="Priority">
      <option value="High">▲ High</option>
      <option value="Medium">◆ Medium</option>
      <option value="Low">▽ Low</option>
    </select>
  );
}
