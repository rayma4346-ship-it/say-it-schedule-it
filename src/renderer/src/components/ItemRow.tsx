import { Sparkles } from 'lucide-react';
import { kindOf, type Occurrence } from '../../../shared/types';
import { worthLabel, worthOf } from '../../../shared/worth';
import { useApp } from '../lib/app';
import { HighMark, Tick } from './ui';

/** One line of any list: when, what, and a few quiet details. A bar is something you attend; a circle is something you finish. */
export function ItemRow({ o, when, dim, late, extra }: { o: Occurrence; when: string; dim?: boolean; late?: boolean; extra?: string }) {
  const { open, tint, courses, plan, hasKey, phone, flash } = useApp();
  const e = o.event;
  const deadline = kindOf(e) === 'deadline';
  const worth = worthOf(e, courses);
  const details = [e.course && !e.title.toLowerCase().startsWith(e.course.toLowerCase()) && e.course, worth && worthLabel(worth), !deadline && e.location, extra].filter(Boolean).join(' · ');
  const exam = !deadline && !!worth;
  return (
    <li
      className={`row group ${tint(e.course)} ${dim || o.done ? 'opacity-50' : ''}`}
      tabIndex={0}
      role="button"
      onClick={() => open(o)}
      onKeyDown={(ev) => {
        if (ev.target !== ev.currentTarget || (ev.key !== 'Enter' && ev.key !== ' ')) return;
        ev.preventDefault();
        open(o);
      }}
    >
      <span className={`w-16 shrink-0 text-right text-xs leading-5 tabular-nums ${late ? 'text-alert' : 'text-muted'}`}>{when}</span>
      <span className="flex w-4.5 shrink-0 justify-center">
        {deadline ? (
          <Tick
            done={o.done}
            title={e.title}
            onChange={async (d) => {
              await window.api.setDone(e.id, d, e.rrule ? o.start : undefined);
              flash(d ? `Done: ${e.title}` : 'Marked not done', 'events');
            }}
          />
        ) : (
          <span className="bar" />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block leading-5 font-medium ${o.done ? 'line-through' : ''}`}>
          {e.title}
          {!o.done && <HighMark priority={e.priority} reason={e.priorityReason} />}
        </span>
        {details && <span className="block truncate text-xs text-muted">{details}</span>}
      </span>
      {(deadline || exam) && !o.done && !dim && hasKey && !phone && (
        <button
          type="button"
          className="btn-quiet absolute top-1.5 right-1 bg-hover text-xs opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
          onClick={(ev) => {
            ev.stopPropagation();
            plan(o);
          }}
        >
          <Sparkles size={13} /> Plan study time
        </button>
      )}
    </li>
  );
}
