import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { kindOf, type CalEvent, type Occurrence } from '../../../shared/types';
import { worthLabel, worthOf } from '../../../shared/worth';
import { useApp } from '../lib/app';
import { applyForm, toDraft, toForm } from '../lib/form';
import { fmtWhen } from '../lib/format';
import { EventForm } from './EventForm';
import { Modal } from './Modal';

interface Props {
  event: CalEvent;
  isNew: boolean;
  /** The day that was clicked (matters for repeating items). */
  occurrence?: Occurrence;
  onClose: () => void;
}

export function EventDialog({ event, isNew, occurrence, onClose }: Props) {
  const { flash, plan, courses, hasKey, events } = useApp();
  const [form, setForm] = useState(() => toForm(event));
  const [error, setError] = useState<string | null>(null);
  const series = !!event.rrule && !!occurrence && !isNew;
  const isDeadline = kindOf(event) === 'deadline';
  const saved = events.find((e) => e.id === event.id) ?? event;
  const worth = worthOf(saved, courses);

  const save = async () => {
    try {
      const next = applyForm({ ...event, done: saved.done, doneDates: saved.doneDates }, { ...form, done: !!saved.done });
      if (isNew) await window.api.addEvents([toDraft(next)]);
      else await window.api.updateEvent({ ...next, flags: [] });
      onClose();
      flash(isNew ? `Added “${next.title}”` : 'Saved', 'events');
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const del = async (which: 'one' | 'all') => {
    if (which === 'one' && occurrence) await window.api.deleteOccurrence(event.id, occurrence.start);
    else await window.api.deleteEvent(event.id);
    onClose();
    flash(which === 'one' ? 'Deleted that one' : `Deleted “${event.title}”`, 'events');
  };

  const done = series ? !!occurrence?.done : !!saved.done;

  return (
    <Modal
      title={isNew ? 'New' : isDeadline ? 'Deadline' : 'Event'}
      onClose={onClose}
      footer={
        <>
          {!isNew && (
            <div className="mr-auto flex">
              {series && (
                <button type="button" className="btn-quiet -ml-2" onClick={() => void del('one')}>
                  Delete this one
                </button>
              )}
              <button type="button" className={`btn-quiet text-alert hover:text-alert ${series ? '' : '-ml-2'}`} onClick={() => void del('all')}>
                {event.rrule ? 'Delete all' : 'Delete'}
              </button>
            </div>
          )}
          {!isNew && isDeadline && (
            <button
              type="button"
              className="btn"
              onClick={async () => {
                await window.api.setDone(event.id, !done, series ? occurrence!.start : undefined);
                onClose();
                flash(done ? 'Marked not done' : 'Done', 'events');
              }}
            >
              {done ? 'Not done' : 'Mark done'}
            </button>
          )}
          <button type="button" className="btn-primary" onClick={() => void save()}>
            {isNew ? 'Add' : 'Save'}
          </button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void save();
        }}
      >
        {series && <p className="mb-3 text-xs text-muted">Changes apply to every repeat. You opened {fmtWhen(occurrence!)}.</p>}
        <EventForm form={form} onChange={setForm} flags={event.flags} autoFocusTitle={isNew} />
        {!isNew && occurrence && !done && (
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="btn"
              disabled={!hasKey}
              title={hasKey ? undefined : 'Add your API key in Settings first'}
              onClick={() => {
                onClose();
                plan(occurrence);
              }}
            >
              <Sparkles size={15} /> Plan study time
            </button>
            {worth && (
              <span className="text-xs text-muted">
                {worthLabel(worth)} of {worth.course.code || worth.course.name}
              </span>
            )}
          </div>
        )}
        {error && <p className="mt-3 text-alert">{error}</p>}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
