import { forwardRef, useImperativeHandle, useMemo, useRef, useState } from 'react';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin from '@fullcalendar/interaction';
import listPlugin from '@fullcalendar/list';
import type { EventContentArg, EventDropArg, EventInput, DateSelectArg } from '@fullcalendar/core';
import type { EventResizeDoneArg } from '@fullcalendar/interaction';
import { kindOf, type CalEvent, type Occurrence, type Priority } from '../../../shared/types';
import { PRIORITY_META } from '../../../shared/priority';
import { expandAll } from '../../../shared/recurrence';
import { addDays } from '../../../shared/dates';
import { TZ } from '../lib/form';

export interface CalendarHandle {
  goTo: (date: string | Date, view?: 'dayGridMonth' | 'timeGridWeek' | 'timeGridDay') => void;
}

interface Props {
  events: CalEvent[];
  visible: Set<Priority>;
  showDeadlines: boolean;
  /** Phone layout: list view and a smaller toolbar. */
  compact?: boolean;
  onOpen: (occ: Occurrence) => void;
  onCreate: (range: { start: Date; end: Date; allDay: boolean; startStr: string; endStr: string }) => void;
  onMoved: (message: string) => void;
}

function toInput(o: Occurrence): EventInput {
  const p = o.event.priority;
  return {
    id: o.key,
    title: o.event.title,
    start: o.start,
    end: o.end,
    allDay: o.allDay,
    // Recurring series are edited from the dialog, not dragged (a drag would be ambiguous: one or all?).
    editable: !o.event.rrule,
    durationEditable: !o.event.rrule && kindOf(o.event) === 'event',
    classNames: [`prio-${p.toLowerCase()}`, o.event.priorityUserSet ? 'prio-user' : '', `kind-${kindOf(o.event)}`, o.event.done ? 'is-done' : ''],
    extendedProps: { occ: o },
  };
}

function renderEvent(arg: EventContentArg) {
  const o = arg.event.extendedProps.occ as Occurrence;
  const meta = PRIORITY_META[o.event.priority];
  const timed = !arg.event.allDay;
  return (
    <div className="fc-sis-event" title={`${o.event.priority} priority: ${o.event.priorityReason}${o.event.location ? `\n${o.event.location}` : ''}`}>
      <span className="fc-sis-icon" aria-label={`${o.event.priority} priority`}>
        {meta.icon}
      </span>
      {kindOf(o.event) === 'deadline' && <span aria-label="deadline">⏰</span>}
      {timed && arg.timeText && <span className="fc-sis-time">{arg.timeText}</span>}
      <span className="fc-sis-title">{arg.event.title}</span>
      {o.event.rrule && <span aria-label="repeats"> ↻</span>}
    </div>
  );
}

export const CalendarView = forwardRef<CalendarHandle, Props>(function CalendarView({ events, visible, showDeadlines, compact, onOpen, onCreate, onMoved }, ref) {
  const cal = useRef<FullCalendar>(null);
  const [range, setRange] = useState<{ start: Date; end: Date } | null>(null);

  useImperativeHandle(ref, () => ({
    goTo: (date, view) => {
      const api = cal.current?.getApi();
      if (!api) return;
      if (view) api.changeView(view, date);
      else api.gotoDate(date);
    },
  }));

  const inputs = useMemo(() => {
    if (!range) return [];
    return expandAll(
      events.filter((e) => visible.has(e.priority) && (showDeadlines || kindOf(e) === 'event')),
      range.start,
      range.end,
      TZ,
    ).map(toInput);
  }, [events, visible, showDeadlines, range]);

  const persistMove = async (arg: EventDropArg | EventResizeDoneArg) => {
    const o = arg.event.extendedProps.occ as Occurrence;
    const ev = arg.event;
    let next: CalEvent;
    if (ev.allDay) {
      const start = ev.startStr.slice(0, 10);
      const end = ev.end ? ev.endStr.slice(0, 10) : addDays(start, Math.max(1, o.allDay ? Math.round((Date.parse(o.event.end) - Date.parse(o.event.start)) / 86_400_000) : 1));
      next = { ...o.event, allDay: true, start, end };
    } else if (kindOf(o.event) === 'deadline') {
      const start = ev.start!.toISOString();
      next = { ...o.event, allDay: false, start, end: start };
    } else {
      const start = ev.start!.toISOString();
      const end = ev.end ? ev.end.toISOString() : new Date(ev.start!.getTime() + 3_600_000).toISOString();
      next = { ...o.event, allDay: false, start, end };
    }
    try {
      await window.api.updateEvent({ ...next, flags: [] });
      onMoved(`Moved "${o.event.title}"`);
    } catch {
      arg.revert();
    }
  };

  return (
    <FullCalendar
      ref={cal}
      plugins={[dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin]}
      initialView={compact ? 'listWeek' : 'timeGridWeek'}
      headerToolbar={compact ? { left: 'prev,next', center: 'title', right: 'listWeek,timeGridDay,dayGridMonth' } : { left: 'prev,next today', center: 'title', right: 'dayGridMonth,timeGridWeek,timeGridDay' }}
      buttonText={{ today: 'Today', month: 'Month', week: 'Week', day: 'Day', list: 'List' }}
      longPressDelay={350}
      noEventsContent="Nothing this week"
      height="100%"
      firstDay={1}
      nowIndicator
      editable
      selectable
      selectMirror
      dayMaxEvents={4}
      scrollTime="07:00:00"
      defaultTimedEventDuration="00:30"
      eventTimeFormat={{ hour: 'numeric', minute: '2-digit', meridiem: 'short' }}
      views={{ timeGrid: { displayEventEnd: false } }}
      events={inputs}
      datesSet={(info) => {
        if (!range || range.start.getTime() !== info.start.getTime() || range.end.getTime() !== info.end.getTime()) setRange({ start: info.start, end: info.end });
      }}
      eventContent={renderEvent}
      eventClick={(info) => {
        info.jsEvent.preventDefault();
        onOpen(info.event.extendedProps.occ as Occurrence);
      }}
      eventDrop={persistMove}
      eventResize={persistMove}
      select={(info: DateSelectArg) => {
        onCreate({ start: info.start, end: info.end, allDay: info.allDay, startStr: info.startStr, endStr: info.endStr });
        info.view.calendar.unselect();
      }}
    />
  );
});
