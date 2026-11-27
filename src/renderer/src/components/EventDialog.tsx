import { useState } from 'react';
import type { CalEvent } from '../../../shared/types';
import { applyForm, toDraft, toForm } from '../lib/form';
import { fmtWhen } from '../lib/format';
import { EventForm } from './EventForm';
import { Modal } from './Modal';

interface Props {
  event: CalEvent;
  isNew: boolean;
  /** For recurring events: the occurrence that was clicked. */
  occurrence?: { start: string; end: string; allDay: boolean };
  onClose: () => void;
}

export function EventDialog({ event, isNew, occurrence, onClose }: Props) {
  const [form, setForm] = useState(() => toForm(event));
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    try {
      const next = applyForm(event, form);
      if (isNew) await window.api.addEvents([toDraft(next)]);
      else await window.api.updateEvent({ ...next, flags: [] });
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const del = async (which: 'one' | 'all') => {
    if (which === 'one' && occurrence) await window.api.deleteOccurrence(event.id, occurrence.start);
    else await window.api.deleteEvent(event.id);
    onClose();
  };

  return (
    <Modal
      title={`${isNew ? 'New' : 'Edit'} ${form.kind === 'deadline' ? 'deadline' : 'event'}`}
      onClose={onClose}
      footer={
        <>
          {!isNew && event.rrule && occurrence && (
            <button type="button" className="btn text-red-600 mr-auto" onClick={() => del('one')}>
              Delete this one
            </button>
          )}
          {!isNew && (
            <button type="button" className={`btn text-red-600 ${event.rrule && occurrence ? '' : 'mr-auto'}`} onClick={() => del('all')}>
              {event.rrule ? 'Delete series' : 'Delete'}
            </button>
          )}
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={save}>
            Save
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
        {event.rrule && occurrence && !isNew && <p className="mb-2 text-xs text-slate-500">Editing the whole series. This occurrence: {fmtWhen(occurrence)}</p>}
        <EventForm form={form} onChange={setForm} flags={event.flags} autoFocusTitle={isNew} />
        {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
